/**
 * 小红书视频/图文/实况解析模块（平台无关）。移植自 api/xiaohongshu/XiaohongshuParser.php。
 * 免登录、无签名：抓页面 window.__INITIAL_STATE__，必要时用 xsec_token 走 discovery/item 页。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const XHS_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/122.0.0.0";
const XHS_UA_MOBILE = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0";
const XHS_REFERER = "https://www.xiaohongshu.com/";

async function xhsExtractId(url) {
    let current = String(url).replace(/xhs\.com/g, "xhslink.com");
    let parsed;
    try { parsed = new URL(current); } catch { return {id: "", url: current}; }
    if (parsed.hostname !== "www.xiaohongshu.com") {
        current = await platformResolveRedirect(current);
    }
    const patterns = [
        /\/discovery\/item\/([a-zA-Z0-9]+)/,
        /\/explore\/([a-zA-Z0-9]+)/,
        /\/item\/([a-zA-Z0-9]+)/,
        /\/note\/([a-zA-Z0-9]+)/,
    ];
    for (const re of patterns) {
        const m = current.match(re);
        if (m) return {id: m[1], url: current};
    }
    return {id: "", url: current};
}

async function xhsFetch(url, ua) {
    const res = await platformFetch(url, {
        headers: {
            "user-agent": ua || XHS_UA,
            accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
            "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
            referer: XHS_REFERER,
        },
    });
    return res.text();
}

/** 去水印图片 URL 重写。 */
function xhsImageUrl(url) {
    let raw = stringValue(url);
    if (!raw) return "";
    // 多个 URL 粘连：按 http 出现处切开，逐个处理
    if (/3http/.test(raw) && !/^http/.test(raw)) {
        const parts = raw.split(/(?=3http)/).map((u) => xhsImageUrl(u.replace(/^3http/, "http")));
        return parts.join("");
    }
    let m = raw.match(/\/oss-sg\/([a-zA-Z0-9_]+)\/([a-zA-Z0-9]+)!/)
        || raw.match(/\/([a-zA-Z0-9_]+)\/([a-zA-Z0-9]+)!/);
    if (m && !/^[a-f0-9]{32}$/.test(m[1]) && !/^\d+$/.test(m[1])) {
        return `https://sns-img-hw.xhscdn.com/${m[1]}/${m[2]}?imageView2/2/w/0/format/jpg`;
    }
    m = raw.match(/(notes_pre_post|spectrum|notes_uhdr)\/([a-zA-Z0-9]+)/);
    if (m) return `https://sns-img-hw.xhscdn.com/${m[1]}/${m[2]}?imageView2/2/w/0/format/jpg`;
    m = raw.match(/\/([a-zA-Z0-9]+)!/);
    if (m) return `https://ci.xiaohongshu.com/${m[1]}?imageView2/2/w/0/format/jpg`;
    return raw;
}

function xhsFindNote(state, id) {
    if (!state || typeof state !== "object") return null;
    const map = state.note && state.note.noteDetailMap;
    if (map && map[id] && map[id].note) return map[id].note;
    const nd = state.noteData && state.noteData.data && state.noteData.data.noteData;
    return nd || null;
}

function xhsStreams(note) {
    const stream = note && note.video && note.video.media && note.video.media.stream;
    const out = [];
    for (const codec of ["h265", "h264"]) {
        const list = stream && Array.isArray(stream[codec]) ? stream[codec] : [];
        for (const s of list) {
            if (s && s.masterUrl) out.push({...s, _codec: codec});
        }
    }
    out.sort((a, b) => {
        if (a._codec !== b._codec) return a._codec === "h265" ? -1 : 1;
        const ba = Number(a.avgBitrate || a.videoBitrate || 0);
        const bb = Number(b.avgBitrate || b.videoBitrate || 0);
        return bb - ba;
    });
    return out;
}

function xhsFormatNote(note, id) {
    if (!note) return null;
    let type = stringValue(note.type || "image");
    if (type === "normal") type = "image";

    const media = emptyMedia(type === "video" ? "video" : "image");
    media.type = type;
    media.title = stringValue(note.title);
    media.desc = stringValue(note.desc);
    const user = note.user || {};
    media.author = {
        name: stringValue(user.nickname || user.nickName),
        id: stringValue(user.userId),
        avatar: toHttps(stringValue(user.avatar)) || "",
    };

    // 封面
    let coverUrl = "";
    const imgList = Array.isArray(note.imageList) ? note.imageList : [];
    if (imgList.length) {
        const f = imgList[0] || {};
        coverUrl = f.urlPre || f.urlDefault || f.url || "";
    }
    const vid = note.video || {};
    if (!coverUrl && type === "video" && vid.image && vid.image.thumbnailFileid) {
        coverUrl = "https://sns-img-hw.xhscdn.com/" + vid.image.thumbnailFileid;
    }
    if (!coverUrl && note.cover && note.cover.url) coverUrl = note.cover.url;
    if (!coverUrl && note.cover && note.cover.fileId) {
        coverUrl = "https://sns-img-hw.xhscdn.com/" + note.cover.fileId + "?imageView2/2/w/0/format/jpg";
    }
    media.cover = xhsImageUrl(coverUrl);

    // 视频
    if (type === "video") {
        const streams = xhsStreams(note);
        if (streams.length) {
            media.url = toHttps(streams[0].masterUrl) || null;
            media.video_backup = streams.slice(1).map((s) => ({label: s._codec, quality: "", url: toHttps(s.masterUrl)}));
        } else if (vid.consumer && vid.consumer.originVideoKey) {
            media.url = toHttps("https://sns-video-bd.xhscdn.com/" + vid.consumer.originVideoKey);
        }
    }

    // 图片 + 实况
    if (imgList.length) {
        for (const img of imgList) {
            const iu = img.url || img.urlDefault || img.urlPre;
            if (iu) media.images.push(xhsImageUrl(iu));
            const liveStream = (img.stream && img.stream.h264 && img.stream.h264[0] && img.stream.h264[0].masterUrl)
                || (img.stream && img.stream.h265 && img.stream.h265[0] && img.stream.h265[0].masterUrl);
            if (liveStream) {
                media.live_photo.push({image: xhsImageUrl(iu || ""), video: toHttps(liveStream)});
            }
        }
        if (media.live_photo.length) media.type = "live";
        if (media.type !== "video") media.url = null;
    }

    media.create_time = Number(note.time) ? Math.floor(Number(note.time) / 1000) : 0;
    media.extra = {note_id: stringValue(note.noteId || id), type: stringValue(note.type)};
    return finalizeMedia(media);
}

function xhsExtractFromHtml(html, id) {
    const state = extractScriptJson(html, "__INITIAL_STATE__");
    const note = xhsFindNote(state, id);
    return note ? xhsFormatNote(note, id) : null;
}

async function parseXiaohongshu(rawUrl) {
    let {id, url} = await xhsExtractId(rawUrl);
    if (!id) return output(400, "链接格式错误，无法提取笔记 ID");

    let html = await xhsFetch(url, XHS_UA);
    let media = xhsExtractFromHtml(html, id);

    // 备用 UA 重试
    if (!media) {
        html = await xhsFetch(url, XHS_UA_MOBILE);
        media = xhsExtractFromHtml(html, id);
    }

    // 取 xsec_token 走 discovery/item 页
    if (!media) {
        let token = "";
        const m1 = html.match(/token=(.*?)&/);
        const m2 = html.match(/"xsec_token":\s*"([^"]+)"/);
        token = m1 ? m1[1] : (m2 ? m2[1] : "");
        if (token) {
            const apiUrl = `https://www.xiaohongshu.com/discovery/item/${id}?app_platform=android&ignoreEngage=true&app_version=8.69.5&share_from_user_hidden=true&xsec_source=app_share&type=video&xsec_token=${encodeURIComponent(token)}`;
            const apiHtml = await xhsFetch(apiUrl, XHS_UA_MOBILE);
            media = xhsExtractFromHtml(apiHtml, id);
        }
    }

    if (!media) return output(404, "解析失败，未找到有效笔记内容（可能需要 Cookie）");
    return output(200, "解析成功", media);
}
