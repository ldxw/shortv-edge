/**
 * 豆包视频解析模块（平台无关）。移植自 api/doubao/video/DoubaoParser.php。
 * 免登录：POST creativity/share/get_video_share_info，携带游客 ttwid。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const DOUBAO_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36";
const DOUBAO_TTWID = "1%7CFGYNcsGXqieXVBP4QNemEXTZLZoArf0NEPXt1WhSmm8%7C1772615343%7Cc6580d4acaa52df7479b610305cc558176ba8dfcdd55bf8d9ce6fe86d3948009";
const DOUBAO_API = "https://www.doubao.com/creativity/share/get_video_share_info?version_code=20800&language=zh-CN&device_platform=web&aid=497858&real_aid=497858&pkg_type=release_version&device_id=&pc_version=3.8.3&region=&sys_region=&samantha_web=1&use-olympus-account=1&web_tab_id=4d5d17a6-6729-4c1e-9f55-09f093100f0a";

async function parseDoubao(rawUrl) {
    let current = await platformResolveRedirect(rawUrl);
    let parsed;
    try { parsed = new URL(current); } catch { return output(400, "链接格式错误"); }
    const shareId = parsed.searchParams.get("share_id") || "";
    const videoId = parsed.searchParams.get("video_id") || "";
    if (!shareId || !videoId) return output(400, "无法从链接提取 share_id / video_id");

    const body = JSON.stringify({share_id: shareId, vid: videoId, creation_id: ""});
    const referer = `https://www.doubao.com/video-sharing?share_id=${shareId}&source_type=mobile&video_id=${videoId}&share_scene=video_viewer`;
    let text;
    try {
        const res = await platformFetch(DOUBAO_API, {
            method: "POST",
            headers: {
                "content-type": "application/json",
                accept: "application/json, text/plain, */*",
                "accept-language": "zh-CN,zh;q=0.9",
                origin: "https://www.doubao.com",
                referer,
                "user-agent": DOUBAO_UA,
                cookie: `i18next=zh-CN; ttwid=${DOUBAO_TTWID}`,
            },
            body,
        });
        text = await res.text();
    } catch (error) {
        return output(500, `豆包接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "豆包接口返回非 JSON 数据"); }
    if (!json || json.code !== 0) return output(500, "解析失败，豆包接口返回错误", []);

    // 原项目直接透传 data；这里归一到统一媒体结构。
    const data = json.data || json;
    const media = emptyMedia("video");
    const video = data.video || data.video_info || {};
    const author = data.author || {};
    media.title = stringValue(data.title || data.desc || data.description);
    media.desc = media.title;
    media.author = {
        name: stringValue(author.name || author.nickname),
        id: stringValue(author.id || author.uid),
        avatar: toHttps(stringValue(author.avatar || author.avatar_url)) || "",
    };
    media.cover = toHttps(stringValue(data.cover || data.cover_url || video.cover_url)) || "";
    media.url = toHttps(stringValue(
        video.video_url || video.play_url || video.download_url || data.video_url || data.url
    )) || null;
    const dur = Number(video.duration || video.duration_ms);
    if (Number.isFinite(dur) && dur > 0) media.duration = dur >= 1000 ? Math.round(dur / 100) / 1000 : dur;
    media.create_time = Number(data.create_time) || 0;
    if (!media.url) return output(404, "豆包接口未返回可用播放地址");
    return output(200, "解析成功", finalizeMedia(media));
}
