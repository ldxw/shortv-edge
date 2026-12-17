/**
 * 抖音用户主页解析模块（平台无关，需登录 Cookie）。移植自 api/douyin-home/DouyinHomeParser.php。
 * 复用 douyin-sign.js 的 signedGetWithLogin 对 /aweme/v1/web/aweme/post/ 签名，
 * 分页抓取用户作品，逐条映射成统一 16 字段契约（data 为数组）。
 * 由 build.py 内联进 handleUser 的 IIFE（与 PARSE_BUNDLE 同作用域，helper 与签名库可见）。
 */

/** 从分享链接或 sec_uid 提取 sec_user_id。 */
async function douyinHomeSecUid(rawUrl) {
    let value = String(rawUrl || "").trim();
    // 纯 ID（不是 URL）：直接当 sec_uid
    if (!/^https?:\/\//i.test(value)) return value;
    let current = value;
    // v.douyin.com 短链先跟随
    if (/(^|\.)douyin\.com$/i.test(host(current)) && /\/user\//.test(current) === false) {
        current = await platformResolveRedirect(current, 4);
    }
    const m = current.match(/\/user\/([^?&#/]+)/);
    return m ? m[1] : "";
}

/** feed 返回的单条 aweme → 统一 media 对象。 */
function douyinHomeParseItem(aweme, index) {
    const media = emptyMedia(Array.isArray(aweme.images) && aweme.images.length ? "image" : "video");
    media.title = stringValue(aweme.desc);
    media.desc = media.title;
    const author = isObject(aweme.author) ? aweme.author : {};
    media.author = {
        name: stringValue(author.nickname),
        id: stringValue(author.uid),
        avatar: toHttps(stringValue(Array.isArray(author.avatar_thumb?.url_list) ? author.avatar_thumb.url_list[0] : "")) || "",
    };
    media.extra.index = index + 1;
    media.extra.aweme_id = stringValue(aweme.aweme_id);
    media.extra.author_sec_uid = stringValue(author.sec_uid);
    media.extra.share_url = `https://www.douyin.com/video/${stringValue(aweme.aweme_id)}`;
    if (Number(aweme.create_time) > 0) media.create_time = Number(aweme.create_time);

    const video = isObject(aweme.video) ? aweme.video : {};
    const coverList = video.cover && video.cover.url_list;
    media.cover = toHttps(stringValue(Array.isArray(coverList) ? coverList[0] : "")) || "";

    if (media.type === "image") {
        const images = [];
        for (const img of aweme.images) {
            const list = img && img.url_list;
            const u = stringValue(Array.isArray(list) ? list[0] : "");
            if (u) images.push(u);
        }
        media.images = images;
        media.url = images.length ? toHttps(images[0]) : null;
        media.cover = media.cover || (images.length ? toHttps(images[0]) : "");
    } else {
        let play = "";
        const playAddr = video.play_addr && video.play_addr.url_list;
        if (Array.isArray(playAddr) && playAddr[0]) play = stringValue(playAddr[0]);
        if (!play && Array.isArray(video.bit_rate)) {
            for (const br of video.bit_rate) {
                const l = br && br.play_addr && br.play_addr.url_list;
                if (Array.isArray(l) && l[0]) { play = stringValue(l[0]); break; }
            }
        }
        // 抖音 CDN 约定补 mime_type=video_mp4
        if (play && /^https?:/i.test(play) && !/[?&]mime_type=/.test(play)) {
            play += (play.includes("?") ? "&" : "?") + "mime_type=video_mp4";
        }
        media.url = play ? toHttps(play) : null;
        if (Number(video.duration) > 0) media.duration = Number(video.duration) / 1000;
    }

    const music = isObject(aweme.music) ? aweme.music : {};
    const musicList = music.play_url && music.play_url.url_list;
    media.music = {
        title: stringValue(music.title),
        author: stringValue(music.author),
        url: toHttps(stringValue(Array.isArray(musicList) ? musicList[0] : "")) || "",
        cover: "",
    };
    if (isObject(aweme.statistics)) {
        const s = aweme.statistics;
        media.extra.statistics = {
            digg_count: s.digg_count ?? 0,
            comment_count: s.comment_count ?? 0,
            share_count: s.share_count ?? 0,
            collect_count: s.collect_count ?? 0,
            play_count: s.play_count ?? 0,
        };
    }
    return finalizeMedia(media);
}

/**
 * 抓用户主页作品列表。
 * @returns {Promise<object>} output(code, msg, {list: [...], has_more, ...})
 */
async function parseDouyinHome({url = "", id = "", count = 18, loginCookie = ""}) {
    if (!loginCookie) {
        return output(401, "需要登录：请配置 DOUYIN_LOGIN_COOKIE（GitHub Secrets/Variables 填登录 CK 后自动部署），或单次请求用 X-Douyin-Cookie 头传入");
    }
    const secUid = await douyinHomeSecUid(url || id);
    if (!secUid) return output(400, "请提供有效的用户链接(url)或 sec_uid(id)");

    const want = Math.max(1, Math.min(Number(count) || 18, 200));
    const list = [];
    let maxCursor = 0;
    let hasMore = true;
    let page = 0;
    const maxPages = Math.min(Math.ceil(want / 18), 12);

    while (hasMore && list.length < want && page < maxPages) {
        page += 1;
        const fields = [
            ["sec_user_id", secUid],
            ["max_cursor", String(maxCursor)],
            ["count", String(Math.min(18, want - list.length))],
            ["publish_video_strategy_type", "2"],
        ];
        let json;
        try {
            json = await signedGetWithLogin("/aweme/v1/web/aweme/post/", {
                fields,
                loginCookie,
                referer: `${DY_WWW}/user/${secUid}`,
            });
        } catch (error) {
            if (!list.length) return output(500, `主页请求失败：${safeErrorMessage(error)}`);
            break;
        }
        const awemes = Array.isArray(json.aweme_list) ? json.aweme_list : [];
        for (const a of awemes) list.push(douyinHomeParseItem(a, list.length));
        hasMore = json.has_more === 1 || json.has_more === true;
        if (hasMore && Number(json.max_cursor) > 0) {
            maxCursor = Number(json.max_cursor);
            await new Promise((r) => setTimeout(r, 300));
        } else {
            break;
        }
    }

    if (!list.length) {
        return output(404, "未取到作品，登录态可能已失效或用户无公开作品");
    }
    const sliced = list.slice(0, want);
    return output(200, "解析成功", {
        sec_uid: secUid,
        total: sliced.length,
        has_more: hasMore,
        list: sliced,
    });
}
