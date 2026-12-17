#!/usr/bin/env python3
"""
从 edge-core/ 核心模块生成各平台入口：
  - workers/unified.js        Workers 单文件（说明页 + 解析 + 代理 + 用户主页 + 探活路由）
  - functions/api/parse.js    Pages 解析路由（核心内联）
  - functions/api/proxy.js    Pages 代理路由（核心内联）
  - functions/api/user.js     Pages 用户主页路由（核心内联）
  - functions/api/comment.js  Pages 评论/回复路由（核心内联）
  - functions/api/health.js   Pages 探活路由（静态）

改动 edge-core/ 后运行：python3 scripts/build.py
"""
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
CORE = ROOT / "edge-core"
INDEX_HTML = ROOT.joinpath("index2.html").read_text(encoding="utf-8")
PARSER = CORE.joinpath("parser.js").read_text(encoding="utf-8")
PROXY = CORE.joinpath("proxy.js").read_text(encoding="utf-8")
ACCESS = CORE.joinpath("access.js").read_text(encoding="utf-8")
SEEDS = CORE.joinpath("seeds.js").read_text(encoding="utf-8")
SIGN = CORE.joinpath("douyin-sign.js").read_text(encoding="utf-8")
USER = CORE.joinpath("user.js").read_text(encoding="utf-8")
COMMENT = CORE.joinpath("comment.js").read_text(encoding="utf-8")
EMOJI = CORE.joinpath("douyin-emoji.js").read_text(encoding="utf-8")
PLATFORMS_DIR = CORE / "platforms"
PLATFORMS = "\n".join(
    path.read_text(encoding="utf-8")
    for path in sorted(PLATFORMS_DIR.glob("*.js"))
) if PLATFORMS_DIR.is_dir() else ""


def wrap_iife(code, export_name):
    """把具名导出函数包进 IIFE，隔离顶层常量，返回该函数的引用。"""
    sig = f"export async function {export_name}(request, env) {{"
    assert sig in code, f"{export_name} 签名未找到"
    body = code.replace(sig, f"async function {export_name}(request, env) {{", 1)
    return f"const {export_name} = (() => {{\n{body}\nreturn {export_name};\n}})();\n"


# access.js 提供 checkAccess，被两个 handler 调用。把它内联进各自 IIFE 作用域。
# 解析入口额外内联 seeds.js（游客 Cookie）与 douyin-sign.js（a_bogus/secsdk 签名），
# 供 fetchAwemeDetail 走 www.douyin.com 签名详情接口；代理入口不需要签名，保持精简。
PARSE_BUNDLE = SEEDS + "\n" + SIGN + "\n" + ACCESS + "\n" + PLATFORMS + "\n" + PARSER
PROXY_BUNDLE = ACCESS + "\n" + PROXY
# 用户主页入口复用整份解析束（helper、签名库、平台模块可见），再拼独立的 handleUser。
# 解析束里 parser.js 的 handleParse 是具名导出，复用时必须去掉 export 前缀，
# 否则同一 IIFE 里会出现两个 export（wrap_iife 只处理 handleUser）。
PARSER_INLINE = PARSER.replace(
    "export async function handleParse(request, env) {",
    "async function handleParse(request, env) {",
    1,
)
assert "export async function handleParse" not in PARSER_INLINE
USER_BUNDLE = SEEDS + "\n" + SIGN + "\n" + ACCESS + "\n" + PLATFORMS + "\n" + PARSER_INLINE + "\n" + USER
# 评论入口同样复用整份解析束（signedGet/DY_WWW/jsonResponse/extractFirstUrl 等符号可见），
# 额外内联 douyin-emoji.js，把评论文本里的 [微笑] 等占位符映射为表情图 URL。
COMMENT_BUNDLE = SEEDS + "\n" + SIGN + "\n" + ACCESS + "\n" + PLATFORMS + "\n" + PARSER_INLINE + "\n" + EMOJI + "\n" + COMMENT
WRAPPED = (
    wrap_iife(PARSE_BUNDLE, "handleParse") + "\n"
    + wrap_iife(PROXY_BUNDLE, "handleProxy") + "\n"
    + wrap_iife(USER_BUNDLE, "handleUser") + "\n"
    + wrap_iife(COMMENT_BUNDLE, "handleComment")
)

ROUTER = r"""

/* ============================================================
 * 统一路由：/index2.html 说明页；/api/parse 解析；/api/proxy 媒体代理；/api/user 用户主页；/api/comment 评论/回复；/api/health 探活；其余 404。
 * 说明页 HTML 由 build.py 从 index2.html 内联到 EDGE_INDEX_HTML，零外部依赖。
 * 同一入口同时兼容：
 *   - Cloudflare Workers   : export default { fetch }
 *   - EdgeOne Workers      : export default { fetch }
 *   - Cloudflare Pages     : onRequest(context)
 *   - EdgeOne Pages        : onRequest(context)
 * ============================================================ */
const EDGE_INDEX_HTML = __INDEX_HTML__;
const EDGE_HTML_HEADERS = {
    "content-type": "text/html; charset=utf-8",
    "access-control-allow-origin": "*",
};
const EDGE_JSON_HEADERS = {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
};

async function edgeRoute(request, env) {
    let path = "/";
    try {
        path = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
    } catch {
        path = "/";
    }

    if (path === "/api/parse" || path === "/parse") {
        return handleParse(request, env);
    }
    if (path === "/api/proxy" || path === "/proxy") {
        return handleProxy(request, env);
    }
    if (path === "/api/user" || path === "/user") {
        return handleUser(request, env);
    }
    if (path === "/api/comment" || path === "/api/comments" || path === "/comment") {
        return handleComment(request, env);
    }
    if (path === "/api/health" || path === "/health") {
        return new Response(
            JSON.stringify({code: 200, msg: "ok", data: {status: "ok", service: "shortv-edge"}}),
            {status: 200, headers: EDGE_JSON_HEADERS}
        );
    }
    if (path === "/index2.html" || path === "/index2") {
        return new Response(EDGE_INDEX_HTML, {status: 200, headers: EDGE_HTML_HEADERS});
    }
    if (request.method === "OPTIONS") {
        return new Response(null, {status: 204, headers: {
            "access-control-allow-origin": "*",
            "access-control-allow-methods": "GET, POST, OPTIONS",
            "access-control-allow-headers": "Content-Type",
        }});
    }

    return new Response(
        JSON.stringify({code: 404, msg: "未找到该路由，可用 /api/parse、/api/proxy、/api/user、/api/comment 或 /api/health", data: []}),
        {status: 404, headers: EDGE_JSON_HEADERS}
    );
}

function requestFromContext(context) {
    if (!context) return null;
    return context.request || (typeof context.url === "string" ? context : null);
}

export default {
    async fetch(request, env, ctx) {
        return edgeRoute(request, env);
    },
};

export async function onRequest(context) {
    const request = requestFromContext(context);
    if (!request) {
        return new Response(JSON.stringify({code: 400, msg: "缺少 request", data: []}),
            {status: 400, headers: EDGE_JSON_HEADERS});
    }
    return edgeRoute(request, context && context.env);
}
"""

WORKER_HEADER = (
    "/**\n"
    " * 短视频解析 + 媒体代理 · 双平台通用单文件 Worker\n"
    " * 适用：Cloudflare Workers / EdgeOne Workers / Cloudflare Pages / EdgeOne Pages\n"
    " * 路由：/index2.html（说明页）  /api/parse（解析）  /api/proxy（防盗链代理）  /api/user（用户主页，需登录 Cookie）  /api/comment（评论/回复）  /api/health（探活）\n"
    " * 由 edge-core 自动生成，改动核心后运行 python3 scripts/build.py。\n"
    " */\n"
)


def make_function(name, handler, core_code, export_name):
    return (
        f"/**\n"
        f" * Pages Function: /api/{name}\n"
        f" * Cloudflare Pages 与 EdgeOne Pages 通用。核心逻辑已内联，零外部依赖，\n"
        f" * 避免不同 Pages 平台对 Functions 目录内相对导入的解析差异。\n"
        f" * 由 edge-core 自动生成，改动核心后运行 python3 scripts/build.py。\n"
        f" */\n"
        + wrap_iife(core_code, export_name)
        + f"""

function requestFromContext(context) {{
    if (!context) return null;
    return context.request || (typeof context.url === "string" ? context : null);
}}

const jsonHeaders = {{
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
}};

export async function onRequest(context) {{
    const request = requestFromContext(context);
    if (!request) {{
        return new Response(JSON.stringify({{code: 400, msg: "缺少 request", data: []}}),
            {{status: 400, headers: jsonHeaders}});
    }}
    return {handler}(request, context && context.env);
}}

export default onRequest;
"""
    )


HEALTH_FUNCTION = """/**
 * Pages Function: /api/health
 * 静态探活端点，不访问任何上游平台。Cloudflare Pages 与 EdgeOne Pages 通用。
 * 由 edge-core 自动生成，改动核心后运行 python3 scripts/build.py。
 */

const jsonHeaders = {
    "content-type": "application/json; charset=utf-8",
    "access-control-allow-origin": "*",
};

export async function onRequest() {
    return new Response(
        JSON.stringify({code: 200, msg: "ok", data: {status: "ok", service: "shortv-edge"}}),
        {status: 200, headers: jsonHeaders}
    );
}

export default onRequest;
"""


def main():
    html_literal = json.dumps(INDEX_HTML, ensure_ascii=False)
    router = ROUTER.replace("__INDEX_HTML__", html_literal)
    assert "__INDEX_HTML__" not in router, "首页占位符未替换"

    workers = ROOT / "workers"
    workers.mkdir(parents=True, exist_ok=True)
    (workers / "unified.js").write_text(WORKER_HEADER + WRAPPED + router, encoding="utf-8")

    fn_dir = ROOT / "functions" / "api"
    fn_dir.mkdir(parents=True, exist_ok=True)
    (fn_dir / "parse.js").write_text(make_function("parse", "handleParse", PARSE_BUNDLE, "handleParse"), encoding="utf-8")
    (fn_dir / "proxy.js").write_text(make_function("proxy", "handleProxy", PROXY_BUNDLE, "handleProxy"), encoding="utf-8")
    (fn_dir / "user.js").write_text(make_function("user", "handleUser", USER_BUNDLE, "handleUser"), encoding="utf-8")
    (fn_dir / "comment.js").write_text(make_function("comment", "handleComment", COMMENT_BUNDLE, "handleComment"), encoding="utf-8")
    (fn_dir / "health.js").write_text(HEALTH_FUNCTION, encoding="utf-8")

    print("生成 workers/unified.js")
    print("生成 functions/api/parse.js")
    print("生成 functions/api/proxy.js")
    print("生成 functions/api/user.js")
    print("生成 functions/api/comment.js")
    print("生成 functions/api/health.js")
    print("完成")


if __name__ == "__main__":
    main()
