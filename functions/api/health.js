/**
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
