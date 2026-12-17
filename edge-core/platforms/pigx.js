/**
 * 皮皮搞笑视频解析模块（平台无关）。移植自 api/pipigx.php。
 * 免登录：URL query 取 pid/mid，POST h5.pipigx.com/ppapi/share/fetch_content。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

async function parsePigx(rawUrl) {
    let pid = "";
    let mid = "";
    try {
        const u = new URL(rawUrl);
        pid = u.searchParams.get("pid") || "";
        mid = u.searchParams.get("mid") || "";
    } catch { /* ignore */ }
    if (!pid || !mid) {
        const landed = await platformResolveRedirect(rawUrl);
        try {
            const u = new URL(landed);
            pid = pid || u.searchParams.get("pid") || "";
            mid = mid || u.searchParams.get("mid") || "";
        } catch { /* ignore */ }
    }
    if (!pid || !mid) return output(404, "提取参数出错，缺少 pid 或 mid");

    let text;
    try {
        const res = await platformFetch("https://h5.pipigx.com/ppapi/share/fetch_content", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "user-agent": DEFAULT_UA,
            },
            body: JSON.stringify({pid: parseInt(pid, 10) || pid, mid: parseInt(mid, 10) || mid, type: "post"}),
        });
        text = await res.text();
    } catch (error) {
        return output(500, `皮皮搞笑接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "皮皮搞笑接口返回非 JSON 数据"); }
    const post = json && json.data && json.data.post;
    if (!isObject(post)) return output(500, "响应中缺少 data.post 字段");
    const videos = Array.isArray(post.videos) ? post.videos.filter((v) => isObject(v)) : [];
    const first = videos[0] || {};

    const media = emptyMedia("video");
    media.title = stringValue(post.content);
    media.desc = media.title;
    media.cover = first.thumb ? toHttps("https://file.ippzone.com/img/frame/id/" + stringValue(first.thumb)) : "";
    media.url = toHttps(stringValue(first.url)) || null;
    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    media.extra = {pid: stringValue(pid), mid: stringValue(mid)};
    return output(200, "解析成功", finalizeMedia(media));
}
