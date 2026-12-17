/**
 * 平台解析模块共享基础（平台无关）。
 * 由 build.py 内联进 handleParse 的 IIFE，函数声明提升后对同作用域所有平台可见。
 * 各平台模块直接调用本文件的 helper，不要再重复定义同名函数。
 */

/** 带超时的 fetch（EdgeOne 兼容，不用 AbortSignal.timeout）。 */
function platformFetch(url, options = {}, timeout = 20000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    return fetch(url, {...options, signal: controller.signal})
        .finally(() => clearTimeout(timer));
}

/** 跟随 Location 头拿到短链落地 URL（最多 max 跳，逐跳相对地址解析）。 */
async function platformResolveRedirect(url, max = 6) {
    let current = url;
    for (let i = 0; i < max; i += 1) {
        let response;
        try {
            response = await platformFetch(current, {
                method: "GET",
                redirect: "manual",
                headers: {"user-agent": DEFAULT_UA},
            }, 15000);
        } catch {
            break;
        }
        const location = response.headers.get("location");
        if (!location || (response.status < 300 || response.status >= 400)) {
            break;
        }
        try {
            current = new URL(location, current).toString();
        } catch {
            break;
        }
    }
    return current;
}

/** 从 HTML 里抓 window.__INITIAL_STATE__ / __APOLLO_STATE__ / window.__INITIAL_STATE__ 等 JSON 块。 */
function extractScriptJson(html, varName) {
    if (!html || !varName) return null;
    const re = new RegExp("window\\." + varName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*=\\s*");
    const marker = re.exec(html);
    if (!marker) return null;
    const start = marker.index + marker[0].length;
    // 从 '=' 后第一个 { 或 [ 开始，做括号配对截取，跳过字符串内的括号。
    let begin = -1;
    for (let i = start; i < html.length; i += 1) {
        if (html[i] === "{" || html[i] === "[") { begin = i; break; }
        if (!/\s/.test(html[i])) return null;
    }
    if (begin === -1) return null;
    const openChar = html[begin];
    const closeChar = openChar === "{" ? "}" : "]";
    let depth = 0;
    let inStr = false;
    let quote = "";
    let escaped = false;
    for (let i = begin; i < html.length; i += 1) {
        const ch = html[i];
        if (inStr) {
            if (escaped) { escaped = false; continue; }
            if (ch === "\\") { escaped = true; continue; }
            if (ch === quote) inStr = false;
            continue;
        }
        if (ch === '"' || ch === "'") { inStr = true; quote = ch; continue; }
        if (ch === openChar) depth += 1;
        else if (ch === closeChar) {
            depth -= 1;
            if (depth === 0) {
                const raw = html.slice(begin, i + 1);
                return sanitizeStateJson(raw);
            }
        }
    }
    return null;
}

/** 把 JS 对象字面量常见写法规整成可 JSON.parse 的串（undefined→null、尾逗号）。 */
function sanitizeStateJson(raw) {
    if (!raw) return null;
    let text = raw
        .replace(/\bundefined\b/g, "null")
        .replace(/,\s*([}\]])/g, "$1");
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

/** 生成统一 media 对象的空骨架（16 基础字段），平台模块在其上填值。 */
function emptyMedia(type = "video") {
    return {
        type,
        title: "",
        desc: "",
        author: {name: "", id: "", avatar: ""},
        cover: "",
        url: type === "video" ? null : null,
        quality: "",
        duration: null,
        size: 0,
        size_label: "",
        create_time: 0,
        publish_time: "",
        images: [],
        live_photo: [],
        music: {},
        extra: {},
    };
}

/** 收尾：把 size 归一成 size_label，create_time 归一成 publish_time。 */
function finalizeMedia(media) {
    if (!media) return media;
    if (media.size > 0) media.size_label = formatSizeLabel(media.size);
    if (media.create_time > 0) media.publish_time = formatPublishTime(media.create_time);
    if (typeof media.url === "string") media.url = toHttps(media.url);
    if (Array.isArray(media.images)) media.images = media.images.map((u) => toHttps(u)).filter(Boolean);
    return media;
}
