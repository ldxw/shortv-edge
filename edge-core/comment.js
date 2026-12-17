/* 抖音评论列表 / 回复列表：游客态签名接口，公开数据，无需登录与 X-API-Key。
 * 复用解析束作用域里的 signedGet / DY_WWW / jsonResponse / checkAccess 等符号。
 * 由 build.py 内联生成 functions/api/comment.js 与 workers/unified.js 的 /api/comment 路由。
 */

const pickUrl = (obj) => obj?.url_list?.[0] || "";
const num = (v) => (typeof v === "number" ? v : Number(v) || 0);

/** 把抖音评论原始对象归一为统一结构（照搬 douyin-tool 的 normalizeComment）。 */
function normalizeComment(c) {
    const user = c.user || {};
    const sticker = c.sticker || {};
    const stickerUrl = pickUrl(sticker.static_url) || pickUrl(sticker.animate_url);
    const text = c.text || "";
    return {
        id: String(c.cid || ""),
        text,
        // text 里的 [微笑] 等占位符 → 表情图 URL，前端据此替换为 <img> 显示抖音表情。
        emojis: extractEmojiMap(text),
        create_time: num(c.create_time),
        likes: num(c.digg_count),
        reply_total: num(c.reply_comment_total),
        reply_to: String(c.reply_id || ""),
        reply_to_reply: String(c.reply_to_reply_id || ""),
        is_author: !!c.is_author,
        ip_label: c.ip_label || "",
        sticker: stickerUrl ? {
            url: stickerUrl,
            width: num(sticker.width),
            height: num(sticker.height),
        } : null,
        images: (c.image_list || []).map((img) => {
            const origin = img.origin_url || img.crop_url || {};
            return {
                url: pickUrl(origin),
                thumb: pickUrl(img.crop_url) || pickUrl(origin),
                width: num(origin.width),
                height: num(origin.height),
            };
        }).filter((img) => img.url),
        user: {
            uid: String(user.uid || ""),
            sec_uid: user.sec_uid || "",
            nickname: user.nickname || "",
            avatar: pickUrl(user.avatar_thumb),
        },
    };
}

/** 评论列表：/aweme/v1/web/comment/list/。 */
async function getCommentList(id, cursor = 0, count = 20) {
    const json = await signedGet("/aweme/v1/web/comment/list/", {
        fields: [
            ["aweme_id", String(id)],
            ["cursor", String(cursor)],
            ["count", String(count)],
            ["item_type", "0"],
            ["whale_cut_token", ""],
            ["cut_version", "1"],
            ["rcFT", ""],
        ],
        referer: `${DY_WWW}/video/${id}`,
    });
    return {
        comments: (json.comments || []).map(normalizeComment),
        cursor: num(json.cursor),
        has_more: !!json.has_more,
        total: num(json.total),
    };
}

/** 回复列表：/aweme/v1/web/comment/list/reply/，需带 comment_id。 */
async function getReplyList(id, commentId, cursor = 0, count = 10) {
    const json = await signedGet("/aweme/v1/web/comment/list/reply/", {
        fields: [
            ["item_id", String(id)],
            ["comment_id", String(commentId)],
            ["whale_cut_token", ""],
            ["cut_version", "1"],
            ["cursor", String(cursor)],
            ["count", String(count)],
            ["item_type", "0"],
        ],
        referer: `${DY_WWW}/video/${id}`,
    });
    return {
        comments: (json.comments || []).map(normalizeComment),
        cursor: num(json.cursor),
        has_more: !!json.has_more,
        total: num(json.total),
    };
}

/** 从纯 ID 或抖音分享链接里提取 aweme_id。 */
async function resolveAwemeId(input) {
    const text = String(input || "").trim();
    if (!text) return null;
    if (/^\d{8,}$/.test(text)) return text;
    const shareUrl = extractFirstUrl(text);
    if (!shareUrl) return null;
    try {
        const resolved = await followRedirectsToPlatform(shareUrl);
        if (!resolved) return null;
        const realUrl = extractVideoAddress(resolved);
        const id = getVideoId(realUrl);
        return id && /^\d{8,}$/.test(id) ? id : null;
    } catch {
        return null;
    }
}

function intParam(value, fallback, min, max) {
    if (value === null || value === undefined || value === "") return fallback;
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.trunc(n)));
}

export async function handleComment(request, env) {
    // 白名单接入校验（与 parse/proxy/user 一致），OPTIONS 放行。
    const denied = checkAccess(request, env || {}, CORS_HEADERS);
    if (denied) return denied;
    if (request.method === "OPTIONS") {
        return new Response(null, {status: 204, headers: CORS_HEADERS});
    }

    let params = {};
    if (request.method === "POST") {
        try {
            const ct = (request.headers.get("content-type") || "").toLowerCase();
            if (ct.includes("application/json")) {
                params = await request.json();
            } else {
                const form = await request.formData();
                for (const [k, v] of form.entries()) params[k] = v;
            }
        } catch (error) {
            return jsonResponse(400, `请求体解析失败：${safeErrorMessage(error)}`);
        }
    } else if (request.method === "GET") {
        const q = new URL(request.url).searchParams;
        params = {id: q.get("id"), aweme_id: q.get("aweme_id"), url: q.get("url"),
                  comment_id: q.get("comment_id"), cursor: q.get("cursor"), count: q.get("count")};
    } else {
        return jsonResponse(405, "仅支持 GET 或 POST");
    }

    const rawId = params.id || params.aweme_id || params.url;
    const commentId = String(params.comment_id || "").trim();
    if (!rawId) {
        return jsonResponse(400, "请提供 id（作品 aweme_id）或 url（分享链接）参数");
    }

    let id;
    try {
        id = await resolveAwemeId(rawId);
    } catch (error) {
        return jsonResponse(500, `解析作品 ID 失败：${safeErrorMessage(error)}`);
    }
    if (!id) {
        return jsonResponse(400, "作品 ID 不正确：需为数字 ID 或抖音分享链接");
    }

    const cursor = intParam(params.cursor, 0, 0, 1e9);
    const isReply = !!commentId;
    const count = intParam(params.count, isReply ? 10 : 20, 1, isReply ? 30 : 50);

    try {
        const data = isReply
            ? await getReplyList(id, commentId, cursor, count)
            : await getCommentList(id, cursor, count);
        return jsonResponse(200, "ok", data);
    } catch (error) {
        return jsonResponse(500, `评论获取失败：${safeErrorMessage(error)}`);
    }
}
