/**
 * 即梦 AI 视频解析模块（平台无关）。移植自 api/jimengai/JimengParser.php。
 * 免登录、无签名：POST jimeng.jianying.com/mweb/v1/get_item_info。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const JIMENG_API = "https://jimeng.jianying.com/mweb/v1/get_item_info";
const JIMENG_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36";

/** 从分享文本提取 item_id：URL 里的 item_id / /s/ 短链跳转 / 纯数字 ID。 */
async function jimengExtractItemId(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return "";
    if (/^\d{16,}$/.test(trimmed)) return trimmed;

    const urlMatch = trimmed.match(/\bhttps?:\/\/[^\s'"<>]+/i);
    if (!urlMatch) return "";
    let url = urlMatch[0];

    let id = jimengIdFromUrl(url);
    if (id) return id;

    // /s/ 分享短链：跟随跳转再取
    if (url.includes("/s/")) {
        const resolved = await platformResolveRedirect(url);
        id = jimengIdFromUrl(resolved);
        if (id) return id;
    }
    return "";
}

function jimengIdFromUrl(url) {
    try {
        const u = new URL(url);
        const itemId = u.searchParams.get("item_id");
        if (itemId) return itemId;
        const m = u.pathname.match(/\/(\d{16,})/);
        return m ? m[1] : "";
    } catch {
        return "";
    }
}

async function parseJimeng(rawUrl) {
    const itemId = await jimengExtractItemId(rawUrl);
    if (!itemId) return output(400, "链接格式错误，无法提取 item_id");

    let text;
    try {
        const res = await platformFetch(JIMENG_API, {
            method: "POST",
            headers: {"content-type": "application/json", "user-agent": JIMENG_UA},
            body: JSON.stringify({published_item_id: itemId}),
        });
        text = await res.text();
    } catch (error) {
        return output(500, `即梦接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "即梦接口返回非 JSON 数据"); }
    if (!json || (json.ret !== undefined && String(json.ret) !== "0")) {
        return output(500, "即梦接口返回错误", []);
    }
    const d = json.data || {};
    const common = d.common_attr || {};
    const author = d.author || {};
    const video = d.video || {};
    const statistic = d.statistic || {};

    const transcoded = video.transcoded_video || {};
    const originVideo = video.origin_video || {};
    const origin = transcoded.origin || {};

    let videoUrl = toHttps(stringValue(origin.video_url || originVideo.video_url)) || "";
    if (!videoUrl) return output(404, "即梦接口未返回可用播放地址");

    const media = emptyMedia("video");
    media.title = stringValue(common.description);
    media.desc = media.title;
    media.author = {
        name: stringValue(author.name),
        id: stringValue(author.uid || author.sec_uid),
        avatar: toHttps(stringValue(author.avatar_url)) || "",
    };

    const coverMap = common.cover_url_map || {};
    const coverUrl = coverMap["1080"] || coverMap["720"] || coverMap.original
        || (Object.keys(coverMap).length ? coverMap[Object.keys(coverMap)[0]] : "") || common.cover_url;
    media.cover = toHttps(stringValue(coverUrl)) || "";
    media.url = videoUrl;
    media.quality = "origin";

    const dur = Number(video.duration_ms || video.duration);
    if (Number.isFinite(dur) && dur > 0) media.duration = dur >= 1000 ? Math.round(dur / 100) / 1000 : dur;
    media.create_time = Number(common.create_time) || 0;

    const backups = [];
    if (originVideo.video_url && originVideo.video_url !== videoUrl) {
        backups.push({label: "origin_video", quality: "origin", url: toHttps(originVideo.video_url)});
    }
    for (const [q, item] of Object.entries(transcoded)) {
        if (item && item.video_url && item.video_url !== videoUrl) {
            backups.push({label: q, quality: q, url: toHttps(item.video_url)});
        }
    }
    media.video_backup = backups;
    media.extra = {
        item_id: stringValue(common.published_item_id || itemId),
        create_time: Number(common.create_time) || 0,
        statistics: {
            usage_num: Number(statistic.usage_num) || 0,
            favorite_num: Number(statistic.favorite_num) || 0,
            play_num: Number(statistic.play_num) || 0,
        },
    };
    return output(200, "解析成功", finalizeMedia(media));
}
