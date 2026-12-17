/**
 * 网易云音乐解析模块（平台无关）。移植自 api/wyy.py。
 * eapi 签名需要 AES-128-ECB + PKCS7 + MD5；WebCrypto 不支持 ECB，故内置纯 JS AES。
 * 参数从分享链接 query 读取：level（默认 exhigh）、type（默认 json）。
 * 由 build.py 内联进 handleParse 的 IIFE（SIGN 已内联，md5Hex 可见）。
 */

const WYY_AES_KEY = "o55qmoti1fcseap8";

/** 有限域乘 2（AES MixColumns 用，模 0x11b）。 */
function wyyXtime(x) {
    return ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 0xff;
}

const WYY_SBOX = (() => {
    const hex =
        "637c777bf26b6fc53001672bfed7ab76" +
        "ca82c97dfa5947f0add4a2af9ca472c0" +
        "b7fd9326363ff7cc34a5e5f171d83115" +
        "04c723c31896059a071280e2eb27b275" +
        "09832c1a1b6e5aa0523bd6b329e32f84" +
        "53d100ed20fcb15b6acbbe394a4c58cf" +
        "d0efaafb434d338545f9027f503c9fa8" +
        "51a3408f929d38f5bcb6da2110fff3d2" +
        "cd0c13ec5f974417c4a77e3d645d1973" +
        "60814fdc222a908846eeb814de5e0bdb" +
        "e0323a0a4906245cc2d3ac629195e479" +
        "e7c8376d8dd54ea96c56f4ea657aae08" +
        "ba78252e1ca6b4c6e8dd741f4bbd8b8a" +
        "703eb5664803f60e613557b986c11d9e" +
        "e1f8981169d98e949b1e87e9ce5528df" +
        "8ca1890dbfe6426841992d0fb054bb16";
    const out = new Uint8Array(256);
    for (let i = 0; i < 256; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return out;
})();

const WYY_RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

/** AES-128 密钥扩展：返回 44 个 word，每个 word 4 字节。 */
function wyyExpandKey(key) {
    const w = [];
    for (let i = 0; i < 4; i += 1) w.push([key[i * 4], key[i * 4 + 1], key[i * 4 + 2], key[i * 4 + 3]]);
    for (let i = 4; i < 44; i += 1) {
        let t = w[i - 1].slice();
        if (i % 4 === 0) {
            t = [t[1], t[2], t[3], t[0]].map((b) => WYY_SBOX[b]);
            t[0] ^= WYY_RCON[i / 4 - 1];
        }
        w.push(w[i - 4].map((b, j) => b ^ t[j]));
    }
    return w;
}

/** 单个 16 字节分组的 AES-128 加密，返回 16 字节。 */
function wyyEncryptBlock(block, w) {
    const s = Array.from(block);
    const addKey = (rnd) => {
        for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) s[4 * c + r] ^= w[4 * rnd + c][r];
    };
    addKey(0);
    for (let rnd = 1; rnd <= 10; rnd += 1) {
        for (let i = 0; i < 16; i += 1) s[i] = WYY_SBOX[s[i]];
        // ShiftRows：第 r 行左移 r
        for (let r = 1; r < 4; r += 1) {
            const row = [0, 1, 2, 3].map((c) => s[4 * c + r]);
            for (let c = 0; c < 4; c += 1) s[4 * c + r] = row[(c + r) % 4];
        }
        if (rnd < 10) {
            for (let c = 0; c < 4; c += 1) {
                const a = [0, 1, 2, 3].map((r) => s[4 * c + r]);
                const x0 = wyyXtime(a[0]);
                const x1 = wyyXtime(a[1]);
                const x2 = wyyXtime(a[2]);
                const x3 = wyyXtime(a[3]);
                s[4 * c + 0] = x0 ^ (x1 ^ a[1]) ^ a[2] ^ a[3];
                s[4 * c + 1] = a[0] ^ x1 ^ (x2 ^ a[2]) ^ a[3];
                s[4 * c + 2] = a[0] ^ a[1] ^ x2 ^ (x3 ^ a[3]);
                s[4 * c + 3] = (x0 ^ a[0]) ^ a[1] ^ a[2] ^ x3;
            }
        }
        addKey(rnd);
    }
    return s;
}

/** AES-128-ECB + PKCS7 加密，返回 HexDigest 字符串。 */
function wyyAesEncryptHex(text) {
    const key = new TextEncoder().encode(WYY_AES_KEY);
    const w = wyyExpandKey(key);
    const bytes = new TextEncoder().encode(text);
    const pad = 16 - (bytes.length % 16);
    const padded = new Uint8Array(bytes.length + pad);
    padded.set(bytes);
    padded.fill(pad, bytes.length);
    const out = [];
    for (let off = 0; off < padded.length; off += 16) {
        const block = wyyEncryptBlock(padded.slice(off, off + 16), w);
        for (const b of block) out.push(b.toString(16).padStart(2, "0"));
    }
    return out.join("");
}

/** 从分享链接/短链提取歌曲 id。 */
async function wyySongId(raw) {
    let value = raw;
    try {
        const u = new URL(value);
        if (/(^|\.)163cn\.tv$/i.test(u.hostname)) {
            const landed = await platformResolveRedirect(value, 3);
            value = landed;
        }
    } catch { /* ignore */ }
    if (value.includes("music.163.com")) {
        const i = value.indexOf("id=");
        if (i !== -1) return value.slice(i + 3).split("&")[0];
    }
    const m = String(value).match(/[?&]id=(\d+)/);
    if (m) return m[1];
    const digits = String(value).match(/\d+/g) || [];
    return digits.length ? digits[digits.length - 1] : "";
}

const WYY_LEVELS = {
    standard: "标准音质",
    exhigh: "极高音质",
    lossless: "无损音质",
    hires: "Hires音质",
    sky: "沉浸环绕声",
    jyeffect: "高清环绕声",
    jymaster: "超清母带",
};

function wyySizeLabel(value) {
    const units = ["B", "KB", "MB", "GB", "TB", "PB"];
    let n = Number(value) || 0;
    for (const u of units) {
        if (n / 1024 < 1) return n.toFixed(2) + u;
        n /= 1024;
    }
    return String(n);
}

/** POST 到 eapi/api，body 为 application/x-www-form-urlencoded。 */
async function wyyPost(url, form, withCookies) {
    const headers = {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36 Chrome/91.0.4472.164 NeteaseMusicDesktop/2.10.2.200154",
        "content-type": "application/x-www-form-urlencoded",
        "referer": "https://music.163.com/",
    };
    if (withCookies) headers.cookie = "os=pc; appver=; osver=; deviceId=pyncm!; MUSIC_U=;";
    const body = Object.entries(form).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
    const res = await platformFetch(url, {method: "POST", headers, body});
    const text = await res.text();
    return JSON.parse(text);
}

/** url/v1 的 eapi 签名：构造 params 并 AES-ECB 加密。 */
function wyyBuildParams(id, level) {
    const url = "https://interface3.music.163.com/eapi/song/enhance/player/url/v1";
    const config = {
        os: "pc",
        appver: "",
        osver: "",
        deviceId: "pyncm!",
        requestId: String(Math.floor(Math.random() * 10000000) + 20000000),
    };
    const payload = {
        ids: [id],
        level,
        encodeType: "flac",
        header: JSON.stringify(config),
    };
    if (level === "sky") payload.immerseType = "c51";
    const payloadJson = JSON.stringify(payload);
    const url2 = "/api/song/enhance/player/url/v1";
    const digest = md5Hex(`nobody${url2}use${payloadJson}md5forencrypt`);
    const plain = `${url2}-36cd479b6b5-${payloadJson}-36cd479b6b5-${digest}`;
    return {url, params: wyyAesEncryptHex(plain)};
}

async function parseWangyiyun(rawUrl) {
    let level = "exhigh";
    let type = "json";
    try {
        const u = new URL(rawUrl);
        level = u.searchParams.get("level") || level;
        type = u.searchParams.get("type") || type;
    } catch { /* ignore */ }

    const id = await wyySongId(rawUrl);
    if (!id) return output(404, "无法提取歌曲 ID");

    let urlInfo;
    try {
        const {url, params} = wyyBuildParams(id, level);
        urlInfo = await wyyPost(url, {params}, true);
    } catch (error) {
        return output(500, `网易云播放接口请求失败：${safeErrorMessage(error)}`);
    }
    const song = urlInfo && Array.isArray(urlInfo.data) ? urlInfo.data[0] : null;
    if (!song || !song.url) return output(404, "未获取到播放地址，可能需要登录或该音质不可用的 Cookie");

    let nameInfo;
    let lyricInfo;
    try {
        nameInfo = await wyyPost("https://interface3.music.163.com/api/v3/song/detail", {c: JSON.stringify([{id: song.id, v: 0}])}, false);
        lyricInfo = await wyyPost("https://interface3.music.163.com/api/song/lyric", {
            id: song.id, cp: "false", tv: "0", lv: "0", rv: "0", kv: "0", yv: "0", ytv: "0", yrv: "0",
        }, true);
    } catch (error) {
        return output(500, `网易云详情接口请求失败：${safeErrorMessage(error)}`);
    }
    const detail = nameInfo && Array.isArray(nameInfo.songs) ? nameInfo.songs[0] : null;

    const media = emptyMedia("video");
    if (detail) {
        media.title = stringValue(detail.name);
        media.desc = media.title;
        const artists = Array.isArray(detail.ar) ? detail.ar.map((a) => a.name).filter(Boolean) : [];
        media.author = {name: artists.join("/"), id: stringValue(detail.id), avatar: ""};
        media.cover = toHttps(stringValue(detail.al && detail.al.picUrl)) || "";
    }
    media.url = String(song.url).replace(/^http:\/\//, "https://");
    media.quality = WYY_LEVELS[song.level] || WYY_LEVELS[level] || "未知音质";
    media.size = Number(song.size) || 0;
    media.music = {
        title: media.title,
        author: media.author.name,
        url: media.url,
        cover: media.cover,
        lyric: lyricInfo && lyricInfo.lrc ? stringValue(lyricInfo.lrc.lyric) : "",
        tlyric: lyricInfo && lyricInfo.tlyric ? stringValue(lyricInfo.tlyric.lyric) : "",
    };
    media.extra = {
        song_id: stringValue(song.id),
        level: stringValue(song.level),
        al_name: stringValue(detail && detail.al && detail.al.name),
        response_type: type,
        size_label: wyySizeLabel(song.size),
    };
    return output(200, "解析成功", finalizeMedia(media));
}
