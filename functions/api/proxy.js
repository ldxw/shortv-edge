/**
 * Pages Function: /api/proxy
 * Cloudflare Pages 与 EdgeOne Pages 通用。核心逻辑已内联，零外部依赖，
 * 避免不同 Pages 平台对 Functions 目录内相对导入的解析差异。
 * 由 edge-core 自动生成，改动核心后运行 python3 scripts/build.py。
 */
const handleProxy = (() => {
/**
 * 接入域名白名单（平台无关核心，由 build.py 内联进所有入口）。
 *
 * 读取环境变量 ALLOWED_ORIGINS，多个域名用逗号、分号或换行分隔。支持的写法：
 *   example.com              精确匹配该域名（含其自身）
 *   *.example.com            泛域名，匹配任意子域，但不匹配 example.com 本身
 *   app.example.com          单域名/子域名，精确匹配该主机名
 * 带协议、端口或路径的条目会先归一化到主机名再比较，便于直接填写接入方给的 URL。
 *
 * 判定来源：优先 Origin 头，其次 Referer 头的主机名。两者任一命中即放行。
 * 未配置 ALLOWED_ORIGINS 或配置为空时放行全部（保持开放接入行为）。
 * CORS OPTIONS 预检不参与拦截，避免浏览器跨域请求在预检阶段被挡下。
 */

/** 统一读取的变量名，三个平台保持同名以便文档与 CI 一致。 */
const ALLOWED_ORIGINS_VAR = "ALLOWED_ORIGINS";

/** 从环境的多种取值形态中取出白名单原文（Workers env / Pages context.env）。 */
function readAllowList(env) {
    if (!env) return "";
    const value = env[ALLOWED_ORIGINS_VAR];
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.join(",");
    return "";
}

/** 把一条规则归一化成可比较的主机规则，返回 {wildcard, host} 或 null。 */
function parseRule(raw) {
    let s = String(raw).trim().toLowerCase();
    if (!s) return null;
    // 去掉协议与路径，保留首个主机名部分（含端口）
    s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
    s = s.replace(/[/?#].*$/, "");
    // 去端口
    s = s.replace(/:\d+$/, "");

    if (s.startsWith("*.")) {
        const host = s.slice(2).replace(/^\./, "");
        return host ? {wildcard: true, host} : null;
    }
    // 裸写 * 视为放行全部，方便临时开放
    if (s === "*") return {wildcard: true, host: ""};
    return {wildcard: false, host: s};
}

/** 解析白名单配置为规则数组；空配置返回 null 表示不限制。 */
function buildAllowRules(env) {
    const raw = readAllowList(env);
    if (!raw.trim()) return null;
    const rules = raw.split(/[\n,;]+/).map(parseRule).filter(Boolean);
    if (!rules.length) return null;
    return rules;
}

/** 从 Origin / Referer 提取调用方主机名，失败返回空字符串。 */
function callerHost(request) {
    const header = (name) => {
        try {
            return (request.headers && request.headers.get(name)) || "";
        } catch {
            return "";
        }
    };
    for (const name of ["origin", "referer"]) {
        const value = header(name).trim();
        if (!value) continue;
        try {
            const host = new URL(value).hostname.toLowerCase().replace(/\.$/, "");
            if (host) return host;
        } catch {
            // 非标准值（如 "null"）跳过，继续看下一个头
        }
    }
    return "";
}

/** 判断主机名是否命中规则集合。 */
function hostMatches(host, rules) {
    if (!host) return false;
    return rules.some((rule) => {
        if (rule.wildcard) {
            if (!rule.host) return true;
            // 泛域名只匹配子域，不匹配规则主机本身（*.example.com 不含 example.com）
            return host.endsWith("." + rule.host);
        }
        return host === rule.host;
    });
}

/**
 * 白名单校验结果：返回 null 表示放行，返回 Response 表示拒绝。
 * 用法：const denied = checkAccess(request, env); if (denied) return denied;
 */
function checkAccess(request, env, jsonHeaders) {
    if (request.method === "OPTIONS") return null;
    const rules = buildAllowRules(env);
    if (!rules) return null; // 空配置放行全部

    const host = callerHost(request);
    if (hostMatches(host, rules)) return null;

    const headers = {...(jsonHeaders || {"content-type": "application/json; charset=utf-8"}),
        "access-control-allow-origin": "*"};
    return new Response(
        JSON.stringify({code: 403, msg: "接入域名不在白名单内", data: []}),
        {status: 403, headers}
    );
}

/**
 * 媒体直链代理核心（平台无关）
 * 源自原项目 cf_sv_proxy/worker.js
 * 对外暴露 handleProxy(request) -> Promise<Response>
 * 解决解析出的视频/图片直链 403 防盗链，流式转发。
 */
/**
 * @Author: JH-Ahua
 * @CreateTime: 2025/12/27
 * @UpdateTime: 2026/10/19
 * @email: admin@bugpk.com
 * @blog: www.jiuhunwl.cn
 * @Api: api.bugpk.com
 * @tip: 短视频媒体直链代理（Cloudflare Workers 版），解决抖音、微博解析出来的视频/图片 403 防盗链
 * @doc: 详细用法见同目录 README.md
 */

const DESKTOP_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36";

/** 媒体拉取与 HEAD 探测的超时（毫秒，每跳独立计时） */
const REQUEST_TIMEOUT = 30000;
const PROBE_TIMEOUT = 15000;
/** 302 手动跟随的最大跳数 */
const MAX_REDIRECTS = 10;

/**
 * 可选目标域白名单（后缀匹配）。留空数组 = 不限制（保持开放代理行为）。
 * 建议公开部署时填写，防止 Worker 被当作任意资源代理滥用，例如：
 * ['douyinvod.com', 'douyinpic.com', 'snssdk.com', 'weibo.com', 'sinaimg.cn']
 */
const ALLOWED_HOST_SUFFIXES = [];

/** 平台预设：防盗链 Referer 与下载文件名前缀 */
const PLATFORM_PRESETS = {
    douyin: {referer: "https://douyin.com/", label: "douyin"},
    weibo: {referer: "https://weibo.com/", label: "weibo"},
    bilibili: {referer: "https://www.bilibili.com/", label: "bilibili"},
    kuaishou: {referer: "https://www.kuaishou.com/", label: "kuaishou"},
    xiaohongshu: {referer: "https://www.xiaohongshu.com/", label: "xiaohongshu"},
    doubao: {referer: "https://www.doubao.com/", label: "doubao"},
    jimeng: {referer: "https://jimeng.jianying.com/", label: "jimeng"},
    toutiao: {referer: "https://www.toutiao.com/", label: "toutiao"},
    zuiyou: {referer: "https://www.xiaochuankeji.cn/", label: "zuiyou"},
    pixia: {referer: "https://h5.pipix.com/", label: "pixia"},
    pigx: {referer: "https://h5.pipigx.com/", label: "pigx"},
    "doubao-duihua": {referer: "https://www.doubao.com/", label: "doubao"},
    wangyiyun: {referer: "https://music.163.com/", label: "wangyiyun"},
};

/** 媒体预设：Accept、默认 Content-Type、下载附加头、缓存策略 */
const MEDIA_PRESETS = {
    video: {
        accept: "video/mp4,video/x-m4v,video/*;q=0.9,*/*;q=0.8",
        fallbackType: "application/octet-stream",
        cache: null,
        downloadExtra: {
            "Content-Transfer-Encoding": "binary",
            Expires: "0",
            "Cache-Control": "must-revalidate",
            Pragma: "public",
        },
    },
    image: {
        accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
        fallbackType: "image/jpeg",
        cache: "public, max-age=86400",
        downloadExtra: {},
    },
};

const CORS_HEADERS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Range",
    // <video> 分段播放需要读到 Content-Range / Accept-Ranges / Content-Length
    "Access-Control-Expose-Headers": "Content-Range, Accept-Ranges, Content-Length",
};

const JSON_HEADERS = {"Content-Type": "application/json; charset=utf-8"};

/** 统一 JSON 输出 */
function jsonResponse(payload, status = 200) {
    return new Response(JSON.stringify(payload), {status, headers: JSON_HEADERS});
}

/**
 * 解码 proxyurl 参数：
 * 1) 明文 http(s) URL 直接使用；
 * 2) Base64 解码（先把空格还原为 +，兼容 URL 传输中被转成空格）。
 * 解码失败返回 null。
 */
function decodeProxyUrl(raw) {
    if (/^https?:\/\//i.test(raw)) {
        return raw;
    }
    const normalized = raw.replace(/\s/g, "+");
    try {
        const bytes = Uint8Array.from(atob(normalized), (c) => c.charCodeAt(0));
        return new TextDecoder().decode(bytes);
    } catch {
        return null;
    }
}

/** SHA-256 截断摘要（标准 WebCrypto，各运行时通用），用于生成下载文件名 */
async function hashFilename(str) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
    const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
    return hex.slice(0, 16);
}

/** 白名单校验：空配置放行；否则按后缀匹配目标域名 */
function isHostAllowed(targetUrl) {
    if (!ALLOWED_HOST_SUFFIXES.length) {
        return true;
    }
    try {
        const host = new URL(targetUrl).hostname.toLowerCase();
        return ALLOWED_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith("." + suffix));
    } catch {
        return false;
    }
}

/** 单次带超时的 fetch */
async function fetchWithTimeout(url, options, timeout) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
        return await fetch(url, {...options, signal: controller.signal});
    } finally {
        clearTimeout(timer);
    }
}

/**
 * 统一媒体代理核心：校验 URL → 手动跟随 302（每跳保持 Referer，最多 MAX_REDIRECTS）→ 流式转发
 * @returns {Promise<{status: number, data: ReadableStream|object, headers?: object}>}
 */
async function proxyMedia(targetUrl, platformKey, mediaKey, download, range) {
    const platform = PLATFORM_PRESETS[platformKey];
    const media = MEDIA_PRESETS[mediaKey];

    try {
        new URL(targetUrl);
    } catch {
        return {status: 400, data: {code: 400, msg: "无效的媒体URL"}};
    }
    if (!isHostAllowed(targetUrl)) {
        return {status: 403, data: {code: 403, msg: "目标域名不在白名单内"}};
    }

    const requestHeaders = {
        "User-Agent": DESKTOP_UA,
        "Accept": media.accept,
        "Accept-Language": "zh-CN,zh;q=0.9",
        "Connection": "keep-alive",
        "Referer": platform.referer,
    };
    // 透传客户端 Range 给上游，让 <video> 能分段拉取而不是整段落盘后再播
    if (range) requestHeaders["Range"] = range;

    try {
        let current = targetUrl;
        let response = await fetchWithTimeout(
            current,
            {method: "GET", headers: requestHeaders, redirect: "manual"},
            REQUEST_TIMEOUT
        );

        // 手动跟随 302：跨跳重写 Referer 与 UA（follow 模式跨域会丢失 Referer，防盗链场景必须手动跟）
        let redirects = 0;
        while (response.status >= 300 && response.status < 400 && redirects < MAX_REDIRECTS) {
            const location = response.headers.get("location");
            if (!location) {
                break;
            }
            await response.body?.cancel().catch(() => {});
            current = new URL(location, current).href;
            response = await fetchWithTimeout(
                current,
                {method: "GET", headers: requestHeaders, redirect: "manual"},
                REQUEST_TIMEOUT
            );
            redirects++;
        }

        // 带 Range 时上游返回 206 属正常分段响应；未带 Range 时只接受 200
        const okStatus = range ? (response.status === 200 || response.status === 206) : response.status === 200;
        if (!okStatus) {
            await response.body?.cancel().catch(() => {});
            let msg = `请求失败，HTTP状态码: ${response.status}`;
            if (response.status === 403) {
                msg += "（可能需要更新Cookie或Referer头信息）";
            }
            return {status: response.status, data: {code: response.status, msg}};
        }

        const contentType = response.headers.get("content-type") || media.fallbackType;
        const ext =
            mediaKey === "image"
                ? (contentType.split("/")[1] || "jpg").split(";")[0]
                : "mp4";

        // 回传分段相关头，浏览器才能正确拼接/定位视频分片
        const passthrough = ["Content-Range", "Accept-Ranges", "Content-Length", "Content-Encoding"];
        const responseHeaders = {
            "Content-Type": contentType,
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Range",
            "Access-Control-Expose-Headers": "Content-Range, Accept-Ranges, Content-Length",
            "X-Proxy": `${platform.label}-${mediaKey}-proxy`,
            ...(media.cache ? {"Cache-Control": media.cache} : {}),
        };
        for (const h of passthrough) {
            const v = response.headers.get(h);
            if (v) responseHeaders[h] = v;
        }
        // 未拿到 Accept-Ranges 时按支持分段告知浏览器，便于拖动进度条
        if (!responseHeaders["Accept-Ranges"]) responseHeaders["Accept-Ranges"] = "bytes";

        if (download !== "false") {
            const filename = `${platform.label}_${mediaKey}_${await hashFilename(targetUrl)}.${ext}`;
            responseHeaders["Content-Disposition"] = `attachment; filename="${filename}"`;
            Object.assign(responseHeaders, media.downloadExtra);
        }

        // 流式转发上游 body，不落盘、不受 Worker 内存限制；分段时保留 206
        return {status: response.status, data: response.body, headers: responseHeaders};
    } catch (err) {
        const reason = err?.name === "AbortError" ? "请求超时" : (err?.message || "未知错误");
        return {status: 500, data: {code: 500, msg: "请求失败", error: reason}};
    }
}

/**
 * HEAD 探测上游 Content-Type，自动区分视频/图片；探测失败默认按视频处理
 */
async function getMediaType(url, platformKey) {
    const headers = {
        "User-Agent": DESKTOP_UA,
        "Accept": "*/*",
        "Accept-Language": "zh-CN,zh;q=0.9",
        "Connection": "keep-alive",
        "Referer": PLATFORM_PRESETS[platformKey].referer,
    };

    try {
        const response = await fetchWithTimeout(url, {method: "HEAD", headers, redirect: "follow"}, PROBE_TIMEOUT);
        const contentType = (response.headers.get("content-type") || "").toLowerCase();
        if (contentType.startsWith("image/") || contentType.includes("image") || contentType.includes("picture")) {
            return "image";
        }
        return "video";
    } catch (err) {
        console.error("获取媒体类型失败:", err?.message);
        return "video";
    }
}

async function handleProxy(request, env) {
        const denied = checkAccess(request, env, CORS_HEADERS);
        if (denied) return denied;

        // CORS 预检
        if (request.method === "OPTIONS") {
            return new Response(null, {status: 204, headers: CORS_HEADERS});
        }
        if (request.method !== "GET") {
            return jsonResponse({code: 405, msg: "仅支持 GET 请求"}, 405);
        }

        const urlObj = new URL(request.url);
        const proxyurl = (urlObj.searchParams.get("proxyurl") || "").trim();
        if (!proxyurl) {
            return jsonResponse({code: 400, msg: "proxyurl参数不能为空"}, 400);
        }

        // type=平台名（默认 douyin），download=true|false（默认 true 触发下载）
        const requestedType = urlObj.searchParams.get("type");
        const platformKey = requestedType && PLATFORM_PRESETS[requestedType] ? requestedType : "douyin";
        const download = urlObj.searchParams.get("download") || "true";

        const decodedUrl = decodeProxyUrl(proxyurl);
        if (!decodedUrl) {
            return jsonResponse({code: 400, msg: "URL解码失败", original_url: proxyurl}, 400);
        }

        // <video> 分段请求带的 Range，透传给上游以支持边下边播
        const range = (request.headers && request.headers.get("range")) || "";

        // mediatype 未指定时自动探测上游媒体类型
        let mediaKey = urlObj.searchParams.get("mediatype");
        if (mediaKey !== "image" && mediaKey !== "video") {
            mediaKey = await getMediaType(decodedUrl, platformKey);
        }

        const result = await proxyMedia(decodedUrl, platformKey, mediaKey, download, range);

        // 代理过程失败：返回 JSON 错误
        if (result.data && typeof result.data === "object" && result.data.code) {
            return jsonResponse(result.data, result.status);
        }

        // 成功：流式转发媒体内容
        return new Response(result.data, {
            status: result.status,
            headers: {...CORS_HEADERS, ...result.headers},
        });
}

return handleProxy;
})();


function requestFromContext(context) {
    if (!context) return null;
    return context.request || (typeof context.url === "string" ? context : null);
}

const jsonHeaders = {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
};

export async function onRequest(context) {
    const request = requestFromContext(context);
    if (!request) {
        return new Response(JSON.stringify({code: 400, msg: "缺少 request", data: []}),
            {status: 400, headers: jsonHeaders});
    }
    return handleProxy(request, context && context.env);
}

export default onRequest;
