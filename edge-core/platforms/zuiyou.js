/**
 * 最右视频解析模块（平台无关）。移植自 api/zuiyou.php。
 * 免登录：POST share.xiaochuankeji.cn/planck/share/post/detail_h5。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

/** 从 URL（必要时跟随重定向）提取 pid。 */
async function zuiyouPid(rawUrl) {
    let pid = "";
    try { pid = new URL(rawUrl).searchParams.get("pid") || ""; } catch { /* ignore */ }
    if (pid) return pid;
    const landed = await platformResolveRedirect(rawUrl);
    try { pid = new URL(landed).searchParams.get("pid") || ""; } catch { /* ignore */ }
    return pid;
}

async function parseZuiyou(rawUrl) {
    const pid = await zuiyouPid(rawUrl);
    if (!pid) return output(404, "找不到有效的 pid 参数（包括重定向后）");

    let text;
    try {
        const res = await platformFetch("https://share.xiaochuankeji.cn/planck/share/post/detail_h5", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "accept": "application/json",
                "user-agent": DEFAULT_UA,
            },
            body: JSON.stringify({pid: parseInt(pid, 10) || pid, h_av: "5.2.13.011"}),
        });
        text = await res.text();
    } catch (error) {
        return output(500, `最右接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "最右接口返回非 JSON 数据"); }
    const post = json && json.data && json.data.post;
    if (!isObject(post)) return output(404, "最右接口未返回帖子数据");

    const member = isObject(post.member) ? post.member : {};
    const imgs = Array.isArray(post.imgs) ? post.imgs : [];
    const firstImg = isObject(imgs[0]) ? imgs[0] : {};
    const videos = isObject(post.videos) ? post.videos : {};
    const vid = firstImg.id;
    const videoObj = isObject(videos[vid]) ? videos[vid] : null;

    const media = emptyMedia(videoObj ? "video" : "image");
    media.title = stringValue(post.content);
    media.desc = media.title;
    const originUrls = member.avatar_urls && member.avatar_urls.origin && member.avatar_urls.origin.urls;
    media.author = {
        name: stringValue(member.name),
        id: stringValue(member.uid || member.id),
        avatar: toHttps(stringValue(Array.isArray(originUrls) ? originUrls[0] : "")) || "",
    };

    const imgUrls = firstImg.urls && firstImg.urls["540_webp"] && firstImg.urls["540_webp"].urls;
    media.cover = toHttps(stringValue(Array.isArray(imgUrls) ? imgUrls[0] : "")) || "";

    if (videoObj) {
        media.url = toHttps(stringValue(videoObj.url)) || null;
        media.extra = {vid: stringValue(vid)};
    } else {
        const images = [];
        for (const img of imgs) {
            const list = img && img.urls && img.urls["540_webp"] && img.urls["540_webp"].urls;
            const u = stringValue(Array.isArray(list) ? list[0] : "");
            if (u) images.push(u);
        }
        media.images = images;
        media.url = images[0] || null;
    }

    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    return output(200, "解析成功", finalizeMedia(media));
}
