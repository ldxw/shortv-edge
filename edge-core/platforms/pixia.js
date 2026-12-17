/**
 * 皮皮虾视频解析模块（平台无关）。移植自 api/ppxia.php。
 * 免登录：短链跟随到落地 URL，取 cell_id 后请求 cell_h5_comment 接口。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

/** 从分享链接（必要时跟随重定向）提取 item id。 */
async function pixiaItemId(rawUrl) {
    let current = rawUrl;
    try {
        const u = new URL(current);
        if (/\d/.test(u.pathname) || /item\//.test(u.pathname)) {
            const m = current.match(/item\/([^?&#/]+)/);
            if (m) return m[1];
        }
    } catch { /* ignore */ }
    const landed = await platformResolveRedirect(current);
    const m = landed.match(/item\/([^?&#/]+)/);
    return m ? m[1] : "";
}

async function parsePixia(rawUrl) {
    const itemId = await pixiaItemId(rawUrl);
    if (!itemId) return output(404, "无法从链接中提取视频 ID");

    const api = `https://h5.pipix.com/bds/cell/cell_h5_comment/?count=5&aid=1319&app_name=super&cell_id=${encodeURIComponent(itemId)}`;
    let text;
    try {
        const res = await platformFetch(api, {
            headers: {"user-agent": DEFAULT_UA, "accept": "application/json"},
        });
        text = await res.text();
    } catch (error) {
        return output(500, `皮皮虾接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "皮皮虾接口返回非 JSON 数据"); }
    const comments = json && json.data && json.data.cell_comments;
    const commentInfo = Array.isArray(comments) && isObject(comments[1]) ? comments[1].comment_info : null;
    const item = commentInfo && isObject(commentInfo.item) ? commentInfo.item : null;
    if (!item) return output(404, "解析失败，未找到所需数据");

    const author = isObject(item.author) ? item.author : {};
    const videoHigh = item.video && item.video.video_high;
    const videoUrl = videoHigh && Array.isArray(videoHigh.url_list) && isObject(videoHigh.url_list[0])
        ? videoHigh.url_list[0].url : "";

    const media = emptyMedia(videoUrl ? "video" : "image");
    media.title = stringValue(item.content);
    media.desc = media.title;
    const avatarList = author.avatar && author.avatar.download_list;
    media.author = {
        name: stringValue(author.name),
        id: stringValue(author.id || author.user_id),
        avatar: toHttps(stringValue(Array.isArray(avatarList) && isObject(avatarList[0]) ? avatarList[0].url : "")) || "",
    };
    const coverList = item.cover && item.cover.url_list;
    media.cover = toHttps(stringValue(Array.isArray(coverList) ? coverList[0] : "")) || "";

    const note = isObject(item.note) ? item.note : {};
    const images = [];
    if (Array.isArray(note.multi_image)) {
        for (const img of note.multi_image) {
            const list = img && img.url_list;
            const u = Array.isArray(list) && isObject(list[0]) ? list[0].url : "";
            if (u) images.push(u);
        }
    }

    if (videoUrl) {
        media.url = toHttps(stringValue(videoUrl)) || null;
    } else {
        media.images = images;
        media.url = images[0] || null;
    }
    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    media.extra = {item_id: itemId};
    return output(200, "解析成功", finalizeMedia(media));
}
