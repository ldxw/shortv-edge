/**
 * 快手视频/图集解析模块（平台无关）。移植自 api/kuaishou/KuaishouSpider.php。
 * 免登录、无签名：抓页面 HTML 内嵌 window.INIT_STATE / __APOLLO_STATE__ JSON。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const KS_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const KS_REFERER = "https://www.kuaishou.com/";

/** 跟随短链后，从最终 URL 提取内容类型与 ID。 */
async function ksContentId(url) {
    let current = await platformResolveRedirect(url);
    for (const type of ["short-video", "long-video", "photo"]) {
        const m = current.match(new RegExp("/" + type + "/([^?&#/]+)"));
        if (m) return {type, id: m[1], url: current};
    }
    return {type: "", id: "", url: current};
}

async function ksFetchPage(url) {
    const res = await platformFetch(url, {
        headers: {
            "user-agent": KS_UA,
            referer: KS_REFERER,
            accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "accept-language": "zh-CN,zh;q=0.9",
        },
    });
    return res.text();
}

/** 在 INIT_STATE 里找第一个含 photo 的对象（不依赖内部 key 前缀）。 */
function ksFindPhoto(state) {
    if (!state || typeof state !== "object") return null;
    const walk = (node, depth) => {
        if (!node || typeof node !== "object" || depth > 6) return null;
        if (Array.isArray(node.photo)) return node;
        if (node.photo && typeof node.photo === "object") return node;
        for (const value of Object.values(node)) {
            const hit = walk(value, depth + 1);
            if (hit) return hit;
        }
        return null;
    };
    return walk(state, 0);
}

function ksMediaFromPhoto(photo) {
    if (!photo) return null;
    const media = emptyMedia("video");
    media.title = stringValue(photo.caption);
    media.desc = media.title;
    media.author = {
        name: stringValue(photo.userName),
        id: stringValue(photo.userId || photo.authorId),
        avatar: toHttps(stringValue(photo.headUrl)) || "",
    };
    const cover = photo.coverUrls && photo.coverUrls[0] && photo.coverUrls[0].url;
    media.cover = toHttps(stringValue(cover)) || "";

    const music = photo.music || photo.soundTrack;
    if (music && typeof music === "object") {
        const audio = music.audioUrls && music.audioUrls[0] && music.audioUrls[0].url;
        const coverUrl = (music.imageUrls && music.imageUrls[0] && music.imageUrls[0].url)
            || (music.avatarUrls && music.avatarUrls[0] && music.avatarUrls[0].url);
        media.music = {
            title: stringValue(music.name),
            author: stringValue(music.artist),
            url: toHttps(stringValue(audio)) || "",
            cover: toHttps(stringValue(coverUrl)) || "",
        };
    }

    // 图集：ext_params.atlas.list
    const atlas = photo.ext_params && photo.ext_params.atlas;
    const imageList = atlas && Array.isArray(atlas.list) ? atlas.list : [];
    if (imageList.length) {
        media.type = "image";
        media.url = null;
        media.images = imageList.map((p) => toHttps("https://tx2.a.yximgs.com/" + String(p)));
        media.cover = media.images[0];
        if (atlas.music) {
            media.music = {title: "", author: "", url: toHttps("https://txmov2.a.kwimgs.com" + String(atlas.music)), cover: ""};
        }
        media.extra = {count: imageList.length};
        return finalizeMedia(media);
    }

    // 单图：SINGLE_PICTURE
    if (photo.photoType === "SINGLE_PICTURE" || photo.singlePicture === true) {
        if (media.cover) {
            media.type = "image";
            media.url = null;
            media.images = [media.cover];
            return finalizeMedia(media);
        }
    }

    // 视频：mainMvUrls → manifest
    let videoUrl = photo.mainMvUrls && photo.mainMvUrls[0] && photo.mainMvUrls[0].url;
    if (!videoUrl) {
        const rep = photo.manifest && photo.manifest.adaptationSet
            && photo.manifest.adaptationSet[0] && photo.manifest.adaptationSet[0].representation
            && photo.manifest.adaptationSet[0].representation[0];
        videoUrl = rep && rep.url;
    }
    if (videoUrl) {
        media.type = "video";
        media.url = toHttps(String(videoUrl)) || null;
        return finalizeMedia(media);
    }
    return null;
}

function ksMediaFromApollo(state, contentType) {
    const client = state && state.defaultClient;
    if (!client || typeof client !== "object") return null;
    // 找任意 VisionVideoDetailPhoto:* 项
    let videoData = null;
    let authorData = null;
    for (const [key, value] of Object.entries(client)) {
        if (key.indexOf("VisionVideoDetailPhoto:") === 0 && value && typeof value === "object") videoData = value;
        if (key.indexOf("VisionVideoDetailAuthor:") === 0 && value && typeof value === "object" && !authorData) authorData = value;
    }
    if (!videoData) return null;
    let videoUrl = "";
    if (contentType === "long-video") {
        const rep = videoData.manifestH265 && videoData.manifestH265.json
            && videoData.manifestH265.json.adaptationSet
            && videoData.manifestH265.json.adaptationSet[0]
            && videoData.manifestH265.json.adaptationSet[0].representation
            && videoData.manifestH265.json.adaptationSet[0].representation[0];
        videoUrl = rep && rep.backupUrl && rep.backupUrl[0];
    } else {
        videoUrl = videoData.photoUrl;
    }
    if (!videoUrl) return null;
    const image = contentType === "photo";
    const media = emptyMedia(image ? "image" : "video");
    media.title = stringValue(videoData.caption);
    media.desc = media.title;
    media.author = {
        name: stringValue(authorData && (authorData.name || authorData.nickName)),
        id: stringValue(authorData && authorData.id),
        avatar: toHttps(stringValue(authorData && (authorData.headerUrl || authorData.headUrl))) || "",
    };
    media.cover = toHttps(stringValue(videoData.coverUrl)) || "";
    if (image) {
        media.url = null;
        media.images = [toHttps(String(videoUrl))];
        media.cover = media.images[0];
    } else {
        media.url = toHttps(String(videoUrl)) || null;
    }
    return finalizeMedia(media);
}

async function parseKuaishou(rawUrl) {
    const {type, url} = await ksContentId(rawUrl);
    const html = await ksFetchPage(url);
    if (!html) return output(500, "快手页面获取失败");

    // INIT_STATE 优先
    const initState = extractScriptJson(html, "INIT_STATE") || extractScriptJson(html, "__INITIAL_STATE__");
    const photo = ksFindPhoto(initState);
    let media = ksMediaFromPhoto(photo);

    // APOLLO_STATE 兜底：先清掉内联函数再解析
    if (!media) {
        let apolloRaw = null;
        const m = html.match(/window\.__APOLLO_STATE__\s*=\s*([\s\S]*?)<\/script>/);
        if (m) apolloRaw = m[1]
            .replace(/function\s*\([^)]*\)\s*\{[^}]*\}/g, ":")
            .replace(/,\s*(?=[}\]])/g, "")
            .replace(/;\(:\(\)\);/g, "");
        let apollo = null;
        if (apolloRaw) {
            try { apollo = JSON.parse(apolloRaw); } catch { apollo = null; }
        }
        media = ksMediaFromApollo(apollo, type);
    }

    if (!media) return output(404, "未找到快手媒体信息（可能需要登录 Cookie）");
    return output(200, "解析成功", media);
}
