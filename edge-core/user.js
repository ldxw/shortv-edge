/**
 * 抖音用户主页解析入口（需登录 Cookie）。暴露 handleUser(request, env)。
 * 由 build.py 内联进独立 IIFE；与 PARSE_BUNDLE 同作用域（helper、签名库、平台模块可见）。
 */

export async function handleUser(request, env) {
    const denied = checkAccess(request, env, CORS_HEADERS);
    if (denied) return denied;

    if (request.method === "OPTIONS") {
        return new Response(null, {status: 204, headers: CORS_HEADERS});
    }
    if (request.method !== "GET" && request.method !== "POST") {
        return jsonResponse(405, "仅支持 GET / POST 请求");
    }

    const urlObj = new URL(request.url);
    let url = "";
    let id = "";
    let count = 18;

    if (request.method === "POST") {
        try {
            const ct = request.headers.get("content-type") || "";
            if (ct.includes("application/json")) {
                const body = await request.json();
                url = String(body.url || "");
                id = String(body.id || "");
                if (body.count) count = Number(body.count) || 18;
            } else if (ct.includes("x-www-form-urlencoded") || ct.includes("multipart/form-data")) {
                const form = await request.formData();
                url = String(form.get("url") || "");
                id = String(form.get("id") || "");
                if (form.get("count")) count = Number(form.get("count")) || 18;
            } else {
                const text = (await request.text()).trim();
                url = extractFirstUrl(text) || text;
            }
        } catch (error) {
            return jsonResponse(400, `请求体解析失败：${safeErrorMessage(error)}`);
        }
    } else {
        url = urlObj.searchParams.get("url") || "";
        id = urlObj.searchParams.get("id") || "";
        if (urlObj.searchParams.get("count")) count = Number(urlObj.searchParams.get("count")) || 18;
    }

    // 没走 POST body 时，从纯文本里提取链接
    if (!url && !id) {
        return jsonResponse(400, "请提供 url（用户主页链接）或 id（sec_uid）参数");
    }

    // 登录 Cookie：优先请求头 X-Douyin-Cookie（便于单请求注入），否则用环境变量。
    const runtimeEnv = env || {};
    const loginCookie =
        request.headers.get("x-douyin-cookie") ||
        runtimeEnv.DOUYIN_LOGIN_COOKIE ||
        "";

    try {
        const result = await parseDouyinHome({url, id, count, loginCookie});
        return jsonResponse(result.code, result.msg, result.data);
    } catch (error) {
        return jsonResponse(500, `主页解析失败：${safeErrorMessage(error)}`);
    }
}
