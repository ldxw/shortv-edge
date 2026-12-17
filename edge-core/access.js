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
