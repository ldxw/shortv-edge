/**
 * 微博视频解析模块（平台无关）。移植自 api/weibo.php。
 * 免登录、无签名：POST weibo.com/tv/api/component 取 Component_Play_Playinfo。
 * 由 build.py 内联进 handleParse 的 IIFE，函数声明提升后对主分派可见。
 */

/** 从微博链接提取视频 oid（fid）。t.cn 短链先跟随跳转。 */
async function weiboVideoId(url) {
    let current = String(url || "").trim();
    // 老式纯 mid 格式（数字:数字，无 URL 前缀）：PHP weibo_v.php 直接接受
    if (!/^https?:\/\//i.test(current) && /^\d+:\d+$/.test(current)) return current;
    let parsed;
    try { parsed = new URL(current); } catch { return ""; }

    if (/t\.cn$/i.test(parsed.hostname)) {
        current = await platformResolveRedirect(current);
        try { parsed = new URL(current); } catch { return ""; }
    }

    let id = parsed.searchParams.get("fid") || "";
    if (!id) {
        // PHP 用 preg_match('/fid=(.*)/', $url) 从原始串抓，兼容 fragment / 非标准 query
        const m = current.match(/[?&#]fid=([^&#/\s]+)/i);
        if (m) id = m[1];
    }
    if (!id) {
        const m = current.match(/weibo\.com\/tv\/(?:show|v)\/([^?&#/]+)/i);
        if (m) id = m[1];
    }
    if (!id) {
        // m.weibo.cn 的 mid（数字:数字）形态
        const m = current.match(/\d+:\d+/);
        if (m) id = m[0];
    }
    return id;
}

/** 质量字符串 → 契约 quality 描述与优先级。 */
function weiboQuality(label) {
    if (/2K/i.test(label)) return {quality: "2K", priority: 4};
    if (/1080/i.test(label)) return {quality: "1080p", priority: 3};
    if (/720/i.test(label)) return {quality: "720p", priority: 2};
    if (/480/i.test(label)) return {quality: "480p", priority: 1};
    if (/360/i.test(label)) return {quality: "360p", priority: 0};
    return {quality: "", priority: -1};
}

async function parseWeibo(rawUrl) {
    const oid = await weiboVideoId(rawUrl);
    if (!oid) return output(404, "无法从链接中提取微博视频 ID");

    const api = `https://weibo.com/tv/api/component?page=${encodeURIComponent(`/tv/show/${oid}`)}`;
    const payload = "data=" + encodeURIComponent(JSON.stringify({Component_Play_Playinfo: {oid}}));
    let text;
    try {
        const res = await platformFetch(api, {
            method: "POST",
            headers: {
                "content-type": "application/x-www-form-urlencoded",
                "user-agent": DEFAULT_UA,
                referer: "https://weibo.com/",
                origin: "https://weibo.com",
            },
            body: payload,
        });
        text = await res.text();
    } catch (error) {
        return output(500, `微博接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "微博接口返回非 JSON 数据"); }
    if (json && json.code !== 100000) {
        return output(404, "解析失败，视频不存在或接口已失效");
    }
    const info = json && json.data && json.data.Component_Play_Playinfo;
    if (!info || typeof info !== "object") {
        return output(404, "微博接口未返回播放信息");
    }

    const media = emptyMedia("video");
    media.title = stringValue(info.title);
    media.desc = media.title;
    media.author = {
        name: stringValue(info.author),
        id: stringValue(info.author_id),
        avatar: toHttps(stringValue(info.avatar)) || "",
    };
    media.cover = toHttps(stringValue(info.cover_image)) || "";

    // urls: { 质量标签: 相对地址(//...) }，按清晰度选最优主地址，其余进 video_backup。
    const backups = [];
    let best = null;
    if (info.urls && typeof info.urls === "object") {
        for (const [label, raw] of Object.entries(info.urls)) {
            const full = toHttps("https:" + String(raw).replace(/^https?:/, "")) || "";
            if (!full) continue;
            const q = weiboQuality(label);
            backups.push({label: String(label), quality: q.quality, url: full});
            if (!best || q.priority > best.priority) best = {...q, url: full, label: String(label)};
        }
    }
    if (!best) return output(404, "微博接口未返回可用播放地址");
    media.url = best.url;
    media.quality = best.quality;
    media.video_backup = backups
        .filter((b) => b.url !== media.url)
        .map((b) => ({label: b.label, quality: b.quality, url: b.url}));

    const dur = Number(info.duration_time);
    if (Number.isFinite(dur) && dur > 0) media.duration = dur;

    media.extra = {
        play_count: info.play_count ?? "",
        reposts_count: info.reposts_count ?? "",
        comments_count: info.comments_count ?? "",
        attitudes_count: info.attitudes_count ?? "",
        ip_info: stringValue(info.ip_info_str),
        date: stringValue(info.date),
    };

    return output(200, "解析成功", finalizeMedia(media));
}
