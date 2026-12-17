/**
 * 今日头条视频解析模块（平台无关）。移植自 api/toutiao.php。
 * 免登录：抓 www.toutiao.com/video/{id} 页面的 RENDER_DATA（URL 编码 JSON）。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const TOUTIAO_UA =
    "Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/95.0.4638.69 Safari/537.36";

/** 从落地 URL 提取视频 id：优先 /video/{id}，否则取最长数字串。 */
function toutiaoExtractId(url) {
    try {
        const u = new URL(url);
        const m = u.pathname.match(/\/video\/(\d+)/);
        if (m) return m[1];
    } catch {
        // 落到下面的纯文本提取
    }
    const runs = String(url).match(/\d+/g) || [];
    let best = "";
    for (const run of runs) {
        if (run.length > best.length) best = run;
    }
    return best;
}

async function parseToutiao(rawUrl) {
    const landed = await platformResolveRedirect(rawUrl);
    const videoId = toutiaoExtractId(landed);
    if (!videoId) return output(400, "无法解析视频 ID");

    let html;
    try {
        const res = await platformFetch(`https://www.toutiao.com/video/${videoId}`, {
            headers: {"user-agent": TOUTIAO_UA, "accept-language": "zh-CN,zh;q=0.9"},
        });
        html = await res.text();
    } catch (error) {
        return output(500, `今日头条请求失败：${safeErrorMessage(error)}`);
    }

    const marker = '<script id="RENDER_DATA" type="application/json">';
    const pos = html.indexOf(marker);
    if (pos === -1) return output(404, "无法找到数据");
    const rest = html.slice(pos + marker.length);
    const end = rest.indexOf("</script>");
    if (end === -1) return output(404, "无法正确提取JSON数据，未找到结束标签");

    let parsed;
    try {
        parsed = JSON.parse(safeDecode(rest.slice(0, end)));
    } catch {
        return output(404, "JSON解析失败");
    }
    const data = parsed && parsed.data;
    const initial = isObject(data) && isObject(data.initialVideo) ? data.initialVideo : null;
    if (!data || !data.itemId || !initial) {
        return output(404, "当前分享链接已失效！");
    }

    const cell = isObject(initial.itemCell) ? initial.itemCell : {};
    const info = isObject(cell.userInfo) ? cell.userInfo : {};
    const play = isObject(initial.videoPlayInfo) ? initial.videoPlayInfo : {};
    const list = Array.isArray(play.video_list) ? play.video_list : [];
    const pick = (isObject(list[2]) && list[2].main_url) || (isObject(list[1]) && list[1].main_url) || "";

    const media = emptyMedia("video");
    media.title = stringValue(initial.title || info.description);
    media.desc = stringValue(info.description);
    media.author = {
        name: stringValue(info.name),
        id: stringValue(info.userID),
        avatar: toHttps(stringValue(info.avatarURL)) || "",
    };
    media.cover = toHttps(stringValue(initial.coverUrl)) || "";
    media.url = toHttps(pick) || null;
    media.quality = isObject(list[2]) && list[2].main_url ? "" : "low";

    const music = isObject(cell.videoAbility) && isObject(cell.videoAbility.music) ? cell.videoAbility.music : {};
    media.music = {
        title: stringValue(music.title || music.music_name),
        author: stringValue(music.user_name || music.author),
        url: toHttps(stringValue(music.play_url || music.url)) || "",
        cover: "",
    };
    media.extra = {item_id: stringValue(data.itemId), video_type: stringValue(data.videoType)};

    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    return output(200, "解析成功", finalizeMedia(media));
}
