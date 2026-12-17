/**
 * B 站视频解析模块（平台无关）。移植自 api/bilibili/BilibiliParser.php。
 * 免登录、无 WBI 签名：view 取元数据 + playurl 取 durl 直链。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const BILI_API = "https://api.bilibili.com";
const BILI_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_14_6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/94.0.0.0 Safari/537.36";
const BILI_REFERER = "https://www.bilibili.com/";

async function biliRequest(path) {
    const res = await platformFetch(BILI_API + path, {
        headers: {
            "user-agent": BILI_UA,
            referer: BILI_REFERER,
            accept: "application/json, text/plain, */*",
        },
    });
    const text = await res.text();
    try { return JSON.parse(text); } catch { return null; }
}

/** 从 bilibili / b23.tv 链接提取 BV 号。b23.tv 先跟随跳转。 */
async function biliExtractBvid(url) {
    let current = url;
    let parsed;
    try { parsed = new URL(current); } catch { return ""; }
    if (/(^|\.)b23\.tv$/i.test(parsed.hostname)) {
        current = await platformResolveRedirect(current);
        try { parsed = new URL(current); } catch { return ""; }
    }
    // 路径里的 BV 号（/video/BVxxx）
    const m = current.match(/\/video\/(BV[0-9A-Za-z]{10})/i);
    if (m) return m[1];
    // 整段就是 BV 号
    const bare = current.match(/^(BV[0-9A-Za-z]{10})$/i);
    return bare ? bare[1] : "";
}

async function parseBilibili(rawUrl) {
    const bvid = await biliExtractBvid(rawUrl);
    if (!bvid) return output(400, "无法从链接中提取 BV 号");

    const view = await biliRequest(`/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`);
    if (!view || view.code !== 0 || !view.data) {
        return output(404, "B站未返回视频信息（可能已删除或需要登录）");
    }
    const v = view.data;
    const pages = Array.isArray(v.pages) ? v.pages : [];

    // 逐 P 取播放直链（并发，数量有界）
    const pageResults = await Promise.all(pages.slice(0, 30).map(async (page, index) => {
        const cid = page.cid;
        const play = await biliRequest(
            `/x/player/playurl?otype=json&fnver=0&fnval=3&player=3&qn=112&bvid=${encodeURIComponent(bvid)}&cid=${encodeURIComponent(String(cid))}&platform=html5&high_quality=1`
        );
        let durl = play && play.data && Array.isArray(play.data.durl) ? play.data.durl[0] : null;
        let videoUrl = durl && durl.url ? String(durl.url) : "";
        // 换成原项目使用的加速镜像域；拿不到就保留原始 url。
        if (videoUrl) {
            videoUrl = videoUrl.replace(/^https?:\/\/[^/]+\//, "https://upos-sz-mirrorhw.bilivideo.com/");
        }
        return {
            title: stringValue(page.part),
            duration: Number(page.duration) || 0,
            url: toHttps(videoUrl) || "",
            index: index + 1,
            accept: play && play.data && Array.isArray(play.data.accept_description)
                ? play.data.accept_description : [],
        };
    }));

    const validPages = pageResults.filter((p) => p.url);
    if (!validPages.length) return output(404, "B站未返回可用播放地址（可能需要登录 Cookie）");

    const first = validPages[0];
    const media = emptyMedia("video");
    media.title = stringValue(v.title);
    media.desc = stringValue(v.desc);
    media.author = {
        name: stringValue(v.owner && v.owner.name),
        id: stringValue(v.owner && v.owner.mid),
        avatar: toHttps(stringValue(v.owner && v.owner.face)) || "",
    };
    media.cover = toHttps(stringValue(v.pic)) || "";
    media.url = first.url;
    media.duration = first.duration || null;
    media.create_time = Number(v.pubdate) || 0;
    if (Array.isArray(validPages[0].accept) && validPages[0].accept.length) {
        media.quality = stringValue(validPages[0].accept[0]);
    }
    media.video_backup = validPages.slice(1).map((p) => ({
        label: `P${p.index} ${p.title}`,
        quality: p.accept && p.accept[0] ? stringValue(p.accept[0]) : "",
        url: p.url,
    }));
    media.extra = {
        bvid,
        aid: String(v.aid || ""),
        pages: validPages.map((p) => ({index: p.index, title: p.title, duration: p.duration, url: p.url})),
        total_pages: validPages.length,
    };

    return output(200, "解析成功", finalizeMedia(media));
}
