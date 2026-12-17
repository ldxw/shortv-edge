/**
 * 豆包对话页无水印图片/视频提取模块（平台无关）。移植自 api/doubao/duihua/duihua.php。
 * 抓分享页 script[data-fn-args] → payload.data.message_snapshot.message_list，
 * 递归收集 creations，取无水印原图与去水印视频直链。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

/** HTML 实体解码（&quot; &amp; &lt; &gt; &#39; &apos; &nbsp; 及数字实体）。 */
function doubaoDuihuaDecodeEntities(text) {
    if (typeof text !== "string") return "";
    return text
        .replace(/&quot;/gi, '"')
        .replace(/&apos;/gi, "'")
        .replace(/&#39;/gi, "'")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
            try { return String.fromCodePoint(parseInt(h, 16)); } catch { return _; }
        })
        .replace(/&#(\d+);/g, (_, d) => {
            try { return String.fromCodePoint(parseInt(d, 10)); } catch { return _; }
        });
}

/** 从 HTML 找 script[data-fn-args]，优先 data-fn-name="r" + modern-run-router-data-fn。 */
function doubaoDuihuaFindFnArgs(html) {
    const scripts = [];
    const re = /<script\b([^>]*)>/gi;
    let m;
    while ((m = re.exec(html)) !== null) scripts.push(m[1]);
    let fallback = "";
    for (const attrs of scripts) {
        const am = /\bdata-fn-args\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
        if (!am) continue;
        const value = am[1] !== undefined ? am[1] : am[2];
        if (!value) continue;
        const name = /\bdata-fn-name\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
        const src = /\bdata-script-src\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
        const n = name ? (name[1] !== undefined ? name[1] : name[2]) : "";
        const s = src ? (src[1] !== undefined ? src[1] : src[2]) : "";
        if (n === "r" && s === "modern-run-router-data-fn") return value;
        if (!fallback) fallback = value;
    }
    return fallback;
}

/** 递归收集 creations：creation_block.creations、creations 及任意子串里的 JSON。 */
function doubaoDuihuaCollectCreations(node, out, depth) {
    if (!isObject(node) || depth > 12) return;
    const c1 = node.creation_block && node.creation_block.creations;
    if (Array.isArray(c1)) for (const c of c1) if (isObject(c)) out.push(c);
    if (Array.isArray(node.creations)) for (const c of node.creations) if (isObject(c)) out.push(c);
    for (const value of Object.values(node)) {
        if (isObject(value)) doubaoDuihuaCollectCreations(value, out, depth + 1);
    }
}

/** 从 message 本体、content、content_block[].content/content_v2 里收集 creations。 */
function doubaoDuihuaCollectFromMessage(message, out) {
    if (!isObject(message)) return;
    doubaoDuihuaCollectCreations(message, out, 0);
    const tryJson = (s) => {
        if (typeof s !== "string" || !s) return;
        try { const v = JSON.parse(s); doubaoDuihuaCollectCreations(v, out, 0); } catch { /* ignore */ }
    };
    tryJson(message.content);
    if (Array.isArray(message.content_block)) {
        for (const block of message.content_block) {
            if (!isObject(block)) continue;
            doubaoDuihuaCollectCreations(block, out, 0);
            tryJson(block.content);
            tryJson(block.content_v2);
        }
    }
}

/** 清洗视频直链：去掉 lr/logo_type/download 查询参数。 */
function doubaoDuihuaSanitizeVideoUrl(raw) {
    if (typeof raw !== "string" || !raw) return "";
    try {
        const u = new URL(raw);
        u.searchParams.delete("lr");
        u.searchParams.delete("logo_type");
        u.searchParams.delete("download");
        return u.toString();
    } catch {
        return raw;
    }
}

/** 判断是否带水印 URL。 */
function doubaoDuihuaIsWatermarked(raw) {
    const lower = String(raw).toLowerCase();
    return lower.includes("video_gen_watermark") || lower.includes("watermark_dyn") || lower.includes("logo_type=video_gen_watermark");
}

/** 从一个 creation.video 提取全部无水印视频直链。 */
function doubaoDuihuaVideoUrls(video) {
    const urls = [];
    const add = (raw) => {
        const clean = doubaoDuihuaSanitizeVideoUrl(raw);
        if (clean && !doubaoDuihuaIsWatermarked(clean) && !urls.includes(clean)) urls.push(clean);
    };
    if (typeof video.download_url === "string" && video.download_url) add(video.download_url);
    if (typeof video.video_model === "string" && video.video_model) {
        let model;
        try { model = JSON.parse(video.video_model); } catch { /* ignore */ }
        const list = model && Array.isArray(model.video_list) ? model.video_list : [];
        for (const v of list) {
            for (const key of ["main_url", "backup_url_1"]) {
                const enc = v && v[key];
                if (typeof enc !== "string" || !enc) continue;
                try {
                    const bytes = Uint8Array.from(atob(enc), (c) => c.charCodeAt(0));
                    add(new TextDecoder().decode(bytes));
                } catch { /* ignore */ }
            }
        }
    }
    return urls;
}

async function parseDoubaoDuihua(rawUrl) {
    let html;
    try {
        const res = await platformFetch(rawUrl, {headers: {"user-agent": DEFAULT_UA}});
        html = await res.text();
    } catch (error) {
        return output(500, `豆包对话页抓取失败：${safeErrorMessage(error)}`);
    }
    if (!html) return output(500, "网页内容为空，抓取失败");

    const rawFnArgs = doubaoDuihuaFindFnArgs(html);
    if (!rawFnArgs) return output(404, "未找到 script[data-fn-args] 属性");
    let fnArgs;
    try { fnArgs = JSON.parse(doubaoDuihuaDecodeEntities(rawFnArgs)); }
    catch { return output(422, "data-fn-args 不是合法 JSON"); }
    const payload = isObject(fnArgs[2]) ? fnArgs[2] : {};
    const messageList = payload.data && payload.data.message_snapshot && payload.data.message_snapshot.message_list;
    if (!Array.isArray(messageList)) return output(404, "未找到 message_list 数据");

    const creations = [];
    for (const msg of messageList) doubaoDuihuaCollectFromMessage(msg, creations);

    const images = [];
    const videos = [];
    for (const c of creations) {
        if (isObject(c.image)) {
            const raw = c.image.image_ori_raw && c.image.image_ori_raw.url;
            if (typeof raw === "string" && raw && !images.includes(raw)) images.push(raw);
        }
        if (isObject(c.video)) {
            for (const u of doubaoDuihuaVideoUrls(c.video)) if (!videos.includes(u)) videos.push(u);
        }
    }

    if (!images.length && !videos.length) {
        return output(404, "当前分享数据仅包含水印资源，未发现可用无水印直链");
    }

    const media = emptyMedia(videos.length ? "video" : "image");
    media.url = toHttps(videos[0] || images[0]) || null;
    media.images = images;
    media.video_backup = videos.slice(1).map((u) => toHttps(u)).filter(Boolean);
    media.cover = images.length ? toHttps(images[0]) : "";
    media.extra = {image_count: images.length, video_count: videos.length};
    return output(200, "解析成功", finalizeMedia(media));
}
