/**
 * 短视频解析 + 媒体代理 · 双平台通用单文件 Worker
 * 适用：Cloudflare Workers / EdgeOne Workers / Cloudflare Pages / EdgeOne Pages
 * 路由：/index2.html（说明页）  /api/parse（解析）  /api/proxy（防盗链代理）  /api/user（用户主页，需登录 Cookie）  /api/comment（评论/回复）  /api/health（探活）
 * 由 edge-core 自动生成，改动核心后运行 python3 scripts/build.py。
 */
const handleParse = (() => {
/**
 * 抖音游客 Cookie 罐（平台无关，由 build.py 内联进解析入口）。
 *
 * 每个 seed 来自一次干净浏览器无登录访问（见 scripts/mint-seeds.mjs），
 * 是匿名会话凭证而非账号密码。ttwid / UIFID_TEMP 有效期约一年。
 *
 * 本文件由 scripts/mint-seeds.mjs 覆写，并由 .github/workflows/refresh-seeds.yml
 * 定时（每周）自动刷新、提交并重新部署三个平台。请勿手工改动字段结构。
 */
const SEEDS = [
  {
    "id": "seed0",
    "ttwid": "1%7C2OFaXZuX0-r0BNPaNAJkDv5rf7bMlUUNchncxwdIAW8%7C1797234625%7Cdbb6bcf15df8d58b2d6dac1f4a83af14de745190cdb29d078cc87020fd23020f",
    "uifid": "599531c2d0c6d0ef0aa9c3ee38b4d46f988bdec21e42bd2919803ff63c227dd14f238b2ea8b190145a4afc8534241c1e927b3ac679bb892f1f851ead698be8c187f7798dd4b756b973e973feccc02a4d",
    "svwebid": "verify_mxmz3a13_KMk90ZUG_JvSV_4drw_9tj4_fEymz62yIJlx",
    "webid": "7719063868744926746",
    "created": 1797234627
  },
  {
    "id": "seed1",
    "ttwid": "1%7CBrRCIfrA_00-p2fggILt9Srfnuycn0dSXiqGWb3nA28%7C1797234631%7C507774757d85163a09632b9868235d9fa542fd333ade0f621f2007a49dba15a2",
    "uifid": "599531c2d0c6d0ef0aa9c3ee38b4d46f988bdec21e42bd2919803ff63c227dd14f238b2ea8b190145a4afc8534241c1e5a0f19372804fdc2fcea3897dc8127054b8b627604948ac99c6a71a848f5d964",
    "svwebid": "verify_mxmz3fkh_GjeE7ZzQ_KAQO_4CFP_9GX8_1YxDPeoapANj",
    "webid": "7719063903364515378",
    "created": 1797234633
  },
  {
    "id": "seed2",
    "ttwid": "1%7CnnAgKeuolgo6IBzj3nehBD6R_FUxtfSk8cNFqe5AJ9s%7C1797234638%7C1ce9681b04ebb4f96eaebaf733a24eeaa720133b02f6e463d524b0709a7ed7ec",
    "uifid": "599531c2d0c6d0ef0aa9c3ee38b4d46f988bdec21e42bd2919803ff63c227dd14f238b2ea8b190145a4afc8534241c1e5a0f19372804fdc2fcea3897dc812705e33df3e84ada0e463df21494651627ac",
    "svwebid": "verify_mxmz3kcg_yP4GAZ4F_WDBU_4koz_ABeq_pR3d9faIgo7E",
    "webid": "7719063903758730767",
    "created": 1797234639
  }
];

/** 与游客 Cookie 配套的浏览器指纹，签名参数与 a_bogus 全部据此生成。 */
const DEVICE = {
  "ua": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36",
  "screen": [1920, 1080, 1920, 1040],
  "window": [1920, 1040, 1920, 953],
  "hardware_concurrency": 16,
  "device_memory": 16,
  "platform": "Win32",
  "browser": "Chrome",
  "browser_version": "150.0.0.0"
};

/**
 * 抖音 www 接口签名库（平台无关，由 build.py 内联进解析入口）。
 * 源自 douyin-tool-cloudflare 的 src/lib/{sm3,md5,abogus,secsdk,device}.js 与 douyin.js 的 signedGet 切片。
 * 全部为纯 JS + Web 标准 API（TextEncoder / Uint8Array / BigInt / crypto.getRandomValues），
 * Cloudflare Workers / Pages 与 EdgeOne Workers / Pages 均可运行，无 Node 专用 API、无外部依赖。
 *
 * 文件内容被 build.py 与 seeds.js / access.js / parser.js 拼进同一个 IIFE 作用域，
 * 因此这里的函数都是普通声明（无 import / export），且符号不与 parser.js 冲突。
 */

/* ------------------------------------------------------------------ */
/* SM3（GB/T 32905-2016）：a_bogus 摘要                                */
/* ------------------------------------------------------------------ */
const SM3_IV = new Uint32Array([
  0x7380166f, 0x4914b2b9, 0x172442d7, 0xda8a0600,
  0xa96f30bc, 0x163138aa, 0xe38dee4d, 0xb0fb0e4e,
]);

const rotl = (x, n) => {
  n &= 31;
  return ((x << n) | (x >>> (32 - n))) >>> 0;
};
const p0 = (x) => (x ^ rotl(x, 9) ^ rotl(x, 17)) >>> 0;
const p1 = (x) => (x ^ rotl(x, 15) ^ rotl(x, 23)) >>> 0;
const sm3ff = (x, y, z, j) => (j < 16 ? (x ^ y ^ z) : ((x & y) | (x & z) | (y & z))) >>> 0;
const sm3gg = (x, y, z, j) => (j < 16 ? (x ^ y ^ z) : ((x & y) | (~x & z))) >>> 0;
const sm3tj = (j) => (j < 16 ? 0x79cc4519 : 0x7a879d8a);

function sm3Compress(v, block, offset) {
  const w = new Uint32Array(68);
  for (let i = 0; i < 16; i++) {
    w[i] = (block[offset + i * 4] << 24) |
      (block[offset + i * 4 + 1] << 16) |
      (block[offset + i * 4 + 2] << 8) |
      block[offset + i * 4 + 3];
  }
  for (let j = 16; j < 68; j++) {
    w[j] = (p1((w[j - 16] ^ w[j - 9] ^ rotl(w[j - 3], 15)) >>> 0) ^
      rotl(w[j - 13], 7) ^ w[j - 6]) >>> 0;
  }
  const w1 = new Uint32Array(64);
  for (let j = 0; j < 64; j++) w1[j] = (w[j] ^ w[j + 4]) >>> 0;

  let a = v[0], b = v[1], c = v[2], d = v[3];
  let e = v[4], f = v[5], g = v[6], h = v[7];
  for (let j = 0; j < 64; j++) {
    const ss1 = rotl((rotl(a, 12) + e + rotl(sm3tj(j), j)) >>> 0, 7);
    const ss2 = (ss1 ^ rotl(a, 12)) >>> 0;
    const tt1 = (sm3ff(a, b, c, j) + d + ss2 + w1[j]) >>> 0;
    const tt2 = (sm3gg(e, f, g, j) + h + ss1 + w[j]) >>> 0;
    d = c;
    c = rotl(b, 9);
    b = a;
    a = tt1;
    h = g;
    g = rotl(f, 19);
    f = e;
    e = p0(tt2);
  }
  v[0] = (v[0] ^ a) >>> 0;
  v[1] = (v[1] ^ b) >>> 0;
  v[2] = (v[2] ^ c) >>> 0;
  v[3] = (v[3] ^ d) >>> 0;
  v[4] = (v[4] ^ e) >>> 0;
  v[5] = (v[5] ^ f) >>> 0;
  v[6] = (v[6] ^ g) >>> 0;
  v[7] = (v[7] ^ h) >>> 0;
}

function sm3(data) {
  const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  const len = bytes.length;
  const pad = (56 - ((len + 1) % 64) + 64) % 64;
  const total = len + 1 + pad + 8;
  const buf = new Uint8Array(total);
  buf.set(bytes, 0);
  buf[len] = 0x80;
  const bits = BigInt(len) * 8n;
  for (let i = 0; i < 8; i++) {
    buf[total - 8 + i] = Number((bits >> BigInt(8 * (7 - i))) & 0xffn);
  }
  const v = new Uint32Array(SM3_IV);
  for (let off = 0; off < total; off += 64) sm3Compress(v, buf, off);
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    const x = v[i];
    out[i * 4] = (x >>> 24) & 255;
    out[i * 4 + 1] = (x >>> 16) & 255;
    out[i * 4 + 2] = (x >>> 8) & 255;
    out[i * 4 + 3] = x & 255;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* MD5：x-secsdk-web-signature（Web Crypto 无 MD5，手写 RFC 1321）     */
/* ------------------------------------------------------------------ */
const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const MD5_K = new Uint32Array(64);
for (let i = 0; i < 64; i++) MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
const MD5_ROLES = [
  ['a', 'b', 'c', 'd'],
  ['d', 'a', 'b', 'c'],
  ['c', 'd', 'a', 'b'],
  ['b', 'c', 'd', 'a'],
];

function md5(data) {
  const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  const len = bytes.length;
  const pad = (56 - ((len + 1) % 64) + 64) % 64;
  const total = len + 1 + pad + 8;
  const buf = new Uint8Array(total);
  buf.set(bytes, 0);
  buf[len] = 0x80;
  const bits = BigInt(len) * 8n;
  for (let i = 0; i < 8; i++) {
    buf[total - 8 + i] = Number((bits >> BigInt(8 * i)) & 0xffn);
  }

  const state = {a: 0x67452301, b: 0xefcdab89, c: 0x98badcfe, d: 0x10325476};
  const M = new Uint32Array(16);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) {
      M[i] = (buf[off + i * 4] |
        (buf[off + i * 4 + 1] << 8) |
        (buf[off + i * 4 + 2] << 16) |
        (buf[off + i * 4 + 3] << 24)) >>> 0;
    }
    const init = {a: state.a, b: state.b, c: state.c, d: state.d};
    for (let i = 0; i < 64; i++) {
      const [t, x, y, z] = MD5_ROLES[i % 4];
      const X = state[x], Y = state[y], Z = state[z];
      let f, g;
      if (i < 16) { f = (X & Y) | (~X & Z); g = i; }
      else if (i < 32) { f = (Z & X) | (~Z & Y); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = X ^ Y ^ Z; g = (3 * i + 5) % 16; }
      else { f = Y ^ (X | ~Z); g = (7 * i) % 16; }
      state[t] = (X + rotl((state[t] + (f >>> 0) + MD5_K[i] + M[g]) >>> 0, MD5_S[i])) >>> 0;
    }
    state.a = (init.a + state.a) >>> 0;
    state.b = (init.b + state.b) >>> 0;
    state.c = (init.c + state.c) >>> 0;
    state.d = (init.d + state.d) >>> 0;
  }
  const out = new Uint8Array(16);
  [state.a, state.b, state.c, state.d].forEach((x, i) => {
    out[i * 4] = x & 255;
    out[i * 4 + 1] = (x >>> 8) & 255;
    out[i * 4 + 2] = (x >>> 16) & 255;
    out[i * 4 + 3] = (x >>> 24) & 255;
  });
  return out;
}
const md5Hex = (data) => [...md5(data)].map((b) => b.toString(16).padStart(2, "0")).join("");

/* ------------------------------------------------------------------ */
/* a_bogus 生成器                                                      */
/* ------------------------------------------------------------------ */
const AB_SALT = "dhzx";
const AB_EPOCH = 1721836800000;
const AB_RC4_KEY = 211;
const AB_BROWSER_OFFSET = {Chrome: 0, Firefox: 40, Safari: 81, Edge: 125, Huawei: 170};
const AB_ALPHABET_UA = "ckdp1h4ZKsUB80/Mfvw36XIgR25+WQAlEi7NLboqYTOPuzmFjJnryx9HVGDaStCe";
const AB_ALPHABET_OUT = "Dkdpgh2ZmsQB80/MfvV36XI1R45-WUAlEixNLwoqYTOPuzKFjJnry79HbGcaStCe";
const AB_CHECK_FIELDS = [
  24, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 38, 39, 40, 41, 42, 43,
  44, 45, 46, 47, 48, 49, 51, 52, 53, 55, 56, 57, 59, 60, 61, 62, 63, 64,
  65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 79, 80, 84, 85,
];
const AB_OUTPUT_FIELDS = [
  34, 44, 56, 61, 73, 29, 70, 45, 35, 49, 38, 66, 51, 68, 28, 48, 64, 47,
  30, 71, 26, 55, 31, 69, 59, 40, 62, 63, 27, 72, 41, 74, 57, 52, 42, 39,
  33, 67, 53, 43, 65, 46, 36, 24, 60, 32, 79, 80, 84, 85,
];
const AB_HOSTS = {
  "www.douyin.com": {sdk_version: 1, sdk_minor: 8, l40: 132, l41: 1, l42: 1, aid: 6383, page_id: 11881},
};
const AB_TE = new TextEncoder();

/** RFC3986, same as Python urllib.parse.quote(value, safe=''). */
function encodeStrict(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}
/** Python quote(value, safe="!*'()") — used by secsdk canonicalization. */
function encodeLoose(value) {
  return encodeURIComponent(String(value));
}

function abB64(data, alphabet) {
  let out = "";
  for (let i = 0; i < data.length; i += 3) {
    const chunk = [data[i], data[i + 1] ?? 0, data[i + 2] ?? 0];
    const n = Math.min(3, data.length - i);
    const v = (chunk[0] << 16) | (chunk[1] << 8) | chunk[2];
    const idx = [(v >>> 18) & 63, (v >>> 12) & 63, (v >>> 6) & 63, v & 63];
    if (n === 1) out += alphabet[idx[0]] + alphabet[idx[1]] + "==";
    else if (n === 2) out += alphabet[idx[0]] + alphabet[idx[1]] + alphabet[idx[2]] + "=";
    else out += alphabet[idx[0]] + alphabet[idx[1]] + alphabet[idx[2]] + alphabet[idx[3]];
  }
  return out;
}

function abRc4(key, data) {
  const box = new Uint8Array(256);
  for (let i = 0; i < 256; i++) box[i] = 255 - i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j * box[i] + j + key[i % key.length]) % 256;
    const t = box[i]; box[i] = box[j]; box[j] = t;
  }
  const out = [];
  let i = 0; j = 0;
  for (const b of data) {
    i = (i + 1) % 256;
    j = (j + box[i]) % 256;
    const t = box[i]; box[i] = box[j]; box[j] = t;
    out.push(b ^ box[(box[i] + box[j]) % 256]);
  }
  return out;
}

const abLe = (value, count) => {
  const out = [];
  for (let i = 0; i < count; i++) out.push(Math.floor(value / 2 ** (8 * i)) & 255);
  return out;
};
const abToInt32 = (value) => {
  value &= 0xffffffff;
  return value >= 0x80000000 ? value - 0x100000000 : value;
};
function abEscapeByte(digest, idx, reserved, fallback, force) {
  let value = idx < digest.length ? digest[idx] : fallback;
  while (value === reserved) {
    idx++;
    value = idx < digest.length ? digest[idx] : fallback;
  }
  return force ? reserved : value;
}
function abBlend(c0, c1, r0, r1) {
  return [(r0 & 170) | (c0 & 85), (r0 & 85) | (c0 & 170), (r1 & 170) | (c1 & 85), (r1 & 85) | (c1 & 170)];
}
function abExpand(arr, rng) {
  const out = [];
  let i = 0;
  const n = arr.length;
  while (i < n) {
    if (i + 2 < n) {
      const r = Math.floor(rng() * 1000) & 255;
      out.push(
        (r & 145) | (arr[i] & 110),
        (r & 66) | (arr[i + 1] & 189),
        (r & 44) | (arr[i + 2] & 211),
        (arr[i] & 145) | (arr[i + 1] & 66) | (arr[i + 2] & 44),
      );
    } else {
      out.push(arr[i]);
      if (i + 1 < n && arr[i + 1]) out.push(arr[i + 1]);
    }
    i += 3;
  }
  return out;
}
const abCounterBucket = (counter) => (counter > 10745 ? 3 : counter > 1283 ? 4 : counter > 139 ? 5 : 6);
function abRandomCheck(rng, flags) {
  if (flags & 64) {
    const r = Math.floor(rng() * 109);
    return r + 110 + (r % 2);
  }
  const r = Math.floor(rng() * 240);
  return r > 109 ? r + (r % 2) + 1 : r;
}
const abPermissionBits = (rng) => (Math.floor(rng() * 255) & 77) | 2 | 16 | 32 | 128;
const abBrowserOffset = (rng, browser) => Math.floor(rng() * 40) + (AB_BROWSER_OFFSET[browser] ?? 210);

class Abogus {
  constructor({ host, ua, geo, platform = "Win32", hostConfig, rng = Math.random }) {
    this.cfg = { ...(AB_HOSTS[host] || AB_HOSTS["www.douyin.com"]), ...(hostConfig || {}) };
    this.ua = ua;
    this.geo = [...geo, platform];
    this.rng = rng;
    this.counter = 2;
  }

  sign(query, body = "") {
    const cfg = this.cfg;
    this.counter += 1;
    const t = Date.now();

    const h1 = sm3(sm3(AB_TE.encode(query + AB_SALT)));
    const h2 = sm3(sm3(AB_TE.encode(body + AB_SALT)));
    const vMain = Number(cfg.sdk_version);
    const vMinor = Number(cfg.sdk_minor);
    const uaCipher = abRc4([vMain >> 8, vMain & 255, vMinor & 255], [...this.ua.trim()].map((c) => c.charCodeAt(0)));
    const hUa = sm3(AB_TE.encode(abB64(uaCipher, AB_ALPHABET_UA)));

    const flags = 1;
    const L = new Array(88).fill(0);
    L[12] = 3;
    L[23] = [3, 82];
    L[24] = 41;
    L[25] = [1, 0, 1, 0, 1];
    L[26] = Math.trunc((t - AB_EPOCH) / 1000 / 60 / 60 / 24 / 14);
    L[27] = abCounterBucket(this.counter);
    L[28] = 3;
    abLe(t, 6).forEach((b, i) => { L[29 + i] = b; });
    L[35] = vMain & 255;
    L[36] = (vMain >> 8) & 255;
    L[37] = [0, 0, 0, 0, flags];
    L[38] = flags & 255;
    L[39] = 0;
    L[40] = Number(cfg.l40);
    L[41] = Number(cfg.l41);
    L[42] = Number(cfg.l42);
    L[43] = 0;
    abLe(vMinor, 4).forEach((b, i) => { L[44 + i] = b; });
    L[48] = h1[9];
    L[49] = h1[18];
    L[51] = abEscapeByte(h1, 3, 11, 12, !!(flags & 2));
    L[52] = h2[10];
    L[53] = h2[19];
    L[55] = abEscapeByte(h2, 4, 8, 9, !!(flags & 4));
    L[56] = hUa[11];
    L[57] = hUa[21];
    L[59] = abEscapeByte(hUa, 5, 12, 13, !!(flags & 8));
    abLe(t - 1, 6).forEach((b, i) => { L[60 + i] = b; });
    L[66] = L[12];
    abLe(Number(cfg.page_id), 4).forEach((b, i) => { L[67 + i] = b; });
    abLe(Number(cfg.aid), 4).forEach((b, i) => { L[71 + i] = b; });

    const geoStr = this.geo.join("|");
    L[77] = [...geoStr].map((c) => c.charCodeAt(0));
    L[78] = L[77].length;
    L[79] = L[78] & 255;
    L[80] = (L[78] >> 8) & 255;
    const tail = [...`${(t + 3) & 255},`].map((c) => c.charCodeAt(0));
    L[82] = tail;
    L[83] = tail.length;
    L[84] = L[83] & 255;
    L[85] = (L[83] >> 8) & 255;

    const v6 = this.rng() * 65535;
    let a8 = abBlend(L[25][0], L[25][1], Math.floor(v6) & 255, (Math.floor(v6) >> 8) & 255);
    this.rng();
    a8 = a8.concat(abBlend(L[25][2], L[25][3], abRandomCheck(this.rng, flags), abPermissionBits(this.rng)));
    L[86] = a8;

    let chk = 0;
    for (const b of a8.concat(AB_CHECK_FIELDS.map((s) => L[s]))) chk ^= b;
    L[87] = abToInt32(chk);

    const payload = AB_OUTPUT_FIELDS.map((s) => L[s]).concat(L[77], L[82], [L[87]]);
    const head = abBlend(3, 82, Math.floor(this.rng() * 65535) & 255, abBrowserOffset(this.rng, "Chrome"));
    const plain = a8.concat(abExpand(payload, this.rng));
    const cipher = abRc4([AB_RC4_KEY], plain.map((x) => x & 0xffff));
    return abB64(head.concat(cipher.map((c) => c & 255)), AB_ALPHABET_OUT);
  }

  signPairs(pairs, bodyPairs) {
    const query = pairs.map(([k, v]) => `${k}=${encodeStrict(v)}`).join("&");
    const body = bodyPairs ? bodyPairs.map(([k, v]) => `${k}=${encodeStrict(v)}`).join("&") : "";
    return this.sign(query, body);
  }

  static geoFromDevice(device) {
    const s = device.screen;
    const w = device.window;
    return [s[0], w[3], s[0], w[1], s[0], s[3], s[0], s[1]];
  }
}

/* ------------------------------------------------------------------ */
/* secsdk：x-secsdk-web-signature                                     */
/* ------------------------------------------------------------------ */
const WEBSIGN_CONST = "A96D855A08C0A9707F8BEF0D9A527E4E";

function secDecode(value) {
  try { return decodeURIComponent(String(value).replace(/\+/g, " ")); } catch { return String(value); }
}
function secCanonicalQuery(raw) {
  const parts = [];
  for (const pair of String(raw).split("&")) {
    if (!pair) continue;
    const idx = pair.indexOf("=");
    const key = idx >= 0 ? pair.slice(0, idx) : pair;
    const value = idx >= 0 ? pair.slice(idx + 1) : "";
    parts.push(`${secDecode(key)}=${encodeLoose(secDecode(value))}`);
  }
  return parts.join("&");
}

function signUrl(url, { ts = Math.floor(Date.now() / 1000), uifid = "" } = {}) {
  const q = url.indexOf("?");
  const base = q === -1 ? url : url.slice(0, q);
  const raw = q === -1 ? "" : url.slice(q + 1);
  const kept = raw.split("&").filter((pair) => {
    if (!pair) return false;
    const name = pair.split("=", 1)[0];
    return name !== "timestamp" && name !== "x-secsdk-web-signature";
  }).join("&");

  let canon = secCanonicalQuery(kept);
  const names = canon.split("&").filter(Boolean).map((p) => p.split("=", 1)[0]);
  if (!names.includes("uifid") && uifid) {
    canon = canon ? `${canon}&uifid=${encodeLoose(uifid)}` : `uifid=${encodeLoose(uifid)}`;
  }
  const signedQuery = canon ? `${canon}&timestamp=${ts}` : `timestamp=${ts}`;

  let uifidValue = "";
  for (const pair of signedQuery.split("&")) {
    if (pair.startsWith("uifid=")) {
      uifidValue = secDecode(pair.slice(6));
      break;
    }
  }
  if (!uifidValue) uifidValue = uifid;

  const plain = `${uifidValue}_${ts}_${WEBSIGN_CONST}_${signedQuery}`;
  const signature = md5Hex(plain);
  return `${base}?${signedQuery}&x-secsdk-web-signature=${signature}`;
}

/* ------------------------------------------------------------------ */
/* device：web 公共查询参数                                            */
/* ------------------------------------------------------------------ */
function webParams(device = DEVICE) {
  const [sw, sh] = device.screen;
  const major = String(device.browser_version || "150.0.0.0").split(".")[0];
  return [
    ["device_platform", "webapp"],
    ["aid", "6383"],
    ["channel", "channel_pc_web"],
    ["update_version_code", "170400"],
    ["pc_client_type", "1"],
    ["pc_libra_divert", "Windows"],
    ["support_h265", "1"],
    ["support_dash", "1"],
    ["cpu_core_num", String(device.hardware_concurrency ?? 16)],
    ["version_code", "170400"],
    ["version_name", "17.4.0"],
    ["cookie_enabled", "true"],
    ["screen_width", String(sw)],
    ["screen_height", String(sh)],
    ["browser_language", "zh-CN"],
    ["browser_platform", "Win32"],
    ["browser_name", "Chrome"],
    ["browser_version", `${major}.0.0.0`],
    ["browser_online", "true"],
    ["engine_name", "Blink"],
    ["engine_version", `${major}.0.0.0`],
    ["os_name", "Windows"],
    ["os_version", "10"],
    ["device_memory", String(device.device_memory ?? 16)],
    ["platform", "PC"],
    ["downlink", "10"],
    ["effective_type", "4g"],
    ["round_trip_time", "0"],
  ];
}

/* ------------------------------------------------------------------ */
/* 游客 seed 状态机 + 签名请求                                         */
/* ------------------------------------------------------------------ */
const DY_WWW = "https://www.douyin.com";
const seedState = SEEDS.map((s) => ({ ...s, fails: 0, lastOk: 0 }));

function orderedSeeds() {
  return [...seedState].sort((a, b) => a.fails - b.fails || a.lastOk - b.lastOk);
}
function nextSeed() {
  return orderedSeeds()[0];
}
function markSeed(seed, ok) {
  if (!seed) return;
  if (ok) {
    seed.fails = 0;
    seed.lastOk = Date.now();
  } else {
    seed.fails = Math.min(seed.fails + 1, 20);
  }
}
function seedHealth() {
  return seedState.map((s) => ({ id: s.id, fails: s.fails, last_ok: s.lastOk }));
}
function randomToken(n = 128) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let out = "";
  const buf = new Uint8Array(n);
  crypto.getRandomValues(buf);
  for (let i = 0; i < n; i++) out += chars[buf[i] & 63];
  return out;
}
function douyinBaseHeaders(seed, referer) {
  return {
    accept: "application/json, text/plain, */*",
    "accept-language": "zh-CN,zh;q=0.9",
    "user-agent": DEVICE.ua,
    referer,
    uifid: seed.uifid,
    cookie: `ttwid=${seed.ttwid}; UIFID_TEMP=${seed.uifid}`,
    "sec-ch-ua": '"Chromium";v="150", "Google Chrome";v="150", "Not_A Brand";v="99"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-site",
  };
}

/** 签名并请求一个 www.douyin.com JSON 接口，失败自动换下一个 seed 重试。 */
async function signedGet(path, {
  fields = [],
  referer = `${DY_WWW}/`,
  sign = true,
  timeout = 20000,
  retries = 2,
} = {}) {
  let lastError;
  const attempts = Math.max(1, Math.min(retries + 1, seedState.length + 1));
  for (let attempt = 0; attempt < attempts; attempt++) {
    const seed = nextSeed();
    try {
      const web = webParams(DEVICE);
      const pairs = [...web.slice(0, 3), ...fields, ...web.slice(3)];
      pairs.push(
        ["webid", seed.webid],
        ["uifid", seed.uifid],
        ["verifyFp", seed.svwebid || "verify_"],
        ["fp", seed.svwebid || "verify_"],
        ["msToken", randomToken()],
      );
      const signer = new Abogus({
        host: "www.douyin.com",
        ua: DEVICE.ua,
        geo: Abogus.geoFromDevice(DEVICE),
        platform: "Win32",
      });
      const abogus = signer.signPairs(pairs, null);
      pairs.push(["a_bogus", abogus]);
      let url = `${DY_WWW}${path}?${pairs.map(([k, v]) => `${k}=${encodeLoose(v)}`).join("&")}`;
      if (sign) url = signUrl(url, { uifid: seed.uifid });

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      let res, text;
      try {
        res = await fetch(url, {
          headers: douyinBaseHeaders(seed, referer),
          signal: controller.signal,
          redirect: "follow",
        });
        text = await res.text();
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) {
        const err = new Error(`抖音接口 HTTP ${res.status}`);
        err.upstreamStatus = res.status;
        throw err;
      }
      if (!text) throw new Error("抖音返回空响应（游客凭证可能已失效）");
      let json;
      try { json = JSON.parse(text); } catch { throw new Error("抖音返回非 JSON 数据"); }
      if (json.status_code && json.status_code !== 0) {
        const err = new Error(`抖音接口错误：${json.status_msg || json.status_code}`);
        err.upstreamStatus = json.status_code;
        throw err;
      }
      markSeed(seed, true);
      return json;
    } catch (err) {
      markSeed(seed, false);
      lastError = err;
      if (attempt + 1 < attempts) await new Promise((r) => setTimeout(r, 120));
    }
  }
  throw lastError || new Error("抖音接口请求失败");
}

/** 从完整登录 Cookie 串里取某个字段值。 */
function cookieValue(cookieString, name) {
  const m = String(cookieString || "").match(new RegExp("(?:^|;\\s*)" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "=([^;]*)"));
  return m ? m[1].trim() : "";
}

/**
 * 登录态签名 GET：签名流程与游客 signedGet 相同，但凭证换成登录账号的 Cookie。
 * 用于 www.douyin.com 的用户主页 feed（/aweme/v1/web/aweme/post/）等需登录接口。
 * @param {string} path 相对路径，如 /aweme/v1/web/aweme/post/
 * @param {object} opts.loginCookie 完整登录 Cookie 串（含 sessionid/sid_tt 等）
 * @param {object} opts.fields 额外的 query 键值对数组
 * @returns {Promise<object>} 已解析 JSON
 */
async function signedGetWithLogin(path, {
  fields = [],
  loginCookie = "",
  referer = `${DY_WWW}/`,
  sign = true,
  timeout = 20000,
} = {}) {
  const sessionId = cookieValue(loginCookie, "sessionid");
  const sidTt = cookieValue(loginCookie, "sid_tt");
  const sidGuard = cookieValue(loginCookie, "sid_guard");
  const uidTt = cookieValue(loginCookie, "uid_tt");
  const sessionidTt = cookieValue(loginCookie, "sessionid_ss");
  const ttwid = cookieValue(loginCookie, "ttwid") || SEEDS[0]?.ttwid || "";
  const uifid = cookieValue(loginCookie, "UIFID_TEMP") || SEEDS[0]?.uifid || "";
  const webid = cookieValue(loginCookie, "webid") || SEEDS[0]?.webid || "";
  const svwebid = cookieValue(loginCookie, "s_v_web_id") || SEEDS[0]?.svwebid || "verify_";

  const web = webParams(DEVICE);
  const pairs = [...web.slice(0, 3), ...fields, ...web.slice(3)];
  pairs.push(
    ["webid", webid],
    ["uifid", uifid],
    ["verifyFp", svwebid || "verify_"],
    ["fp", svwebid || "verify_"],
    ["msToken", randomToken()],
  );
  const signer = new Abogus({
    host: "www.douyin.com",
    ua: DEVICE.ua,
    geo: Abogus.geoFromDevice(DEVICE),
    platform: "Win32",
  });
  const abogus = signer.signPairs(pairs, null);
  pairs.push(["a_bogus", abogus]);
  let url = `${DY_WWW}${path}?${pairs.map(([k, v]) => `${k}=${encodeLoose(v)}`).join("&")}`;
  if (sign) url = signUrl(url, {uifid});

  const headers = {
    accept: "application/json, text/plain, */*",
    "accept-language": "zh-CN,zh;q=0.9",
    "user-agent": DEVICE.ua,
    referer,
    cookie: loginCookie,
    "sec-ch-ua": '"Chromium";v="150", "Google Chrome";v="150", "Not_A Brand";v="99"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
  };
  if (sidTt) headers["x-secsdk-sessionid"] = sidTt;
  if (sessionId) headers.uifid = sessionId;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  let res, text;
  try {
    res = await fetch(url, {headers, signal: controller.signal, redirect: "follow"});
    text = await res.text();
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const err = new Error(`抖音接口 HTTP ${res.status}`);
    err.upstreamStatus = res.status;
    throw err;
  }
  if (!text) throw new Error("抖音返回空响应（登录态可能已失效）");
  let json;
  try { json = JSON.parse(text); } catch { throw new Error("抖音返回非 JSON 数据"); }
  if (json.status_code && json.status_code !== 0) {
    const err = new Error(`抖音接口错误：${json.status_msg || json.status_code}`);
    err.upstreamStatus = json.status_code;
    throw err;
  }
  // 保留若干登录字段供上层判断登录态是否仍然有效（未登录时 status_code 可能为 0 但无数据）。
  json.__login = {sessionid: sessionId, sid_tt: sidTt, sid_guard: sidGuard, uid_tt: uidTt, sessionid_ss: sessionidTt};
  return json;
}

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

/**
 * B 站视频解析模块（平台无关）。移植自 api/bilibili/BilibiliParser.php。
 * 免登录、无 WBI 签名：view 取元数据 + playurl 取 durl 直链。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const BILI_API = "https://api.bilibili.com";
const BILI_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_14_6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/94.0.0.0 Safari/537.36";
const BILI_REFERER = "https://www.bilibili.com/";

async function biliRequest(path) {
    const res = await platformFetch(BILI_API + path, {
        headers: {
            "user-agent": BILI_UA,
            referer: BILI_REFERER,
            accept: "application/json, text/plain, */*",
        },
    });
    const text = await res.text();
    try { return JSON.parse(text); } catch { return null; }
}

/** 从 bilibili / b23.tv 链接提取 BV 号。b23.tv 先跟随跳转。 */
async function biliExtractBvid(url) {
    let current = url;
    let parsed;
    try { parsed = new URL(current); } catch { return ""; }
    if (/(^|\.)b23\.tv$/i.test(parsed.hostname)) {
        current = await platformResolveRedirect(current);
        try { parsed = new URL(current); } catch { return ""; }
    }
    // 路径里的 BV 号（/video/BVxxx）
    const m = current.match(/\/video\/(BV[0-9A-Za-z]{10})/i);
    if (m) return m[1];
    // 整段就是 BV 号
    const bare = current.match(/^(BV[0-9A-Za-z]{10})$/i);
    return bare ? bare[1] : "";
}

async function parseBilibili(rawUrl) {
    const bvid = await biliExtractBvid(rawUrl);
    if (!bvid) return output(400, "无法从链接中提取 BV 号");

    const view = await biliRequest(`/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`);
    if (!view || view.code !== 0 || !view.data) {
        return output(404, "B站未返回视频信息（可能已删除或需要登录）");
    }
    const v = view.data;
    const pages = Array.isArray(v.pages) ? v.pages : [];

    // 逐 P 取播放直链（并发，数量有界）
    const pageResults = await Promise.all(pages.slice(0, 30).map(async (page, index) => {
        const cid = page.cid;
        const play = await biliRequest(
            `/x/player/playurl?otype=json&fnver=0&fnval=3&player=3&qn=112&bvid=${encodeURIComponent(bvid)}&cid=${encodeURIComponent(String(cid))}&platform=html5&high_quality=1`
        );
        let durl = play && play.data && Array.isArray(play.data.durl) ? play.data.durl[0] : null;
        let videoUrl = durl && durl.url ? String(durl.url) : "";
        // 换成原项目使用的加速镜像域；拿不到就保留原始 url。
        if (videoUrl) {
            videoUrl = videoUrl.replace(/^https?:\/\/[^/]+\//, "https://upos-sz-mirrorhw.bilivideo.com/");
        }
        return {
            title: stringValue(page.part),
            duration: Number(page.duration) || 0,
            url: toHttps(videoUrl) || "",
            index: index + 1,
            accept: play && play.data && Array.isArray(play.data.accept_description)
                ? play.data.accept_description : [],
        };
    }));

    const validPages = pageResults.filter((p) => p.url);
    if (!validPages.length) return output(404, "B站未返回可用播放地址（可能需要登录 Cookie）");

    const first = validPages[0];
    const media = emptyMedia("video");
    media.title = stringValue(v.title);
    media.desc = stringValue(v.desc);
    media.author = {
        name: stringValue(v.owner && v.owner.name),
        id: stringValue(v.owner && v.owner.mid),
        avatar: toHttps(stringValue(v.owner && v.owner.face)) || "",
    };
    media.cover = toHttps(stringValue(v.pic)) || "";
    media.url = first.url;
    media.duration = first.duration || null;
    media.create_time = Number(v.pubdate) || 0;
    if (Array.isArray(validPages[0].accept) && validPages[0].accept.length) {
        media.quality = stringValue(validPages[0].accept[0]);
    }
    media.video_backup = validPages.slice(1).map((p) => ({
        label: `P${p.index} ${p.title}`,
        quality: p.accept && p.accept[0] ? stringValue(p.accept[0]) : "",
        url: p.url,
    }));
    media.extra = {
        bvid,
        aid: String(v.aid || ""),
        pages: validPages.map((p) => ({index: p.index, title: p.title, duration: p.duration, url: p.url})),
        total_pages: validPages.length,
    };

    return output(200, "解析成功", finalizeMedia(media));
}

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

/**
 * 豆包视频解析模块（平台无关）。移植自 api/doubao/video/DoubaoParser.php。
 * 免登录：POST creativity/share/get_video_share_info，携带游客 ttwid。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const DOUBAO_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36";
const DOUBAO_TTWID = "1%7CFGYNcsGXqieXVBP4QNemEXTZLZoArf0NEPXt1WhSmm8%7C1772615343%7Cc6580d4acaa52df7479b610305cc558176ba8dfcdd55bf8d9ce6fe86d3948009";
const DOUBAO_API = "https://www.doubao.com/creativity/share/get_video_share_info?version_code=20800&language=zh-CN&device_platform=web&aid=497858&real_aid=497858&pkg_type=release_version&device_id=&pc_version=3.8.3&region=&sys_region=&samantha_web=1&use-olympus-account=1&web_tab_id=4d5d17a6-6729-4c1e-9f55-09f093100f0a";

async function parseDoubao(rawUrl) {
    let current = await platformResolveRedirect(rawUrl);
    let parsed;
    try { parsed = new URL(current); } catch { return output(400, "链接格式错误"); }
    const shareId = parsed.searchParams.get("share_id") || "";
    const videoId = parsed.searchParams.get("video_id") || "";
    if (!shareId || !videoId) return output(400, "无法从链接提取 share_id / video_id");

    const body = JSON.stringify({share_id: shareId, vid: videoId, creation_id: ""});
    const referer = `https://www.doubao.com/video-sharing?share_id=${shareId}&source_type=mobile&video_id=${videoId}&share_scene=video_viewer`;
    let text;
    try {
        const res = await platformFetch(DOUBAO_API, {
            method: "POST",
            headers: {
                "content-type": "application/json",
                accept: "application/json, text/plain, */*",
                "accept-language": "zh-CN,zh;q=0.9",
                origin: "https://www.doubao.com",
                referer,
                "user-agent": DOUBAO_UA,
                cookie: `i18next=zh-CN; ttwid=${DOUBAO_TTWID}`,
            },
            body,
        });
        text = await res.text();
    } catch (error) {
        return output(500, `豆包接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "豆包接口返回非 JSON 数据"); }
    if (!json || json.code !== 0) return output(500, "解析失败，豆包接口返回错误", []);

    // 原项目直接透传 data；这里归一到统一媒体结构。
    const data = json.data || json;
    const media = emptyMedia("video");
    const video = data.video || data.video_info || {};
    const author = data.author || {};
    media.title = stringValue(data.title || data.desc || data.description);
    media.desc = media.title;
    media.author = {
        name: stringValue(author.name || author.nickname),
        id: stringValue(author.id || author.uid),
        avatar: toHttps(stringValue(author.avatar || author.avatar_url)) || "",
    };
    media.cover = toHttps(stringValue(data.cover || data.cover_url || video.cover_url)) || "";
    media.url = toHttps(stringValue(
        video.video_url || video.play_url || video.download_url || data.video_url || data.url
    )) || null;
    const dur = Number(video.duration || video.duration_ms);
    if (Number.isFinite(dur) && dur > 0) media.duration = dur >= 1000 ? Math.round(dur / 100) / 1000 : dur;
    media.create_time = Number(data.create_time) || 0;
    if (!media.url) return output(404, "豆包接口未返回可用播放地址");
    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 抖音用户主页解析模块（平台无关，需登录 Cookie）。移植自 api/douyin-home/DouyinHomeParser.php。
 * 复用 douyin-sign.js 的 signedGetWithLogin 对 /aweme/v1/web/aweme/post/ 签名，
 * 分页抓取用户作品，逐条映射成统一 16 字段契约（data 为数组）。
 * 由 build.py 内联进 handleUser 的 IIFE（与 PARSE_BUNDLE 同作用域，helper 与签名库可见）。
 */

/** 从分享链接或 sec_uid 提取 sec_user_id。 */
async function douyinHomeSecUid(rawUrl) {
    let value = String(rawUrl || "").trim();
    // 纯 ID（不是 URL）：直接当 sec_uid
    if (!/^https?:\/\//i.test(value)) return value;
    let current = value;
    // v.douyin.com 短链先跟随
    if (/(^|\.)douyin\.com$/i.test(host(current)) && /\/user\//.test(current) === false) {
        current = await platformResolveRedirect(current, 4);
    }
    const m = current.match(/\/user\/([^?&#/]+)/);
    return m ? m[1] : "";
}

/** feed 返回的单条 aweme → 统一 media 对象。 */
function douyinHomeParseItem(aweme, index) {
    const media = emptyMedia(Array.isArray(aweme.images) && aweme.images.length ? "image" : "video");
    media.title = stringValue(aweme.desc);
    media.desc = media.title;
    const author = isObject(aweme.author) ? aweme.author : {};
    media.author = {
        name: stringValue(author.nickname),
        id: stringValue(author.uid),
        avatar: toHttps(stringValue(Array.isArray(author.avatar_thumb?.url_list) ? author.avatar_thumb.url_list[0] : "")) || "",
    };
    media.extra.index = index + 1;
    media.extra.aweme_id = stringValue(aweme.aweme_id);
    media.extra.author_sec_uid = stringValue(author.sec_uid);
    media.extra.share_url = `https://www.douyin.com/video/${stringValue(aweme.aweme_id)}`;
    if (Number(aweme.create_time) > 0) media.create_time = Number(aweme.create_time);

    const video = isObject(aweme.video) ? aweme.video : {};
    const coverList = video.cover && video.cover.url_list;
    media.cover = toHttps(stringValue(Array.isArray(coverList) ? coverList[0] : "")) || "";

    if (media.type === "image") {
        const images = [];
        for (const img of aweme.images) {
            const list = img && img.url_list;
            const u = stringValue(Array.isArray(list) ? list[0] : "");
            if (u) images.push(u);
        }
        media.images = images;
        media.url = images.length ? toHttps(images[0]) : null;
        media.cover = media.cover || (images.length ? toHttps(images[0]) : "");
    } else {
        let play = "";
        const playAddr = video.play_addr && video.play_addr.url_list;
        if (Array.isArray(playAddr) && playAddr[0]) play = stringValue(playAddr[0]);
        if (!play && Array.isArray(video.bit_rate)) {
            for (const br of video.bit_rate) {
                const l = br && br.play_addr && br.play_addr.url_list;
                if (Array.isArray(l) && l[0]) { play = stringValue(l[0]); break; }
            }
        }
        // 抖音 CDN 约定补 mime_type=video_mp4
        if (play && /^https?:/i.test(play) && !/[?&]mime_type=/.test(play)) {
            play += (play.includes("?") ? "&" : "?") + "mime_type=video_mp4";
        }
        media.url = play ? toHttps(play) : null;
        if (Number(video.duration) > 0) media.duration = Number(video.duration) / 1000;
    }

    const music = isObject(aweme.music) ? aweme.music : {};
    const musicList = music.play_url && music.play_url.url_list;
    media.music = {
        title: stringValue(music.title),
        author: stringValue(music.author),
        url: toHttps(stringValue(Array.isArray(musicList) ? musicList[0] : "")) || "",
        cover: "",
    };
    if (isObject(aweme.statistics)) {
        const s = aweme.statistics;
        media.extra.statistics = {
            digg_count: s.digg_count ?? 0,
            comment_count: s.comment_count ?? 0,
            share_count: s.share_count ?? 0,
            collect_count: s.collect_count ?? 0,
            play_count: s.play_count ?? 0,
        };
    }
    return finalizeMedia(media);
}

/**
 * 抓用户主页作品列表。
 * @returns {Promise<object>} output(code, msg, {list: [...], has_more, ...})
 */
async function parseDouyinHome({url = "", id = "", count = 18, loginCookie = ""}) {
    if (!loginCookie) {
        return output(401, "需要登录：请配置 DOUYIN_LOGIN_COOKIE（GitHub Secrets/Variables 填登录 CK 后自动部署），或单次请求用 X-Douyin-Cookie 头传入");
    }
    const secUid = await douyinHomeSecUid(url || id);
    if (!secUid) return output(400, "请提供有效的用户链接(url)或 sec_uid(id)");

    const want = Math.max(1, Math.min(Number(count) || 18, 200));
    const list = [];
    let maxCursor = 0;
    let hasMore = true;
    let page = 0;
    const maxPages = Math.min(Math.ceil(want / 18), 12);

    while (hasMore && list.length < want && page < maxPages) {
        page += 1;
        const fields = [
            ["sec_user_id", secUid],
            ["max_cursor", String(maxCursor)],
            ["count", String(Math.min(18, want - list.length))],
            ["publish_video_strategy_type", "2"],
        ];
        let json;
        try {
            json = await signedGetWithLogin("/aweme/v1/web/aweme/post/", {
                fields,
                loginCookie,
                referer: `${DY_WWW}/user/${secUid}`,
            });
        } catch (error) {
            if (!list.length) return output(500, `主页请求失败：${safeErrorMessage(error)}`);
            break;
        }
        const awemes = Array.isArray(json.aweme_list) ? json.aweme_list : [];
        for (const a of awemes) list.push(douyinHomeParseItem(a, list.length));
        hasMore = json.has_more === 1 || json.has_more === true;
        if (hasMore && Number(json.max_cursor) > 0) {
            maxCursor = Number(json.max_cursor);
            await new Promise((r) => setTimeout(r, 300));
        } else {
            break;
        }
    }

    if (!list.length) {
        return output(404, "未取到作品，登录态可能已失效或用户无公开作品");
    }
    const sliced = list.slice(0, want);
    return output(200, "解析成功", {
        sec_uid: secUid,
        total: sliced.length,
        has_more: hasMore,
        list: sliced,
    });
}

/**
 * 即梦 AI 视频解析模块（平台无关）。移植自 api/jimengai/JimengParser.php。
 * 免登录、无签名：POST jimeng.jianying.com/mweb/v1/get_item_info。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const JIMENG_API = "https://jimeng.jianying.com/mweb/v1/get_item_info";
const JIMENG_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36";

/** 从分享文本提取 item_id：URL 里的 item_id / /s/ 短链跳转 / 纯数字 ID。 */
async function jimengExtractItemId(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return "";
    if (/^\d{16,}$/.test(trimmed)) return trimmed;

    const urlMatch = trimmed.match(/\bhttps?:\/\/[^\s'"<>]+/i);
    if (!urlMatch) return "";
    let url = urlMatch[0];

    let id = jimengIdFromUrl(url);
    if (id) return id;

    // /s/ 分享短链：跟随跳转再取
    if (url.includes("/s/")) {
        const resolved = await platformResolveRedirect(url);
        id = jimengIdFromUrl(resolved);
        if (id) return id;
    }
    return "";
}

function jimengIdFromUrl(url) {
    try {
        const u = new URL(url);
        const itemId = u.searchParams.get("item_id");
        if (itemId) return itemId;
        const m = u.pathname.match(/\/(\d{16,})/);
        return m ? m[1] : "";
    } catch {
        return "";
    }
}

async function parseJimeng(rawUrl) {
    const itemId = await jimengExtractItemId(rawUrl);
    if (!itemId) return output(400, "链接格式错误，无法提取 item_id");

    let text;
    try {
        const res = await platformFetch(JIMENG_API, {
            method: "POST",
            headers: {"content-type": "application/json", "user-agent": JIMENG_UA},
            body: JSON.stringify({published_item_id: itemId}),
        });
        text = await res.text();
    } catch (error) {
        return output(500, `即梦接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "即梦接口返回非 JSON 数据"); }
    if (!json || (json.ret !== undefined && String(json.ret) !== "0")) {
        return output(500, "即梦接口返回错误", []);
    }
    const d = json.data || {};
    const common = d.common_attr || {};
    const author = d.author || {};
    const video = d.video || {};
    const statistic = d.statistic || {};

    const transcoded = video.transcoded_video || {};
    const originVideo = video.origin_video || {};
    const origin = transcoded.origin || {};

    let videoUrl = toHttps(stringValue(origin.video_url || originVideo.video_url)) || "";
    if (!videoUrl) return output(404, "即梦接口未返回可用播放地址");

    const media = emptyMedia("video");
    media.title = stringValue(common.description);
    media.desc = media.title;
    media.author = {
        name: stringValue(author.name),
        id: stringValue(author.uid || author.sec_uid),
        avatar: toHttps(stringValue(author.avatar_url)) || "",
    };

    const coverMap = common.cover_url_map || {};
    const coverUrl = coverMap["1080"] || coverMap["720"] || coverMap.original
        || (Object.keys(coverMap).length ? coverMap[Object.keys(coverMap)[0]] : "") || common.cover_url;
    media.cover = toHttps(stringValue(coverUrl)) || "";
    media.url = videoUrl;
    media.quality = "origin";

    const dur = Number(video.duration_ms || video.duration);
    if (Number.isFinite(dur) && dur > 0) media.duration = dur >= 1000 ? Math.round(dur / 100) / 1000 : dur;
    media.create_time = Number(common.create_time) || 0;

    const backups = [];
    if (originVideo.video_url && originVideo.video_url !== videoUrl) {
        backups.push({label: "origin_video", quality: "origin", url: toHttps(originVideo.video_url)});
    }
    for (const [q, item] of Object.entries(transcoded)) {
        if (item && item.video_url && item.video_url !== videoUrl) {
            backups.push({label: q, quality: q, url: toHttps(item.video_url)});
        }
    }
    media.video_backup = backups;
    media.extra = {
        item_id: stringValue(common.published_item_id || itemId),
        create_time: Number(common.create_time) || 0,
        statistics: {
            usage_num: Number(statistic.usage_num) || 0,
            favorite_num: Number(statistic.favorite_num) || 0,
            play_num: Number(statistic.play_num) || 0,
        },
    };
    return output(200, "解析成功", finalizeMedia(media));
}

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

/**
 * 皮皮搞笑视频解析模块（平台无关）。移植自 api/pipigx.php。
 * 免登录：URL query 取 pid/mid，POST h5.pipigx.com/ppapi/share/fetch_content。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

async function parsePigx(rawUrl) {
    let pid = "";
    let mid = "";
    try {
        const u = new URL(rawUrl);
        pid = u.searchParams.get("pid") || "";
        mid = u.searchParams.get("mid") || "";
    } catch { /* ignore */ }
    if (!pid || !mid) {
        const landed = await platformResolveRedirect(rawUrl);
        try {
            const u = new URL(landed);
            pid = pid || u.searchParams.get("pid") || "";
            mid = mid || u.searchParams.get("mid") || "";
        } catch { /* ignore */ }
    }
    if (!pid || !mid) return output(404, "提取参数出错，缺少 pid 或 mid");

    let text;
    try {
        const res = await platformFetch("https://h5.pipigx.com/ppapi/share/fetch_content", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "user-agent": DEFAULT_UA,
            },
            body: JSON.stringify({pid: parseInt(pid, 10) || pid, mid: parseInt(mid, 10) || mid, type: "post"}),
        });
        text = await res.text();
    } catch (error) {
        return output(500, `皮皮搞笑接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "皮皮搞笑接口返回非 JSON 数据"); }
    const post = json && json.data && json.data.post;
    if (!isObject(post)) return output(500, "响应中缺少 data.post 字段");
    const videos = Array.isArray(post.videos) ? post.videos.filter((v) => isObject(v)) : [];
    const first = videos[0] || {};

    const media = emptyMedia("video");
    media.title = stringValue(post.content);
    media.desc = media.title;
    media.cover = first.thumb ? toHttps("https://file.ippzone.com/img/frame/id/" + stringValue(first.thumb)) : "";
    media.url = toHttps(stringValue(first.url)) || null;
    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    media.extra = {pid: stringValue(pid), mid: stringValue(mid)};
    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 皮皮虾视频解析模块（平台无关）。移植自 api/ppxia.php。
 * 免登录：短链跟随到落地 URL，取 cell_id 后请求 cell_h5_comment 接口。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

/** 从分享链接（必要时跟随重定向）提取 item id。 */
async function pixiaItemId(rawUrl) {
    let current = rawUrl;
    try {
        const u = new URL(current);
        if (/\d/.test(u.pathname) || /item\//.test(u.pathname)) {
            const m = current.match(/item\/([^?&#/]+)/);
            if (m) return m[1];
        }
    } catch { /* ignore */ }
    const landed = await platformResolveRedirect(current);
    const m = landed.match(/item\/([^?&#/]+)/);
    return m ? m[1] : "";
}

async function parsePixia(rawUrl) {
    const itemId = await pixiaItemId(rawUrl);
    if (!itemId) return output(404, "无法从链接中提取视频 ID");

    const api = `https://h5.pipix.com/bds/cell/cell_h5_comment/?count=5&aid=1319&app_name=super&cell_id=${encodeURIComponent(itemId)}`;
    let text;
    try {
        const res = await platformFetch(api, {
            headers: {"user-agent": DEFAULT_UA, "accept": "application/json"},
        });
        text = await res.text();
    } catch (error) {
        return output(500, `皮皮虾接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "皮皮虾接口返回非 JSON 数据"); }
    const comments = json && json.data && json.data.cell_comments;
    const commentInfo = Array.isArray(comments) && isObject(comments[1]) ? comments[1].comment_info : null;
    const item = commentInfo && isObject(commentInfo.item) ? commentInfo.item : null;
    if (!item) return output(404, "解析失败，未找到所需数据");

    const author = isObject(item.author) ? item.author : {};
    const videoHigh = item.video && item.video.video_high;
    const videoUrl = videoHigh && Array.isArray(videoHigh.url_list) && isObject(videoHigh.url_list[0])
        ? videoHigh.url_list[0].url : "";

    const media = emptyMedia(videoUrl ? "video" : "image");
    media.title = stringValue(item.content);
    media.desc = media.title;
    const avatarList = author.avatar && author.avatar.download_list;
    media.author = {
        name: stringValue(author.name),
        id: stringValue(author.id || author.user_id),
        avatar: toHttps(stringValue(Array.isArray(avatarList) && isObject(avatarList[0]) ? avatarList[0].url : "")) || "",
    };
    const coverList = item.cover && item.cover.url_list;
    media.cover = toHttps(stringValue(Array.isArray(coverList) ? coverList[0] : "")) || "";

    const note = isObject(item.note) ? item.note : {};
    const images = [];
    if (Array.isArray(note.multi_image)) {
        for (const img of note.multi_image) {
            const list = img && img.url_list;
            const u = Array.isArray(list) && isObject(list[0]) ? list[0].url : "";
            if (u) images.push(u);
        }
    }

    if (videoUrl) {
        media.url = toHttps(stringValue(videoUrl)) || null;
    } else {
        media.images = images;
        media.url = images[0] || null;
    }
    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    media.extra = {item_id: itemId};
    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 今日头条视频解析模块（平台无关）。移植自 api/toutiao.php。
 * 免登录：抓 www.toutiao.com/video/{id} 页面的 RENDER_DATA（URL 编码 JSON）。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const TOUTIAO_UA =
    "Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/95.0.4638.69 Safari/537.36";

/** 从落地 URL 提取视频 id：优先 /video/{id}，否则取最长数字串。 */
function toutiaoExtractId(url) {
    try {
        const u = new URL(url);
        const m = u.pathname.match(/\/video\/(\d+)/);
        if (m) return m[1];
    } catch {
        // 落到下面的纯文本提取
    }
    const runs = String(url).match(/\d+/g) || [];
    let best = "";
    for (const run of runs) {
        if (run.length > best.length) best = run;
    }
    return best;
}

async function parseToutiao(rawUrl) {
    const landed = await platformResolveRedirect(rawUrl);
    const videoId = toutiaoExtractId(landed);
    if (!videoId) return output(400, "无法解析视频 ID");

    let html;
    try {
        const res = await platformFetch(`https://www.toutiao.com/video/${videoId}`, {
            headers: {"user-agent": TOUTIAO_UA, "accept-language": "zh-CN,zh;q=0.9"},
        });
        html = await res.text();
    } catch (error) {
        return output(500, `今日头条请求失败：${safeErrorMessage(error)}`);
    }

    const marker = '<script id="RENDER_DATA" type="application/json">';
    const pos = html.indexOf(marker);
    if (pos === -1) return output(404, "无法找到数据");
    const rest = html.slice(pos + marker.length);
    const end = rest.indexOf("</script>");
    if (end === -1) return output(404, "无法正确提取JSON数据，未找到结束标签");

    let parsed;
    try {
        parsed = JSON.parse(safeDecode(rest.slice(0, end)));
    } catch {
        return output(404, "JSON解析失败");
    }
    const data = parsed && parsed.data;
    const initial = isObject(data) && isObject(data.initialVideo) ? data.initialVideo : null;
    if (!data || !data.itemId || !initial) {
        return output(404, "当前分享链接已失效！");
    }

    const cell = isObject(initial.itemCell) ? initial.itemCell : {};
    const info = isObject(cell.userInfo) ? cell.userInfo : {};
    const play = isObject(initial.videoPlayInfo) ? initial.videoPlayInfo : {};
    const list = Array.isArray(play.video_list) ? play.video_list : [];
    const pick = (isObject(list[2]) && list[2].main_url) || (isObject(list[1]) && list[1].main_url) || "";

    const media = emptyMedia("video");
    media.title = stringValue(initial.title || info.description);
    media.desc = stringValue(info.description);
    media.author = {
        name: stringValue(info.name),
        id: stringValue(info.userID),
        avatar: toHttps(stringValue(info.avatarURL)) || "",
    };
    media.cover = toHttps(stringValue(initial.coverUrl)) || "";
    media.url = toHttps(pick) || null;
    media.quality = isObject(list[2]) && list[2].main_url ? "" : "low";

    const music = isObject(cell.videoAbility) && isObject(cell.videoAbility.music) ? cell.videoAbility.music : {};
    media.music = {
        title: stringValue(music.title || music.music_name),
        author: stringValue(music.user_name || music.author),
        url: toHttps(stringValue(music.play_url || music.url)) || "",
        cover: "",
    };
    media.extra = {item_id: stringValue(data.itemId), video_type: stringValue(data.videoType)};

    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    return output(200, "解析成功", finalizeMedia(media));
}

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

/**
 * 微博视频解析模块（平台无关）。移植自 api/weibo.php。
 * 免登录、无签名：POST weibo.com/tv/api/component 取 Component_Play_Playinfo。
 * 由 build.py 内联进 handleParse 的 IIFE，函数声明提升后对主分派可见。
 */

/** 从微博链接提取视频 oid（fid）。t.cn 短链先跟随跳转。 */
async function weiboVideoId(url) {
    let current = String(url || "").trim();
    // 老式纯 mid 格式（数字:数字，无 URL 前缀）：PHP weibo_v.php 直接接受
    if (!/^https?:\/\//i.test(current) && /^\d+:\d+$/.test(current)) return current;
    let parsed;
    try { parsed = new URL(current); } catch { return ""; }

    if (/t\.cn$/i.test(parsed.hostname)) {
        current = await platformResolveRedirect(current);
        try { parsed = new URL(current); } catch { return ""; }
    }

    let id = parsed.searchParams.get("fid") || "";
    if (!id) {
        // PHP 用 preg_match('/fid=(.*)/', $url) 从原始串抓，兼容 fragment / 非标准 query
        const m = current.match(/[?&#]fid=([^&#/\s]+)/i);
        if (m) id = m[1];
    }
    if (!id) {
        const m = current.match(/weibo\.com\/tv\/(?:show|v)\/([^?&#/]+)/i);
        if (m) id = m[1];
    }
    if (!id) {
        // m.weibo.cn 的 mid（数字:数字）形态
        const m = current.match(/\d+:\d+/);
        if (m) id = m[0];
    }
    return id;
}

/** 质量字符串 → 契约 quality 描述与优先级。 */
function weiboQuality(label) {
    if (/2K/i.test(label)) return {quality: "2K", priority: 4};
    if (/1080/i.test(label)) return {quality: "1080p", priority: 3};
    if (/720/i.test(label)) return {quality: "720p", priority: 2};
    if (/480/i.test(label)) return {quality: "480p", priority: 1};
    if (/360/i.test(label)) return {quality: "360p", priority: 0};
    return {quality: "", priority: -1};
}

async function parseWeibo(rawUrl) {
    const oid = await weiboVideoId(rawUrl);
    if (!oid) return output(404, "无法从链接中提取微博视频 ID");

    const api = `https://weibo.com/tv/api/component?page=${encodeURIComponent(`/tv/show/${oid}`)}`;
    const payload = "data=" + encodeURIComponent(JSON.stringify({Component_Play_Playinfo: {oid}}));
    let text;
    try {
        const res = await platformFetch(api, {
            method: "POST",
            headers: {
                "content-type": "application/x-www-form-urlencoded",
                "user-agent": DEFAULT_UA,
                referer: "https://weibo.com/",
                origin: "https://weibo.com",
            },
            body: payload,
        });
        text = await res.text();
    } catch (error) {
        return output(500, `微博接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "微博接口返回非 JSON 数据"); }
    if (json && json.code !== 100000) {
        return output(404, "解析失败，视频不存在或接口已失效");
    }
    const info = json && json.data && json.data.Component_Play_Playinfo;
    if (!info || typeof info !== "object") {
        return output(404, "微博接口未返回播放信息");
    }

    const media = emptyMedia("video");
    media.title = stringValue(info.title);
    media.desc = media.title;
    media.author = {
        name: stringValue(info.author),
        id: stringValue(info.author_id),
        avatar: toHttps(stringValue(info.avatar)) || "",
    };
    media.cover = toHttps(stringValue(info.cover_image)) || "";

    // urls: { 质量标签: 相对地址(//...) }，按清晰度选最优主地址，其余进 video_backup。
    const backups = [];
    let best = null;
    if (info.urls && typeof info.urls === "object") {
        for (const [label, raw] of Object.entries(info.urls)) {
            const full = toHttps("https:" + String(raw).replace(/^https?:/, "")) || "";
            if (!full) continue;
            const q = weiboQuality(label);
            backups.push({label: String(label), quality: q.quality, url: full});
            if (!best || q.priority > best.priority) best = {...q, url: full, label: String(label)};
        }
    }
    if (!best) return output(404, "微博接口未返回可用播放地址");
    media.url = best.url;
    media.quality = best.quality;
    media.video_backup = backups
        .filter((b) => b.url !== media.url)
        .map((b) => ({label: b.label, quality: b.quality, url: b.url}));

    const dur = Number(info.duration_time);
    if (Number.isFinite(dur) && dur > 0) media.duration = dur;

    media.extra = {
        play_count: info.play_count ?? "",
        reposts_count: info.reposts_count ?? "",
        comments_count: info.comments_count ?? "",
        attitudes_count: info.attitudes_count ?? "",
        ip_info: stringValue(info.ip_info_str),
        date: stringValue(info.date),
    };

    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 小红书视频/图文/实况解析模块（平台无关）。移植自 api/xiaohongshu/XiaohongshuParser.php。
 * 免登录、无签名：抓页面 window.__INITIAL_STATE__，必要时用 xsec_token 走 discovery/item 页。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const XHS_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/122.0.0.0";
const XHS_UA_MOBILE = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0";
const XHS_REFERER = "https://www.xiaohongshu.com/";

async function xhsExtractId(url) {
    let current = String(url).replace(/xhs\.com/g, "xhslink.com");
    let parsed;
    try { parsed = new URL(current); } catch { return {id: "", url: current}; }
    if (parsed.hostname !== "www.xiaohongshu.com") {
        current = await platformResolveRedirect(current);
    }
    const patterns = [
        /\/discovery\/item\/([a-zA-Z0-9]+)/,
        /\/explore\/([a-zA-Z0-9]+)/,
        /\/item\/([a-zA-Z0-9]+)/,
        /\/note\/([a-zA-Z0-9]+)/,
    ];
    for (const re of patterns) {
        const m = current.match(re);
        if (m) return {id: m[1], url: current};
    }
    return {id: "", url: current};
}

async function xhsFetch(url, ua) {
    const res = await platformFetch(url, {
        headers: {
            "user-agent": ua || XHS_UA,
            accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
            "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
            referer: XHS_REFERER,
        },
    });
    return res.text();
}

/** 去水印图片 URL 重写。 */
function xhsImageUrl(url) {
    let raw = stringValue(url);
    if (!raw) return "";
    // 多个 URL 粘连：按 http 出现处切开，逐个处理
    if (/3http/.test(raw) && !/^http/.test(raw)) {
        const parts = raw.split(/(?=3http)/).map((u) => xhsImageUrl(u.replace(/^3http/, "http")));
        return parts.join("");
    }
    let m = raw.match(/\/oss-sg\/([a-zA-Z0-9_]+)\/([a-zA-Z0-9]+)!/)
        || raw.match(/\/([a-zA-Z0-9_]+)\/([a-zA-Z0-9]+)!/);
    if (m && !/^[a-f0-9]{32}$/.test(m[1]) && !/^\d+$/.test(m[1])) {
        return `https://sns-img-hw.xhscdn.com/${m[1]}/${m[2]}?imageView2/2/w/0/format/jpg`;
    }
    m = raw.match(/(notes_pre_post|spectrum|notes_uhdr)\/([a-zA-Z0-9]+)/);
    if (m) return `https://sns-img-hw.xhscdn.com/${m[1]}/${m[2]}?imageView2/2/w/0/format/jpg`;
    m = raw.match(/\/([a-zA-Z0-9]+)!/);
    if (m) return `https://ci.xiaohongshu.com/${m[1]}?imageView2/2/w/0/format/jpg`;
    return raw;
}

function xhsFindNote(state, id) {
    if (!state || typeof state !== "object") return null;
    const map = state.note && state.note.noteDetailMap;
    if (map && map[id] && map[id].note) return map[id].note;
    const nd = state.noteData && state.noteData.data && state.noteData.data.noteData;
    return nd || null;
}

function xhsStreams(note) {
    const stream = note && note.video && note.video.media && note.video.media.stream;
    const out = [];
    for (const codec of ["h265", "h264"]) {
        const list = stream && Array.isArray(stream[codec]) ? stream[codec] : [];
        for (const s of list) {
            if (s && s.masterUrl) out.push({...s, _codec: codec});
        }
    }
    out.sort((a, b) => {
        if (a._codec !== b._codec) return a._codec === "h265" ? -1 : 1;
        const ba = Number(a.avgBitrate || a.videoBitrate || 0);
        const bb = Number(b.avgBitrate || b.videoBitrate || 0);
        return bb - ba;
    });
    return out;
}

function xhsFormatNote(note, id) {
    if (!note) return null;
    let type = stringValue(note.type || "image");
    if (type === "normal") type = "image";

    const media = emptyMedia(type === "video" ? "video" : "image");
    media.type = type;
    media.title = stringValue(note.title);
    media.desc = stringValue(note.desc);
    const user = note.user || {};
    media.author = {
        name: stringValue(user.nickname || user.nickName),
        id: stringValue(user.userId),
        avatar: toHttps(stringValue(user.avatar)) || "",
    };

    // 封面
    let coverUrl = "";
    const imgList = Array.isArray(note.imageList) ? note.imageList : [];
    if (imgList.length) {
        const f = imgList[0] || {};
        coverUrl = f.urlPre || f.urlDefault || f.url || "";
    }
    const vid = note.video || {};
    if (!coverUrl && type === "video" && vid.image && vid.image.thumbnailFileid) {
        coverUrl = "https://sns-img-hw.xhscdn.com/" + vid.image.thumbnailFileid;
    }
    if (!coverUrl && note.cover && note.cover.url) coverUrl = note.cover.url;
    if (!coverUrl && note.cover && note.cover.fileId) {
        coverUrl = "https://sns-img-hw.xhscdn.com/" + note.cover.fileId + "?imageView2/2/w/0/format/jpg";
    }
    media.cover = xhsImageUrl(coverUrl);

    // 视频
    if (type === "video") {
        const streams = xhsStreams(note);
        if (streams.length) {
            media.url = toHttps(streams[0].masterUrl) || null;
            media.video_backup = streams.slice(1).map((s) => ({label: s._codec, quality: "", url: toHttps(s.masterUrl)}));
        } else if (vid.consumer && vid.consumer.originVideoKey) {
            media.url = toHttps("https://sns-video-bd.xhscdn.com/" + vid.consumer.originVideoKey);
        }
    }

    // 图片 + 实况
    if (imgList.length) {
        for (const img of imgList) {
            const iu = img.url || img.urlDefault || img.urlPre;
            if (iu) media.images.push(xhsImageUrl(iu));
            const liveStream = (img.stream && img.stream.h264 && img.stream.h264[0] && img.stream.h264[0].masterUrl)
                || (img.stream && img.stream.h265 && img.stream.h265[0] && img.stream.h265[0].masterUrl);
            if (liveStream) {
                media.live_photo.push({image: xhsImageUrl(iu || ""), video: toHttps(liveStream)});
            }
        }
        if (media.live_photo.length) media.type = "live";
        if (media.type !== "video") media.url = null;
    }

    media.create_time = Number(note.time) ? Math.floor(Number(note.time) / 1000) : 0;
    media.extra = {note_id: stringValue(note.noteId || id), type: stringValue(note.type)};
    return finalizeMedia(media);
}

function xhsExtractFromHtml(html, id) {
    const state = extractScriptJson(html, "__INITIAL_STATE__");
    const note = xhsFindNote(state, id);
    return note ? xhsFormatNote(note, id) : null;
}

async function parseXiaohongshu(rawUrl) {
    let {id, url} = await xhsExtractId(rawUrl);
    if (!id) return output(400, "链接格式错误，无法提取笔记 ID");

    let html = await xhsFetch(url, XHS_UA);
    let media = xhsExtractFromHtml(html, id);

    // 备用 UA 重试
    if (!media) {
        html = await xhsFetch(url, XHS_UA_MOBILE);
        media = xhsExtractFromHtml(html, id);
    }

    // 取 xsec_token 走 discovery/item 页
    if (!media) {
        let token = "";
        const m1 = html.match(/token=(.*?)&/);
        const m2 = html.match(/"xsec_token":\s*"([^"]+)"/);
        token = m1 ? m1[1] : (m2 ? m2[1] : "");
        if (token) {
            const apiUrl = `https://www.xiaohongshu.com/discovery/item/${id}?app_platform=android&ignoreEngage=true&app_version=8.69.5&share_from_user_hidden=true&xsec_source=app_share&type=video&xsec_token=${encodeURIComponent(token)}`;
            const apiHtml = await xhsFetch(apiUrl, XHS_UA_MOBILE);
            media = xhsExtractFromHtml(apiHtml, id);
        }
    }

    if (!media) return output(404, "解析失败，未找到有效笔记内容（可能需要 Cookie）");
    return output(200, "解析成功", media);
}

/**
 * 最右视频解析模块（平台无关）。移植自 api/zuiyou.php。
 * 免登录：POST share.xiaochuankeji.cn/planck/share/post/detail_h5。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

/** 从 URL（必要时跟随重定向）提取 pid。 */
async function zuiyouPid(rawUrl) {
    let pid = "";
    try { pid = new URL(rawUrl).searchParams.get("pid") || ""; } catch { /* ignore */ }
    if (pid) return pid;
    const landed = await platformResolveRedirect(rawUrl);
    try { pid = new URL(landed).searchParams.get("pid") || ""; } catch { /* ignore */ }
    return pid;
}

async function parseZuiyou(rawUrl) {
    const pid = await zuiyouPid(rawUrl);
    if (!pid) return output(404, "找不到有效的 pid 参数（包括重定向后）");

    let text;
    try {
        const res = await platformFetch("https://share.xiaochuankeji.cn/planck/share/post/detail_h5", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "accept": "application/json",
                "user-agent": DEFAULT_UA,
            },
            body: JSON.stringify({pid: parseInt(pid, 10) || pid, h_av: "5.2.13.011"}),
        });
        text = await res.text();
    } catch (error) {
        return output(500, `最右接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "最右接口返回非 JSON 数据"); }
    const post = json && json.data && json.data.post;
    if (!isObject(post)) return output(404, "最右接口未返回帖子数据");

    const member = isObject(post.member) ? post.member : {};
    const imgs = Array.isArray(post.imgs) ? post.imgs : [];
    const firstImg = isObject(imgs[0]) ? imgs[0] : {};
    const videos = isObject(post.videos) ? post.videos : {};
    const vid = firstImg.id;
    const videoObj = isObject(videos[vid]) ? videos[vid] : null;

    const media = emptyMedia(videoObj ? "video" : "image");
    media.title = stringValue(post.content);
    media.desc = media.title;
    const originUrls = member.avatar_urls && member.avatar_urls.origin && member.avatar_urls.origin.urls;
    media.author = {
        name: stringValue(member.name),
        id: stringValue(member.uid || member.id),
        avatar: toHttps(stringValue(Array.isArray(originUrls) ? originUrls[0] : "")) || "",
    };

    const imgUrls = firstImg.urls && firstImg.urls["540_webp"] && firstImg.urls["540_webp"].urls;
    media.cover = toHttps(stringValue(Array.isArray(imgUrls) ? imgUrls[0] : "")) || "";

    if (videoObj) {
        media.url = toHttps(stringValue(videoObj.url)) || null;
        media.extra = {vid: stringValue(vid)};
    } else {
        const images = [];
        for (const img of imgs) {
            const list = img && img.urls && img.urls["540_webp"] && img.urls["540_webp"].urls;
            const u = stringValue(Array.isArray(list) ? list[0] : "");
            if (u) images.push(u);
        }
        media.images = images;
        media.url = images[0] || null;
    }

    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 抖音解析核心（平台无关）
 * 源自原项目 api/douyin-cloudflare workers/workers.js
 * 对外暴露 handleParse(request) -> Promise<Response>
 * Cloudflare Workers / Pages、EdgeOne Pages / Workers 共用此模块。
 */
/**
 *@Author: JH-Ahua
 *@CreateTime: 2026/4/14 10:41
 *@email: admin@bugpk.com
 *@blog: www.jiuhunwl.cn
 *@Api: api.bugpk.com
 *@tip: 抖音解析cloudflare workers版
 */
const DEFAULT_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36";

// 详情接口专用移动端 UA：配合 api.amemv.com 免 Cookie 详情接口使用（视频/图集/实况通用）

const REDIRECT_DONE_HOSTS = {
    "www.douyin.com": true,
};

const PLATFORM_HOSTS = {
    "www.douyin.com": true,
    "www.iesdouyin.com": true,
};

// 多平台分派：按域名（含短链域名）把链接归到对应解析模块。
// 抖音走本文件原有的 parseShareText，其余平台走 platforms/ 里的模块。
const PLATFORM_KEY_PATTERNS = [
    [/(^|\.)(douyin\.com|iesdouyin\.com)$/i, "douyin"],
    [/(^|\.)(weibo\.com|weibo\.cn|t\.cn)$/i, "weibo"],
    [/(^|\.)(bilibili\.com|b23\.tv)$/i, "bilibili"],
    [/(^|\.)(kuaishou\.com|gifshow\.com|kwai\.com)$/i, "kuaishou"],
    [/(^|\.)(xiaohongshu\.com|xhslink\.com|xhs\.com)$/i, "xiaohongshu"],
    [/(^|\.)(doubao\.com)$/i, "doubao"],
    [/(^|\.)(jimeng\.jianying\.com)$/i, "jimeng"],
    [/(^|\.)(toutiao\.com|toutiaovideo\.com|ixigua\.com)$/i, "toutiao"],
    [/(^|\.)(xiaochuankeji\.cn|zuiyou\.com)$/i, "zuiyou"],
    [/(^|\.)(pipix\.com)$/i, "pixia"],
    [/(^|\.)(pipigx\.com|ippzone\.com)$/i, "pigx"],
    [/(^|\.)(music\.163\.com|163cn\.tv|163\.com)$/i, "wangyiyun"],
];

function detectPlatformKey(url) {
    const h = host(url);
    if (!h) return null;
    // 豆包对话页与豆包视频分享同域名，按路径优先区分：/chat/ /thread/ 走对话页提取。
    if (/(^|\.)doubao\.com$/i.test(h) && /\/(chat|thread)\//i.test(url)) {
        return "doubao-duihua";
    }
    for (const [re, key] of PLATFORM_KEY_PATTERNS) {
        if (re.test(h)) return key;
    }
    return null;
}

// 平台解析函数映射。函数由 platforms/*.js 内联提供，声明提升后在作用域内可用。
const PLATFORM_PARSERS = {
    weibo: (url) => parseWeibo(url),
    bilibili: (url) => parseBilibili(url),
    kuaishou: (url) => parseKuaishou(url),
    xiaohongshu: (url) => parseXiaohongshu(url),
    doubao: (url) => parseDoubao(url),
    jimeng: (url) => parseJimeng(url),
    toutiao: (url) => parseToutiao(url),
    zuiyou: (url) => parseZuiyou(url),
    pixia: (url) => parsePixia(url),
    pigx: (url) => parsePigx(url),
    "doubao-duihua": (url) => parseDoubaoDuihua(url),
    wangyiyun: (url) => parseWangyiyun(url),
};

const CORS_HEADERS = {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "Content-Type",
    "cache-control": "no-cache, no-store, must-revalidate",
    "content-type": "application/json; charset=utf-8",
};

// 原画播放地址模板：传入 vid 拼接后 302 即为原画直链
const ORIGINAL_PLAY_ENDPOINT = "https://aweme.snssdk.com/aweme/v1/play/";
// 批量转换 vid 时的并发数与单次上限（防止超出 Workers 子请求配额，超出的回退拼接地址）
const VID_RESOLVE_CONCURRENCY = 8;
const VID_RESOLVE_MAX_COUNT = 30;

async function handleParse(request, env) {
        const denied = checkAccess(request, env, CORS_HEADERS);
        if (denied) return denied;

        if (request.method === "OPTIONS") {
            return new Response(null, {status: 204, headers: CORS_HEADERS});
        }

        try {
            const input = await getInputUrl(request);
            if (!input) {
                return jsonResponse(400, "请输入抖音链接");
            }

            const result = await parseShareText(input);
            return new Response(JSON.stringify(result), {
                status: result.code >= 500 ? 500 : 200,
                headers: CORS_HEADERS,
            });
        } catch (error) {
            return new Response(
                JSON.stringify(output(500, `服务异常：${safeErrorMessage(error)}`)),
                {
                    status: 500,
                    headers: CORS_HEADERS,
                }
            );
        }
}

async function getInputUrl(request) {
    const url = new URL(request.url);
    const fromQuery = url.searchParams.get("url");
    if (fromQuery && fromQuery.trim()) {
        return fromQuery.trim();
    }

    if (request.method === "POST") {
        const contentType = request.headers.get("content-type") || "";

        if (contentType.includes("application/json")) {
            const body = await request.json().catch(() => null);
            if (body && typeof body.url === "string" && body.url.trim()) {
                return body.url.trim();
            }
        }

        if (
            contentType.includes("application/x-www-form-urlencoded") ||
            contentType.includes("multipart/form-data")
        ) {
            const form = await request.formData().catch(() => null);
            const value = form?.get("url");
            if (typeof value === "string" && value.trim()) {
                return value.trim();
            }
        }

        if (contentType.startsWith("text/plain")) {
            const text = (await request.text().catch(() => "")).trim();
            if (text) {
                return text;
            }
        }
    }

    return "";
}

async function parseShareText(text) {
    const shareUrl = extractFirstUrl(text);
    if (!shareUrl) {
        // 微博老式纯 mid 格式（数字:数字，无 URL 前缀），兼容 api/weibo_v.php
        if (/^\s*\d+:\d+\s*$/.test(text)) {
            try {
                return await parseWeibo(text.trim());
            } catch (error) {
                return output(500, `解析失败：${safeErrorMessage(error)}`);
            }
        }
        return output(400, "未在文本中识别到有效链接");
    }

    // 多平台分派：先按原始 URL 域名判定平台，非抖音交给对应模块。
    // 放在 followRedirectsToPlatform 之前，避免抖音专用的重定向逻辑拦掉其它平台短链。
    const platformKey = detectPlatformKey(shareUrl);
    if (platformKey && platformKey !== "douyin") {
        const parser = PLATFORM_PARSERS[platformKey];
        if (parser) {
            try {
                return await parser(shareUrl);
            } catch (error) {
                return output(500, `解析失败：${safeErrorMessage(error)}`);
            }
        }
    }

    const resolved = await followRedirectsToPlatform(shareUrl);
    if (!resolved) {
        return output(400, "无法解析重定向或链接不属于抖音");
    }

    const resolvedHost = host(resolved);
    if (!resolvedHost || !PLATFORM_HOSTS[resolvedHost]) {
        return output(400, "该链接不是抖音网页链接");
    }

    const realUrl = extractVideoAddress(resolved);
    const awemeId = getVideoId(realUrl);
    if (!awemeId) {
        return output(400, `链接格式错误，无法提取ID。处理后的链接: ${realUrl}`);
    }

    const detailResult = await fetchAwemeDetail(awemeId);
    if (!detailResult.ok) {
        const data = detailResult.reason ? {reason: detailResult.reason} : {};
        return output(500, detailResult.reason ? `请求失败（${detailResult.reason}）` : "请求失败", data);
    }

    const payload = await buildLegacyFormatData(detailResult.detail.aweme_detail, awemeId);
    const ok =
        (payload.type === "video" && payload.url) ||
        ((payload.type === "image" || payload.type === "live") &&
            Array.isArray(payload.images) &&
            payload.images.length > 0);

    if (!ok) {
        return output(404, "解析失败，未找到有效内容", []);
    }

    return output(200, "解析成功", payload);
}

function output(code, msg, data = []) {
    return {code, msg, data};
}

function jsonResponse(code, msg, data = []) {
    return new Response(JSON.stringify(output(code, msg, data)), {
        status: code >= 500 ? 500 : 200,
        headers: CORS_HEADERS,
    });
}

function safeErrorMessage(error) {
    if (error instanceof Error && error.message) {
        return error.message;
    }
    return String(error || "unknown");
}

function extractFirstUrl(text) {
    const match = text.match(
        /\bhttps?:\/\/(?:www\.|[-a-zA-Z0-9.@:%_+~#=]{1,256}\.[a-zA-Z0-9()]{1,6})\b(?:[-a-zA-Z0-9()@:%_+.~#?&/=]*)?/i
    );
    return match ? match[0] : null;
}

async function followRedirectsToPlatform(startUrl, max = 8) {
    let current = startUrl;
    for (let i = 0; i < max; i += 1) {
        const currentHost = host(current);
        if (currentHost && REDIRECT_DONE_HOSTS[currentHost]) {
            return current;
        }

        const next = await requestLocation(current);
        if (!next) {
            break;
        }
        current = next;
    }

    const finalHost = host(current);
    return finalHost && PLATFORM_HOSTS[finalHost] ? current : null;
}

async function requestLocation(url) {
    const response = await fetch(url, {
        method: "GET",
        redirect: "manual",
        headers: {
            "user-agent": DEFAULT_UA,
            accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
            "accept-language": "zh-CN,zh;q=0.9",
        },
    }).catch(() => null);

    if (!response || response.status < 300 || response.status >= 400) {
        return null;
    }

    const location = response.headers.get("location");
    if (!location) {
        return null;
    }

    try {
        return new URL(location, url).toString();
    } catch {
        return null;
    }
}

function buildOriginalPlayUrl(vid, ratio = "default") {
    if (!vid) {
        return null;
    }
    return `${ORIGINAL_PLAY_ENDPOINT}?video_id=${encodeURIComponent(String(vid))}&ratio=${ratio}&line=0`;
}

// 原画核心逻辑：传入视频 vid，请求原画播放端点，302 直出原画 CDN 直链
// 这个破原画接口竟然还有人卖四位数，真是穷疯了
async function resolveOriginalVideoUrl(vid, ratio = "default") {
    const fallbackUrl = buildOriginalPlayUrl(vid, ratio);
    if (!fallbackUrl) {
        return null;
    }

    let current = fallbackUrl;
    try {
        for (let i = 0; i < 3; i += 1) {
            const next = await requestLocation(current);
            if (!next) {
                break;
            }
            current = next;
        }
    } catch {
        return fallbackUrl;
    }

    return current === fallbackUrl ? fallbackUrl : toHttps(current) || fallbackUrl;
}

// 从 video 信息中提取 vid（优先 play_addr.uri，兼容 playAddr[0].uri 与 video.uri）
function extractVidFromVideoInfo(videoInfo) {
    if (!isObject(videoInfo)) {
        return null;
    }
    if (isObject(videoInfo.play_addr) && videoInfo.play_addr.uri) {
        return String(videoInfo.play_addr.uri);
    }
    if (Array.isArray(videoInfo.playAddr) && isObject(videoInfo.playAddr[0]) && videoInfo.playAddr[0].uri) {
        return String(videoInfo.playAddr[0].uri);
    }
    if (typeof videoInfo.uri === "string" && videoInfo.uri) {
        return videoInfo.uri;
    }
    return null;
}

// 批量转换 vid：去重 + 缓存 + 并发控制 + 数量上限，超出上限的 vid 不在结果中（由调用方回退拼接地址）
async function resolveVidBatch(vidList) {
    const uniqueVids = [...new Set(vidList.filter(Boolean))];
    const limitedVids = uniqueVids.slice(0, VID_RESOLVE_MAX_COUNT);
    const cache = new Map();
    if (!limitedVids.length) {
        return cache;
    }

    let index = 0;
    const workers = Array.from(
        {length: Math.min(VID_RESOLVE_CONCURRENCY, limitedVids.length)},
        async () => {
            while (index < limitedVids.length) {
                const vid = limitedVids[index];
                index += 1;
                cache.set(vid, await resolveOriginalVideoUrl(vid));
            }
        }
    );
    await Promise.all(workers);
    return cache;
}

function extractVideoAddress(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        return url;
    }

    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    const normalized = `${parsed.protocol}//${parsed.host}${cleanPath}`;

    if (
        parsed.host === "www.douyin.com" ||
        parsed.host === "www.iesdouyin.com"
    ) {
        const modalId = parsed.searchParams.get("modal_id");
        if (modalId) {
            return `${normalized}?modal_id=${encodeURIComponent(modalId)}`;
        }
    }

    return normalized;
}

function getVideoId(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        return null;
    }

    for (const key of ["vid", "id", "modal_id", "v", "s", "pid"]) {
        const value = parsed.searchParams.get(key);
        if (value) {
            return value;
        }
    }

    const parts = parsed.pathname.split("/").filter(Boolean);
    let last = parts[parts.length - 1];
    if (!last) {
        return null;
    }
    if (last.endsWith(".html")) {
        last = last.slice(0, -5);
    }
    return last || null;
}

async function fetchAwemeDetail(awemeId) {
    // 游客 Cookie 签名详情接口：www.douyin.com/aweme/v1/web/aweme/detail/。
    // signedGet 内部用游客 seed（ttwid/UIFID_TEMP）组 Cookie、a_bogus + secsdk 签名，
    // 失败自动切换下一个 seed 重试。视频返回 play_addr.uri + bit_rate，图集返回
    // images[].url_list（原图），实况另含 images[].video，三种类型通用。
    if (typeof awemeId !== "string" || !/^[1-9][0-9]{15,19}$/.test(awemeId)) {
        return {ok: false, reason: "请输入作品 aweme_id，而不是合集 mix_id"};
    }
    try {
        const json = await signedGet("/aweme/v1/web/aweme/detail/", {
            fields: [
                ["aweme_id", awemeId],
                ["request_source", "600"],
                ["origin_type", "video_page"],
            ],
            referer: `${DY_WWW}/video/${awemeId}`,
        });
        const detail = json && json.aweme_detail;
        if (!detail || typeof detail !== "object" || Array.isArray(detail)) {
            const reason = json && json.status_code === 5
                ? "作品不存在、已删除或暂不可见"
                : "详情接口未返回 aweme_detail（不能据此断言作品已删除）";
            return {ok: false, reason};
        }
        if (String(detail.aweme_id || "") !== awemeId) {
            return {ok: false, reason: "详情接口返回的作品 ID 不匹配"};
        }
        // 保留完整上游对象，继续交给原有媒体选取/格式化流程；此处不裁剪图文和实况。
        return {ok: true, detail: json};
    } catch (error) {
        return {ok: false, reason: `详情请求失败：${safeErrorMessage(error)}`};
    }
}

async function buildLegacyFormatData(detail, fallbackVideoId) {
    const title = stringValue(detail?.desc);

    const authorArr = isObject(detail?.author) ? detail.author : {};
    const avatarThumb = isObject(authorArr.avatar_thumb) ? authorArr.avatar_thumb : {};
    const avatars = Array.isArray(avatarThumb.url_list) ? avatarThumb.url_list : [];
    const author = {
        name: stringValue(authorArr.nickname),
        id: stringValue(authorArr.uid || authorArr.unique_id || authorArr.short_id),
        avatar: stringValue(avatars[0]),
    };

    const music = isObject(detail?.music) ? detail.music : {};
    const musicPlay = isObject(music.play_url) ? music.play_url : {};
    const musicCoverSource = isObject(music.cover_thumb)
        ? music.cover_thumb
        : isObject(music.cover_thumb_medium)
            ? music.cover_thumb_medium
            : {};
    const musicOut = {
        title: stringValue(music.title || music.music_name),
        author: stringValue(music.author || music.owner_nickname),
        url: toHttps(stringValue(Array.isArray(musicPlay.url_list) ? musicPlay.url_list[0] : "")) || "",
        cover:
            toHttps(
                stringValue(
                    Array.isArray(musicCoverSource.url_list) ? musicCoverSource.url_list[0] : ""
                )
            ) || "",
    };

    const video = isObject(detail?.video) ? detail.video : null;
    // 契约要求秒：抖音原始 duration 为毫秒，>=1000 视为毫秒归一为秒
    let duration = video && Number.isFinite(Number(video.duration))
        ? Number(video.duration)
        : null;
    if (duration !== null && duration >= 1000) {
        duration = Math.round(duration / 1000 * 100) / 100;
    }

    const createTime = normalizeCreateTime(detail?.create_time ?? detail?.createTime);

    const result = {
        type: "unknown",
        title,
        desc: title,
        author,
        cover: "",
        url: null,
        quality: "",
        duration,
        size: 0,
        size_label: "",
        create_time: createTime,
        publish_time: formatPublishTime(createTime),
        video_backup: [],
        images: [],
        live_photo: [],
        music: musicOut,
        extra: {},
    };

    let images = Array.isArray(detail?.images) ? detail.images : [];
    if (!images.length && Array.isArray(detail?.image_list)) {
        images = detail.image_list;
    }

    if (images.length) {
        result.type = "image";
        const liveCandidates = [];
        for (const img of images) {
            if (!isObject(img)) {
                continue;
            }

            const imgUrl = pickImageListItemUrl(img);
            if (imgUrl) {
                result.images.push(imgUrl);
            }

            const videoInfo = isObject(img.video) ? img.video : {};
            let liveVideoUrl = extractLivePhotoVideoUrl(videoInfo);
            if (liveVideoUrl) {
                liveVideoUrl = toHttps(liveVideoUrl.replace(/playwm/g, "play")) || "";
            }
            if (imgUrl && liveVideoUrl) {
                liveCandidates.push({
                    image: imgUrl,
                    fallbackUrl: liveVideoUrl,
                    vid: extractVidFromVideoInfo(videoInfo),
                });
            }
        }

        // 多视频 vid 全部转 302 后的原画直链，拿不到的回退原地址
        const vidMap = await resolveVidBatch(liveCandidates.map((item) => item.vid));
        for (const item of liveCandidates) {
            const resolved = item.vid ? vidMap.get(item.vid) : null;
            result.live_photo.push({image: item.image, video: ensureVideoMimeType(resolved || item.fallbackUrl)});
        }

        if (result.live_photo.length) {
            result.type = "live";
        }
    } else {
        result.type = "video";
        const videoInfo = extractHighestQualityVideo(detail);

        let playUri = extractVidFromVideoInfo(video);
        let main = videoInfo.url;
        if (main) {
            main = toHttps(main.replace(/playwm/g, "play"));
        }

        // 原画优先：拿 vid 302 后的原画直链作为主地址；失败则回退原来的 main
        const resolvedOriginal = await resolveOriginalVideoUrl(playUri);
        if (resolvedOriginal) {
            if (main && main !== resolvedOriginal) {
                videoInfo.backup.unshift(main);
            }
            main = resolvedOriginal;
            // 只要主链接是原画 302 出来的，画质统一标 original
            result.quality = "original";
        } else if (videoInfo.gearName) {
            result.quality = videoInfo.gearName;
        }

        // 补齐 mime_type=video_mp4；主地址先归一，保证下面去重比较口径一致
        main = ensureVideoMimeType(main);

        if (main) {
            result.url = main;
            result.size = await probeVideoSize(main);
            result.size_label = formatSizeLabel(result.size);
        }

        const backups = [];
        for (const candidate of videoInfo.backup) {
            const converted = ensureVideoMimeType(toHttps(candidate.replace(/playwm/g, "play")));
            if (converted && converted !== result.url && !backups.includes(converted)) {
                backups.push(converted);
            }
        }
        result.video_backup = backups;

        result.video_id = playUri || fallbackVideoId;
    }

    const cover = pickCover(detail);
    result.cover = cover ? toHttps(cover) || "" : "";

    return result;
}

function pickImageListItemUrl(img) {
    let raw = "";
    if (Array.isArray(img.urlList) && typeof img.urlList[0] === "string") {
        raw = img.urlList[0];
    } else if (Array.isArray(img.url_list) && typeof img.url_list[0] === "string") {
        raw = img.url_list[0];
    } else if (Array.isArray(img.url_list) && img.url_list.length) {
        const last = img.url_list[img.url_list.length - 1];
        raw = typeof last === "string" ? last : "";
    }

    return raw ? toHttps(raw) : null;
}

function extractLivePhotoVideoUrl(videoInfo) {
    let liveVideoUrl = null;
    let v26Candidate = null;

    if (Array.isArray(videoInfo.playAddr)) {
        for (const addr of videoInfo.playAddr) {
            if (!isObject(addr) || typeof addr.src !== "string") {
                continue;
            }
            if (addr.src.includes("v3-web")) {
                liveVideoUrl = addr.src;
                break;
            }
            if (!v26Candidate && addr.src.includes("v26-web")) {
                v26Candidate = addr.src;
            }
        }

        if (!liveVideoUrl && v26Candidate) {
            liveVideoUrl = v26Candidate.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com");
        }

        if (!liveVideoUrl) {
            if (isObject(videoInfo.playAddr[1]) && typeof videoInfo.playAddr[1].src === "string") {
                liveVideoUrl = videoInfo.playAddr[1].src;
            } else if (isObject(videoInfo.playAddr[0]) && typeof videoInfo.playAddr[0].src === "string") {
                liveVideoUrl = videoInfo.playAddr[0].src;
            }
        }
    }

    if (!liveVideoUrl && isObject(videoInfo.play_addr) && Array.isArray(videoInfo.play_addr.url_list)) {
        let v26 = null;
        for (const candidate of videoInfo.play_addr.url_list) {
            if (typeof candidate !== "string") {
                continue;
            }
            if (candidate.includes("v3-web")) {
                liveVideoUrl = candidate;
                break;
            }
            if (!v26 && candidate.includes("v26-web")) {
                v26 = candidate;
            }
        }

        if (!liveVideoUrl && v26) {
            liveVideoUrl = v26.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com");
        }

        if (!liveVideoUrl) {
            if (typeof videoInfo.play_addr.url_list[1] === "string") {
                liveVideoUrl = videoInfo.play_addr.url_list[1];
            } else if (typeof videoInfo.play_addr.url_list[0] === "string") {
                liveVideoUrl = videoInfo.play_addr.url_list[0];
            }
        }
    }

    if (!liveVideoUrl && typeof videoInfo.playApi === "string" && videoInfo.playApi) {
        liveVideoUrl = videoInfo.playApi;
    }

    return liveVideoUrl || null;
}

function collectPlayUrlCandidatesFromBitRateItem(rateItem) {
    const candidates = [];

    if (Array.isArray(rateItem.playAddr)) {
        for (const item of rateItem.playAddr) {
            if (isObject(item) && typeof item.src === "string" && item.src) {
                candidates.push(item.src);
            }
        }
    }

    if (!candidates.length && isObject(rateItem.play_addr) && Array.isArray(rateItem.play_addr.url_list)) {
        for (const item of rateItem.play_addr.url_list) {
            if (typeof item === "string" && item) {
                candidates.push(item);
            }
        }
    }

    return candidates;
}

function extractHighestQualityVideo(detail) {
    const video = isObject(detail?.video) ? detail.video : {};
    let bitRateList = null;

    if (Array.isArray(video.bitRateList) && video.bitRateList.length) {
        bitRateList = [...video.bitRateList];
    } else if (Array.isArray(video.bit_rate) && video.bit_rate.length) {
        bitRateList = [...video.bit_rate];
    }

    let url = null;
    let gearName = "";
    const backup = [];

    if (bitRateList) {
        bitRateList.sort((a, b) => {
            const ba = isObject(a) ? Number(a.bitRate || a.bit_rate || 0) : 0;
            const bb = isObject(b) ? Number(b.bitRate || b.bit_rate || 0) : 0;
            return bb - ba;
        });

        for (const rateItem of bitRateList) {
            if (!isObject(rateItem)) {
                continue;
            }

            const candidates = collectPlayUrlCandidatesFromBitRateItem(rateItem);
            if (!candidates.length) {
                continue;
            }

            let v3Link = null;
            let v26Link = null;
            for (const candidate of candidates) {
                if (candidate.includes("v3-web")) {
                    v3Link = candidate;
                    break;
                }
                if (!v26Link && candidate.includes("v26-web")) {
                    v26Link = candidate;
                }
            }

            const currentBestUrl = v3Link
                ? v3Link
                : v26Link
                    ? v26Link.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com")
                    : candidates[0];

            if (!url) {
                url = currentBestUrl;
                gearName = stringValue(rateItem.gearName || rateItem.gear_name || "");
            }

            for (let candidate of candidates) {
                if (candidate.includes("v26-web")) {
                    candidate = candidate.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com");
                }
                if (candidate !== url && !backup.includes(candidate)) {
                    backup.push(candidate);
                }
            }

            if (url && backup.length) {
                break;
            }
        }
    }

    if (!url) {
        let uri = stringValue(video.uri);
        if (!uri && isObject(video.play_addr) && video.play_addr.uri) {
            uri = String(video.play_addr.uri);
        }

        let playApi =
            typeof video.playApi === "string" && video.playApi
                ? video.playApi
                : isObject(video.play_addr) && Array.isArray(video.play_addr.url_list) && typeof video.play_addr.url_list[0] === "string"
                    ? video.play_addr.url_list[0]
                    : "";

        if (playApi) {
            url = playApi.replace(/playwm/g, "play");
        } else if (uri) {
            // 原画兜底地址：buildLegacyFormatData 会用 vid 走 resolveOriginalVideoUrl 做 302 解析，失败回退此地址
            url = buildOriginalPlayUrl(uri);
        }

        const urlList = isObject(video.play_addr) && Array.isArray(video.play_addr.url_list)
            ? video.play_addr.url_list
            : [];
        if (urlList.length > 1) {
            urlList.forEach((link, index) => {
                if (index === 0 || typeof link !== "string") {
                    return;
                }
                const converted = link.replace(/playwm/g, "play");
                if (converted && converted !== url && !backup.includes(converted)) {
                    backup.push(converted);
                }
            });
        }
    }

    return {url, backup, gearName};
}

// 统一响应契约辅助：1024 进制 B/KB/MB/GB/TB，最多两位小数且不保留尾部 0
function formatSizeLabel(bytes) {
    const size = Number(bytes);
    if (!Number.isFinite(size) || size <= 0) {
        return "";
    }
    const units = ["B", "KB", "MB", "GB", "TB"];
    let value = size;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit += 1;
    }
    if (unit === 0) {
        return `${Math.round(value)}B`;
    }
    const label = value.toFixed(2).replace(/\.?0+$/, "");
    return `${label}${units[unit]}`;
}

// 发布时间归一化：秒级直用，毫秒级（>=1e12）除一次 1000，非法/超范围归 0
function normalizeCreateTime(value) {
    let ts = Number(value);
    if (!Number.isFinite(ts) || ts <= 0) {
        return 0;
    }
    if (ts >= 1000000000000) {
        ts = Math.floor(ts / 1000);
    } else {
        ts = Math.floor(ts);
    }
    if (ts < 1000000000 || ts > 4102444800) {
        return 0;
    }
    return ts;
}

// 固定东八区格式化为 YYYY-MM-DD HH:mm:ss，未知返回空串
function formatPublishTime(createTime) {
    if (!createTime) {
        return "";
    }
    try {
        const formatter = new Intl.DateTimeFormat("zh-CN", {
            timeZone: "Asia/Shanghai",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
        });
        const parts = formatter.formatToParts(new Date(createTime * 1000));
        const get = (type) => (parts.find((p) => p.type === type) || {}).value || "";
        return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
    } catch {
        return "";
    }
}

// 有界探测主视频真实字节大小：单次 HEAD、不下载正文，拿不到一律 0（契约允许未知）
async function probeVideoSize(url) {
    if (!url) {
        return 0;
    }
    try {
        const response = await fetch(url, {
            method: "HEAD",
            headers: {"user-agent": DEFAULT_UA},
        });
        if (!response.ok) {
            return 0;
        }
        const contentType = (response.headers.get("content-type") || "").toLowerCase();
        if (!contentType.includes("video") && !contentType.includes("octet-stream")) {
            return 0;
        }
        const length = Number(response.headers.get("content-length"));
        return Number.isFinite(length) && length > 0 ? Math.floor(length) : 0;
    } catch {
        return 0;
    }
}

function pickCover(detail) {
    const video = isObject(detail?.video) ? detail.video : null;

    if (video) {
        if (Array.isArray(video.originCover?.urlList) && video.originCover.urlList[0]) {
            return String(video.originCover.urlList[0]);
        }
        if (Array.isArray(video.origin_cover?.url_list) && video.origin_cover.url_list[0]) {
            return String(video.origin_cover.url_list[0]);
        }
        if (typeof video.originCover === "string") {
            return video.originCover;
        }
        if (Array.isArray(video.originCoverUrlList) && video.originCoverUrlList[0]) {
            return String(video.originCoverUrlList[0]);
        }

        if (isObject(video.cover)) {
            const line = video.cover.urlList?.[0] || video.cover.url_list?.[0] || "";
            if (typeof line === "string" && line) {
                return line;
            }
        }

        if (typeof video.cover === "string") {
            return video.cover;
        }
    }

    if (Array.isArray(detail?.cover?.url_list) && detail.cover.url_list[0]) {
        return String(detail.cover.url_list[0]);
    }

    if (video) {
        if (Array.isArray(video.dynamicCover?.urlList) && video.dynamicCover.urlList[0]) {
            return String(video.dynamicCover.urlList[0]);
        }
        if (Array.isArray(video.dynamic_cover?.url_list) && video.dynamic_cover.url_list[0]) {
            return String(video.dynamic_cover.url_list[0]);
        }
    }

    if (detail?.videoInfoRes?.item_list?.[0]?.video?.cover?.url_list?.[0]) {
        return String(detail.videoInfoRes.item_list[0].video.cover.url_list[0]);
    }

    let images = Array.isArray(detail?.images) ? detail.images : [];
    if (!images.length && Array.isArray(detail?.image_list)) {
        images = detail.image_list;
    }
    if (images.length && isObject(images[0]) && Array.isArray(images[0].url_list) && images[0].url_list[0]) {
        return String(images[0].url_list[0]);
    }

    return null;
}

function toHttps(url) {
    if (!url) {
        return null;
    }
    return url.startsWith("http://") ? `https://${url.slice(7)}` : url;
}

function host(url) {
    try {
        return new URL(url).host.toLowerCase();
    } catch {
        return null;
    }
}

function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value) {
    return typeof value === "string" ? value : value == null ? "" : String(value);
}

// 补齐视频直链的 mime_type=video_mp4（抖音 CDN 约定参数）：已存在该参数则原样返回。
// 只对 http(s) 地址生效；只做字符串追加，不用 URL 对象重写查询串——
// 抖音 CDN 直链带签名参数，重写会改变参数顺序与编码，可能破坏签名。
function ensureVideoMimeType(url) {
    const value = stringValue(url);
    if (!value || !/^https?:\/\//i.test(value)) {
        return value;
    }

    // fragment 不参与查询串判断，追加时要放在 fragment 之前
    const hashIndex = value.indexOf("#");
    const base = hashIndex === -1 ? value : value.slice(0, hashIndex);
    const fragment = hashIndex === -1 ? "" : value.slice(hashIndex);

    const questionIndex = base.indexOf("?");
    if (questionIndex !== -1) {
        for (const pair of base.slice(questionIndex + 1).split("&")) {
            if (safeDecode(pair.split("=")[0]) === "mime_type") {
                return value;
            }
        }
        return `${base}&mime_type=video_mp4${fragment}`;
    }

    return `${base}?mime_type=video_mp4${fragment}`;
}

function safeDecode(value) {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

return handleParse;
})();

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

const handleUser = (() => {
/**
 * 抖音游客 Cookie 罐（平台无关，由 build.py 内联进解析入口）。
 *
 * 每个 seed 来自一次干净浏览器无登录访问（见 scripts/mint-seeds.mjs），
 * 是匿名会话凭证而非账号密码。ttwid / UIFID_TEMP 有效期约一年。
 *
 * 本文件由 scripts/mint-seeds.mjs 覆写，并由 .github/workflows/refresh-seeds.yml
 * 定时（每周）自动刷新、提交并重新部署三个平台。请勿手工改动字段结构。
 */
const SEEDS = [
  {
    "id": "seed0",
    "ttwid": "1%7C2OFaXZuX0-r0BNPaNAJkDv5rf7bMlUUNchncxwdIAW8%7C1797234625%7Cdbb6bcf15df8d58b2d6dac1f4a83af14de745190cdb29d078cc87020fd23020f",
    "uifid": "599531c2d0c6d0ef0aa9c3ee38b4d46f988bdec21e42bd2919803ff63c227dd14f238b2ea8b190145a4afc8534241c1e927b3ac679bb892f1f851ead698be8c187f7798dd4b756b973e973feccc02a4d",
    "svwebid": "verify_mxmz3a13_KMk90ZUG_JvSV_4drw_9tj4_fEymz62yIJlx",
    "webid": "7719063868744926746",
    "created": 1797234627
  },
  {
    "id": "seed1",
    "ttwid": "1%7CBrRCIfrA_00-p2fggILt9Srfnuycn0dSXiqGWb3nA28%7C1797234631%7C507774757d85163a09632b9868235d9fa542fd333ade0f621f2007a49dba15a2",
    "uifid": "599531c2d0c6d0ef0aa9c3ee38b4d46f988bdec21e42bd2919803ff63c227dd14f238b2ea8b190145a4afc8534241c1e5a0f19372804fdc2fcea3897dc8127054b8b627604948ac99c6a71a848f5d964",
    "svwebid": "verify_mxmz3fkh_GjeE7ZzQ_KAQO_4CFP_9GX8_1YxDPeoapANj",
    "webid": "7719063903364515378",
    "created": 1797234633
  },
  {
    "id": "seed2",
    "ttwid": "1%7CnnAgKeuolgo6IBzj3nehBD6R_FUxtfSk8cNFqe5AJ9s%7C1797234638%7C1ce9681b04ebb4f96eaebaf733a24eeaa720133b02f6e463d524b0709a7ed7ec",
    "uifid": "599531c2d0c6d0ef0aa9c3ee38b4d46f988bdec21e42bd2919803ff63c227dd14f238b2ea8b190145a4afc8534241c1e5a0f19372804fdc2fcea3897dc812705e33df3e84ada0e463df21494651627ac",
    "svwebid": "verify_mxmz3kcg_yP4GAZ4F_WDBU_4koz_ABeq_pR3d9faIgo7E",
    "webid": "7719063903758730767",
    "created": 1797234639
  }
];

/** 与游客 Cookie 配套的浏览器指纹，签名参数与 a_bogus 全部据此生成。 */
const DEVICE = {
  "ua": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36",
  "screen": [1920, 1080, 1920, 1040],
  "window": [1920, 1040, 1920, 953],
  "hardware_concurrency": 16,
  "device_memory": 16,
  "platform": "Win32",
  "browser": "Chrome",
  "browser_version": "150.0.0.0"
};

/**
 * 抖音 www 接口签名库（平台无关，由 build.py 内联进解析入口）。
 * 源自 douyin-tool-cloudflare 的 src/lib/{sm3,md5,abogus,secsdk,device}.js 与 douyin.js 的 signedGet 切片。
 * 全部为纯 JS + Web 标准 API（TextEncoder / Uint8Array / BigInt / crypto.getRandomValues），
 * Cloudflare Workers / Pages 与 EdgeOne Workers / Pages 均可运行，无 Node 专用 API、无外部依赖。
 *
 * 文件内容被 build.py 与 seeds.js / access.js / parser.js 拼进同一个 IIFE 作用域，
 * 因此这里的函数都是普通声明（无 import / export），且符号不与 parser.js 冲突。
 */

/* ------------------------------------------------------------------ */
/* SM3（GB/T 32905-2016）：a_bogus 摘要                                */
/* ------------------------------------------------------------------ */
const SM3_IV = new Uint32Array([
  0x7380166f, 0x4914b2b9, 0x172442d7, 0xda8a0600,
  0xa96f30bc, 0x163138aa, 0xe38dee4d, 0xb0fb0e4e,
]);

const rotl = (x, n) => {
  n &= 31;
  return ((x << n) | (x >>> (32 - n))) >>> 0;
};
const p0 = (x) => (x ^ rotl(x, 9) ^ rotl(x, 17)) >>> 0;
const p1 = (x) => (x ^ rotl(x, 15) ^ rotl(x, 23)) >>> 0;
const sm3ff = (x, y, z, j) => (j < 16 ? (x ^ y ^ z) : ((x & y) | (x & z) | (y & z))) >>> 0;
const sm3gg = (x, y, z, j) => (j < 16 ? (x ^ y ^ z) : ((x & y) | (~x & z))) >>> 0;
const sm3tj = (j) => (j < 16 ? 0x79cc4519 : 0x7a879d8a);

function sm3Compress(v, block, offset) {
  const w = new Uint32Array(68);
  for (let i = 0; i < 16; i++) {
    w[i] = (block[offset + i * 4] << 24) |
      (block[offset + i * 4 + 1] << 16) |
      (block[offset + i * 4 + 2] << 8) |
      block[offset + i * 4 + 3];
  }
  for (let j = 16; j < 68; j++) {
    w[j] = (p1((w[j - 16] ^ w[j - 9] ^ rotl(w[j - 3], 15)) >>> 0) ^
      rotl(w[j - 13], 7) ^ w[j - 6]) >>> 0;
  }
  const w1 = new Uint32Array(64);
  for (let j = 0; j < 64; j++) w1[j] = (w[j] ^ w[j + 4]) >>> 0;

  let a = v[0], b = v[1], c = v[2], d = v[3];
  let e = v[4], f = v[5], g = v[6], h = v[7];
  for (let j = 0; j < 64; j++) {
    const ss1 = rotl((rotl(a, 12) + e + rotl(sm3tj(j), j)) >>> 0, 7);
    const ss2 = (ss1 ^ rotl(a, 12)) >>> 0;
    const tt1 = (sm3ff(a, b, c, j) + d + ss2 + w1[j]) >>> 0;
    const tt2 = (sm3gg(e, f, g, j) + h + ss1 + w[j]) >>> 0;
    d = c;
    c = rotl(b, 9);
    b = a;
    a = tt1;
    h = g;
    g = rotl(f, 19);
    f = e;
    e = p0(tt2);
  }
  v[0] = (v[0] ^ a) >>> 0;
  v[1] = (v[1] ^ b) >>> 0;
  v[2] = (v[2] ^ c) >>> 0;
  v[3] = (v[3] ^ d) >>> 0;
  v[4] = (v[4] ^ e) >>> 0;
  v[5] = (v[5] ^ f) >>> 0;
  v[6] = (v[6] ^ g) >>> 0;
  v[7] = (v[7] ^ h) >>> 0;
}

function sm3(data) {
  const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  const len = bytes.length;
  const pad = (56 - ((len + 1) % 64) + 64) % 64;
  const total = len + 1 + pad + 8;
  const buf = new Uint8Array(total);
  buf.set(bytes, 0);
  buf[len] = 0x80;
  const bits = BigInt(len) * 8n;
  for (let i = 0; i < 8; i++) {
    buf[total - 8 + i] = Number((bits >> BigInt(8 * (7 - i))) & 0xffn);
  }
  const v = new Uint32Array(SM3_IV);
  for (let off = 0; off < total; off += 64) sm3Compress(v, buf, off);
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    const x = v[i];
    out[i * 4] = (x >>> 24) & 255;
    out[i * 4 + 1] = (x >>> 16) & 255;
    out[i * 4 + 2] = (x >>> 8) & 255;
    out[i * 4 + 3] = x & 255;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* MD5：x-secsdk-web-signature（Web Crypto 无 MD5，手写 RFC 1321）     */
/* ------------------------------------------------------------------ */
const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const MD5_K = new Uint32Array(64);
for (let i = 0; i < 64; i++) MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
const MD5_ROLES = [
  ['a', 'b', 'c', 'd'],
  ['d', 'a', 'b', 'c'],
  ['c', 'd', 'a', 'b'],
  ['b', 'c', 'd', 'a'],
];

function md5(data) {
  const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  const len = bytes.length;
  const pad = (56 - ((len + 1) % 64) + 64) % 64;
  const total = len + 1 + pad + 8;
  const buf = new Uint8Array(total);
  buf.set(bytes, 0);
  buf[len] = 0x80;
  const bits = BigInt(len) * 8n;
  for (let i = 0; i < 8; i++) {
    buf[total - 8 + i] = Number((bits >> BigInt(8 * i)) & 0xffn);
  }

  const state = {a: 0x67452301, b: 0xefcdab89, c: 0x98badcfe, d: 0x10325476};
  const M = new Uint32Array(16);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) {
      M[i] = (buf[off + i * 4] |
        (buf[off + i * 4 + 1] << 8) |
        (buf[off + i * 4 + 2] << 16) |
        (buf[off + i * 4 + 3] << 24)) >>> 0;
    }
    const init = {a: state.a, b: state.b, c: state.c, d: state.d};
    for (let i = 0; i < 64; i++) {
      const [t, x, y, z] = MD5_ROLES[i % 4];
      const X = state[x], Y = state[y], Z = state[z];
      let f, g;
      if (i < 16) { f = (X & Y) | (~X & Z); g = i; }
      else if (i < 32) { f = (Z & X) | (~Z & Y); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = X ^ Y ^ Z; g = (3 * i + 5) % 16; }
      else { f = Y ^ (X | ~Z); g = (7 * i) % 16; }
      state[t] = (X + rotl((state[t] + (f >>> 0) + MD5_K[i] + M[g]) >>> 0, MD5_S[i])) >>> 0;
    }
    state.a = (init.a + state.a) >>> 0;
    state.b = (init.b + state.b) >>> 0;
    state.c = (init.c + state.c) >>> 0;
    state.d = (init.d + state.d) >>> 0;
  }
  const out = new Uint8Array(16);
  [state.a, state.b, state.c, state.d].forEach((x, i) => {
    out[i * 4] = x & 255;
    out[i * 4 + 1] = (x >>> 8) & 255;
    out[i * 4 + 2] = (x >>> 16) & 255;
    out[i * 4 + 3] = (x >>> 24) & 255;
  });
  return out;
}
const md5Hex = (data) => [...md5(data)].map((b) => b.toString(16).padStart(2, "0")).join("");

/* ------------------------------------------------------------------ */
/* a_bogus 生成器                                                      */
/* ------------------------------------------------------------------ */
const AB_SALT = "dhzx";
const AB_EPOCH = 1721836800000;
const AB_RC4_KEY = 211;
const AB_BROWSER_OFFSET = {Chrome: 0, Firefox: 40, Safari: 81, Edge: 125, Huawei: 170};
const AB_ALPHABET_UA = "ckdp1h4ZKsUB80/Mfvw36XIgR25+WQAlEi7NLboqYTOPuzmFjJnryx9HVGDaStCe";
const AB_ALPHABET_OUT = "Dkdpgh2ZmsQB80/MfvV36XI1R45-WUAlEixNLwoqYTOPuzKFjJnry79HbGcaStCe";
const AB_CHECK_FIELDS = [
  24, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 38, 39, 40, 41, 42, 43,
  44, 45, 46, 47, 48, 49, 51, 52, 53, 55, 56, 57, 59, 60, 61, 62, 63, 64,
  65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 79, 80, 84, 85,
];
const AB_OUTPUT_FIELDS = [
  34, 44, 56, 61, 73, 29, 70, 45, 35, 49, 38, 66, 51, 68, 28, 48, 64, 47,
  30, 71, 26, 55, 31, 69, 59, 40, 62, 63, 27, 72, 41, 74, 57, 52, 42, 39,
  33, 67, 53, 43, 65, 46, 36, 24, 60, 32, 79, 80, 84, 85,
];
const AB_HOSTS = {
  "www.douyin.com": {sdk_version: 1, sdk_minor: 8, l40: 132, l41: 1, l42: 1, aid: 6383, page_id: 11881},
};
const AB_TE = new TextEncoder();

/** RFC3986, same as Python urllib.parse.quote(value, safe=''). */
function encodeStrict(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}
/** Python quote(value, safe="!*'()") — used by secsdk canonicalization. */
function encodeLoose(value) {
  return encodeURIComponent(String(value));
}

function abB64(data, alphabet) {
  let out = "";
  for (let i = 0; i < data.length; i += 3) {
    const chunk = [data[i], data[i + 1] ?? 0, data[i + 2] ?? 0];
    const n = Math.min(3, data.length - i);
    const v = (chunk[0] << 16) | (chunk[1] << 8) | chunk[2];
    const idx = [(v >>> 18) & 63, (v >>> 12) & 63, (v >>> 6) & 63, v & 63];
    if (n === 1) out += alphabet[idx[0]] + alphabet[idx[1]] + "==";
    else if (n === 2) out += alphabet[idx[0]] + alphabet[idx[1]] + alphabet[idx[2]] + "=";
    else out += alphabet[idx[0]] + alphabet[idx[1]] + alphabet[idx[2]] + alphabet[idx[3]];
  }
  return out;
}

function abRc4(key, data) {
  const box = new Uint8Array(256);
  for (let i = 0; i < 256; i++) box[i] = 255 - i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j * box[i] + j + key[i % key.length]) % 256;
    const t = box[i]; box[i] = box[j]; box[j] = t;
  }
  const out = [];
  let i = 0; j = 0;
  for (const b of data) {
    i = (i + 1) % 256;
    j = (j + box[i]) % 256;
    const t = box[i]; box[i] = box[j]; box[j] = t;
    out.push(b ^ box[(box[i] + box[j]) % 256]);
  }
  return out;
}

const abLe = (value, count) => {
  const out = [];
  for (let i = 0; i < count; i++) out.push(Math.floor(value / 2 ** (8 * i)) & 255);
  return out;
};
const abToInt32 = (value) => {
  value &= 0xffffffff;
  return value >= 0x80000000 ? value - 0x100000000 : value;
};
function abEscapeByte(digest, idx, reserved, fallback, force) {
  let value = idx < digest.length ? digest[idx] : fallback;
  while (value === reserved) {
    idx++;
    value = idx < digest.length ? digest[idx] : fallback;
  }
  return force ? reserved : value;
}
function abBlend(c0, c1, r0, r1) {
  return [(r0 & 170) | (c0 & 85), (r0 & 85) | (c0 & 170), (r1 & 170) | (c1 & 85), (r1 & 85) | (c1 & 170)];
}
function abExpand(arr, rng) {
  const out = [];
  let i = 0;
  const n = arr.length;
  while (i < n) {
    if (i + 2 < n) {
      const r = Math.floor(rng() * 1000) & 255;
      out.push(
        (r & 145) | (arr[i] & 110),
        (r & 66) | (arr[i + 1] & 189),
        (r & 44) | (arr[i + 2] & 211),
        (arr[i] & 145) | (arr[i + 1] & 66) | (arr[i + 2] & 44),
      );
    } else {
      out.push(arr[i]);
      if (i + 1 < n && arr[i + 1]) out.push(arr[i + 1]);
    }
    i += 3;
  }
  return out;
}
const abCounterBucket = (counter) => (counter > 10745 ? 3 : counter > 1283 ? 4 : counter > 139 ? 5 : 6);
function abRandomCheck(rng, flags) {
  if (flags & 64) {
    const r = Math.floor(rng() * 109);
    return r + 110 + (r % 2);
  }
  const r = Math.floor(rng() * 240);
  return r > 109 ? r + (r % 2) + 1 : r;
}
const abPermissionBits = (rng) => (Math.floor(rng() * 255) & 77) | 2 | 16 | 32 | 128;
const abBrowserOffset = (rng, browser) => Math.floor(rng() * 40) + (AB_BROWSER_OFFSET[browser] ?? 210);

class Abogus {
  constructor({ host, ua, geo, platform = "Win32", hostConfig, rng = Math.random }) {
    this.cfg = { ...(AB_HOSTS[host] || AB_HOSTS["www.douyin.com"]), ...(hostConfig || {}) };
    this.ua = ua;
    this.geo = [...geo, platform];
    this.rng = rng;
    this.counter = 2;
  }

  sign(query, body = "") {
    const cfg = this.cfg;
    this.counter += 1;
    const t = Date.now();

    const h1 = sm3(sm3(AB_TE.encode(query + AB_SALT)));
    const h2 = sm3(sm3(AB_TE.encode(body + AB_SALT)));
    const vMain = Number(cfg.sdk_version);
    const vMinor = Number(cfg.sdk_minor);
    const uaCipher = abRc4([vMain >> 8, vMain & 255, vMinor & 255], [...this.ua.trim()].map((c) => c.charCodeAt(0)));
    const hUa = sm3(AB_TE.encode(abB64(uaCipher, AB_ALPHABET_UA)));

    const flags = 1;
    const L = new Array(88).fill(0);
    L[12] = 3;
    L[23] = [3, 82];
    L[24] = 41;
    L[25] = [1, 0, 1, 0, 1];
    L[26] = Math.trunc((t - AB_EPOCH) / 1000 / 60 / 60 / 24 / 14);
    L[27] = abCounterBucket(this.counter);
    L[28] = 3;
    abLe(t, 6).forEach((b, i) => { L[29 + i] = b; });
    L[35] = vMain & 255;
    L[36] = (vMain >> 8) & 255;
    L[37] = [0, 0, 0, 0, flags];
    L[38] = flags & 255;
    L[39] = 0;
    L[40] = Number(cfg.l40);
    L[41] = Number(cfg.l41);
    L[42] = Number(cfg.l42);
    L[43] = 0;
    abLe(vMinor, 4).forEach((b, i) => { L[44 + i] = b; });
    L[48] = h1[9];
    L[49] = h1[18];
    L[51] = abEscapeByte(h1, 3, 11, 12, !!(flags & 2));
    L[52] = h2[10];
    L[53] = h2[19];
    L[55] = abEscapeByte(h2, 4, 8, 9, !!(flags & 4));
    L[56] = hUa[11];
    L[57] = hUa[21];
    L[59] = abEscapeByte(hUa, 5, 12, 13, !!(flags & 8));
    abLe(t - 1, 6).forEach((b, i) => { L[60 + i] = b; });
    L[66] = L[12];
    abLe(Number(cfg.page_id), 4).forEach((b, i) => { L[67 + i] = b; });
    abLe(Number(cfg.aid), 4).forEach((b, i) => { L[71 + i] = b; });

    const geoStr = this.geo.join("|");
    L[77] = [...geoStr].map((c) => c.charCodeAt(0));
    L[78] = L[77].length;
    L[79] = L[78] & 255;
    L[80] = (L[78] >> 8) & 255;
    const tail = [...`${(t + 3) & 255},`].map((c) => c.charCodeAt(0));
    L[82] = tail;
    L[83] = tail.length;
    L[84] = L[83] & 255;
    L[85] = (L[83] >> 8) & 255;

    const v6 = this.rng() * 65535;
    let a8 = abBlend(L[25][0], L[25][1], Math.floor(v6) & 255, (Math.floor(v6) >> 8) & 255);
    this.rng();
    a8 = a8.concat(abBlend(L[25][2], L[25][3], abRandomCheck(this.rng, flags), abPermissionBits(this.rng)));
    L[86] = a8;

    let chk = 0;
    for (const b of a8.concat(AB_CHECK_FIELDS.map((s) => L[s]))) chk ^= b;
    L[87] = abToInt32(chk);

    const payload = AB_OUTPUT_FIELDS.map((s) => L[s]).concat(L[77], L[82], [L[87]]);
    const head = abBlend(3, 82, Math.floor(this.rng() * 65535) & 255, abBrowserOffset(this.rng, "Chrome"));
    const plain = a8.concat(abExpand(payload, this.rng));
    const cipher = abRc4([AB_RC4_KEY], plain.map((x) => x & 0xffff));
    return abB64(head.concat(cipher.map((c) => c & 255)), AB_ALPHABET_OUT);
  }

  signPairs(pairs, bodyPairs) {
    const query = pairs.map(([k, v]) => `${k}=${encodeStrict(v)}`).join("&");
    const body = bodyPairs ? bodyPairs.map(([k, v]) => `${k}=${encodeStrict(v)}`).join("&") : "";
    return this.sign(query, body);
  }

  static geoFromDevice(device) {
    const s = device.screen;
    const w = device.window;
    return [s[0], w[3], s[0], w[1], s[0], s[3], s[0], s[1]];
  }
}

/* ------------------------------------------------------------------ */
/* secsdk：x-secsdk-web-signature                                     */
/* ------------------------------------------------------------------ */
const WEBSIGN_CONST = "A96D855A08C0A9707F8BEF0D9A527E4E";

function secDecode(value) {
  try { return decodeURIComponent(String(value).replace(/\+/g, " ")); } catch { return String(value); }
}
function secCanonicalQuery(raw) {
  const parts = [];
  for (const pair of String(raw).split("&")) {
    if (!pair) continue;
    const idx = pair.indexOf("=");
    const key = idx >= 0 ? pair.slice(0, idx) : pair;
    const value = idx >= 0 ? pair.slice(idx + 1) : "";
    parts.push(`${secDecode(key)}=${encodeLoose(secDecode(value))}`);
  }
  return parts.join("&");
}

function signUrl(url, { ts = Math.floor(Date.now() / 1000), uifid = "" } = {}) {
  const q = url.indexOf("?");
  const base = q === -1 ? url : url.slice(0, q);
  const raw = q === -1 ? "" : url.slice(q + 1);
  const kept = raw.split("&").filter((pair) => {
    if (!pair) return false;
    const name = pair.split("=", 1)[0];
    return name !== "timestamp" && name !== "x-secsdk-web-signature";
  }).join("&");

  let canon = secCanonicalQuery(kept);
  const names = canon.split("&").filter(Boolean).map((p) => p.split("=", 1)[0]);
  if (!names.includes("uifid") && uifid) {
    canon = canon ? `${canon}&uifid=${encodeLoose(uifid)}` : `uifid=${encodeLoose(uifid)}`;
  }
  const signedQuery = canon ? `${canon}&timestamp=${ts}` : `timestamp=${ts}`;

  let uifidValue = "";
  for (const pair of signedQuery.split("&")) {
    if (pair.startsWith("uifid=")) {
      uifidValue = secDecode(pair.slice(6));
      break;
    }
  }
  if (!uifidValue) uifidValue = uifid;

  const plain = `${uifidValue}_${ts}_${WEBSIGN_CONST}_${signedQuery}`;
  const signature = md5Hex(plain);
  return `${base}?${signedQuery}&x-secsdk-web-signature=${signature}`;
}

/* ------------------------------------------------------------------ */
/* device：web 公共查询参数                                            */
/* ------------------------------------------------------------------ */
function webParams(device = DEVICE) {
  const [sw, sh] = device.screen;
  const major = String(device.browser_version || "150.0.0.0").split(".")[0];
  return [
    ["device_platform", "webapp"],
    ["aid", "6383"],
    ["channel", "channel_pc_web"],
    ["update_version_code", "170400"],
    ["pc_client_type", "1"],
    ["pc_libra_divert", "Windows"],
    ["support_h265", "1"],
    ["support_dash", "1"],
    ["cpu_core_num", String(device.hardware_concurrency ?? 16)],
    ["version_code", "170400"],
    ["version_name", "17.4.0"],
    ["cookie_enabled", "true"],
    ["screen_width", String(sw)],
    ["screen_height", String(sh)],
    ["browser_language", "zh-CN"],
    ["browser_platform", "Win32"],
    ["browser_name", "Chrome"],
    ["browser_version", `${major}.0.0.0`],
    ["browser_online", "true"],
    ["engine_name", "Blink"],
    ["engine_version", `${major}.0.0.0`],
    ["os_name", "Windows"],
    ["os_version", "10"],
    ["device_memory", String(device.device_memory ?? 16)],
    ["platform", "PC"],
    ["downlink", "10"],
    ["effective_type", "4g"],
    ["round_trip_time", "0"],
  ];
}

/* ------------------------------------------------------------------ */
/* 游客 seed 状态机 + 签名请求                                         */
/* ------------------------------------------------------------------ */
const DY_WWW = "https://www.douyin.com";
const seedState = SEEDS.map((s) => ({ ...s, fails: 0, lastOk: 0 }));

function orderedSeeds() {
  return [...seedState].sort((a, b) => a.fails - b.fails || a.lastOk - b.lastOk);
}
function nextSeed() {
  return orderedSeeds()[0];
}
function markSeed(seed, ok) {
  if (!seed) return;
  if (ok) {
    seed.fails = 0;
    seed.lastOk = Date.now();
  } else {
    seed.fails = Math.min(seed.fails + 1, 20);
  }
}
function seedHealth() {
  return seedState.map((s) => ({ id: s.id, fails: s.fails, last_ok: s.lastOk }));
}
function randomToken(n = 128) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let out = "";
  const buf = new Uint8Array(n);
  crypto.getRandomValues(buf);
  for (let i = 0; i < n; i++) out += chars[buf[i] & 63];
  return out;
}
function douyinBaseHeaders(seed, referer) {
  return {
    accept: "application/json, text/plain, */*",
    "accept-language": "zh-CN,zh;q=0.9",
    "user-agent": DEVICE.ua,
    referer,
    uifid: seed.uifid,
    cookie: `ttwid=${seed.ttwid}; UIFID_TEMP=${seed.uifid}`,
    "sec-ch-ua": '"Chromium";v="150", "Google Chrome";v="150", "Not_A Brand";v="99"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-site",
  };
}

/** 签名并请求一个 www.douyin.com JSON 接口，失败自动换下一个 seed 重试。 */
async function signedGet(path, {
  fields = [],
  referer = `${DY_WWW}/`,
  sign = true,
  timeout = 20000,
  retries = 2,
} = {}) {
  let lastError;
  const attempts = Math.max(1, Math.min(retries + 1, seedState.length + 1));
  for (let attempt = 0; attempt < attempts; attempt++) {
    const seed = nextSeed();
    try {
      const web = webParams(DEVICE);
      const pairs = [...web.slice(0, 3), ...fields, ...web.slice(3)];
      pairs.push(
        ["webid", seed.webid],
        ["uifid", seed.uifid],
        ["verifyFp", seed.svwebid || "verify_"],
        ["fp", seed.svwebid || "verify_"],
        ["msToken", randomToken()],
      );
      const signer = new Abogus({
        host: "www.douyin.com",
        ua: DEVICE.ua,
        geo: Abogus.geoFromDevice(DEVICE),
        platform: "Win32",
      });
      const abogus = signer.signPairs(pairs, null);
      pairs.push(["a_bogus", abogus]);
      let url = `${DY_WWW}${path}?${pairs.map(([k, v]) => `${k}=${encodeLoose(v)}`).join("&")}`;
      if (sign) url = signUrl(url, { uifid: seed.uifid });

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      let res, text;
      try {
        res = await fetch(url, {
          headers: douyinBaseHeaders(seed, referer),
          signal: controller.signal,
          redirect: "follow",
        });
        text = await res.text();
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) {
        const err = new Error(`抖音接口 HTTP ${res.status}`);
        err.upstreamStatus = res.status;
        throw err;
      }
      if (!text) throw new Error("抖音返回空响应（游客凭证可能已失效）");
      let json;
      try { json = JSON.parse(text); } catch { throw new Error("抖音返回非 JSON 数据"); }
      if (json.status_code && json.status_code !== 0) {
        const err = new Error(`抖音接口错误：${json.status_msg || json.status_code}`);
        err.upstreamStatus = json.status_code;
        throw err;
      }
      markSeed(seed, true);
      return json;
    } catch (err) {
      markSeed(seed, false);
      lastError = err;
      if (attempt + 1 < attempts) await new Promise((r) => setTimeout(r, 120));
    }
  }
  throw lastError || new Error("抖音接口请求失败");
}

/** 从完整登录 Cookie 串里取某个字段值。 */
function cookieValue(cookieString, name) {
  const m = String(cookieString || "").match(new RegExp("(?:^|;\\s*)" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "=([^;]*)"));
  return m ? m[1].trim() : "";
}

/**
 * 登录态签名 GET：签名流程与游客 signedGet 相同，但凭证换成登录账号的 Cookie。
 * 用于 www.douyin.com 的用户主页 feed（/aweme/v1/web/aweme/post/）等需登录接口。
 * @param {string} path 相对路径，如 /aweme/v1/web/aweme/post/
 * @param {object} opts.loginCookie 完整登录 Cookie 串（含 sessionid/sid_tt 等）
 * @param {object} opts.fields 额外的 query 键值对数组
 * @returns {Promise<object>} 已解析 JSON
 */
async function signedGetWithLogin(path, {
  fields = [],
  loginCookie = "",
  referer = `${DY_WWW}/`,
  sign = true,
  timeout = 20000,
} = {}) {
  const sessionId = cookieValue(loginCookie, "sessionid");
  const sidTt = cookieValue(loginCookie, "sid_tt");
  const sidGuard = cookieValue(loginCookie, "sid_guard");
  const uidTt = cookieValue(loginCookie, "uid_tt");
  const sessionidTt = cookieValue(loginCookie, "sessionid_ss");
  const ttwid = cookieValue(loginCookie, "ttwid") || SEEDS[0]?.ttwid || "";
  const uifid = cookieValue(loginCookie, "UIFID_TEMP") || SEEDS[0]?.uifid || "";
  const webid = cookieValue(loginCookie, "webid") || SEEDS[0]?.webid || "";
  const svwebid = cookieValue(loginCookie, "s_v_web_id") || SEEDS[0]?.svwebid || "verify_";

  const web = webParams(DEVICE);
  const pairs = [...web.slice(0, 3), ...fields, ...web.slice(3)];
  pairs.push(
    ["webid", webid],
    ["uifid", uifid],
    ["verifyFp", svwebid || "verify_"],
    ["fp", svwebid || "verify_"],
    ["msToken", randomToken()],
  );
  const signer = new Abogus({
    host: "www.douyin.com",
    ua: DEVICE.ua,
    geo: Abogus.geoFromDevice(DEVICE),
    platform: "Win32",
  });
  const abogus = signer.signPairs(pairs, null);
  pairs.push(["a_bogus", abogus]);
  let url = `${DY_WWW}${path}?${pairs.map(([k, v]) => `${k}=${encodeLoose(v)}`).join("&")}`;
  if (sign) url = signUrl(url, {uifid});

  const headers = {
    accept: "application/json, text/plain, */*",
    "accept-language": "zh-CN,zh;q=0.9",
    "user-agent": DEVICE.ua,
    referer,
    cookie: loginCookie,
    "sec-ch-ua": '"Chromium";v="150", "Google Chrome";v="150", "Not_A Brand";v="99"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
  };
  if (sidTt) headers["x-secsdk-sessionid"] = sidTt;
  if (sessionId) headers.uifid = sessionId;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  let res, text;
  try {
    res = await fetch(url, {headers, signal: controller.signal, redirect: "follow"});
    text = await res.text();
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const err = new Error(`抖音接口 HTTP ${res.status}`);
    err.upstreamStatus = res.status;
    throw err;
  }
  if (!text) throw new Error("抖音返回空响应（登录态可能已失效）");
  let json;
  try { json = JSON.parse(text); } catch { throw new Error("抖音返回非 JSON 数据"); }
  if (json.status_code && json.status_code !== 0) {
    const err = new Error(`抖音接口错误：${json.status_msg || json.status_code}`);
    err.upstreamStatus = json.status_code;
    throw err;
  }
  // 保留若干登录字段供上层判断登录态是否仍然有效（未登录时 status_code 可能为 0 但无数据）。
  json.__login = {sessionid: sessionId, sid_tt: sidTt, sid_guard: sidGuard, uid_tt: uidTt, sessionid_ss: sessionidTt};
  return json;
}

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

/**
 * B 站视频解析模块（平台无关）。移植自 api/bilibili/BilibiliParser.php。
 * 免登录、无 WBI 签名：view 取元数据 + playurl 取 durl 直链。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const BILI_API = "https://api.bilibili.com";
const BILI_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_14_6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/94.0.0.0 Safari/537.36";
const BILI_REFERER = "https://www.bilibili.com/";

async function biliRequest(path) {
    const res = await platformFetch(BILI_API + path, {
        headers: {
            "user-agent": BILI_UA,
            referer: BILI_REFERER,
            accept: "application/json, text/plain, */*",
        },
    });
    const text = await res.text();
    try { return JSON.parse(text); } catch { return null; }
}

/** 从 bilibili / b23.tv 链接提取 BV 号。b23.tv 先跟随跳转。 */
async function biliExtractBvid(url) {
    let current = url;
    let parsed;
    try { parsed = new URL(current); } catch { return ""; }
    if (/(^|\.)b23\.tv$/i.test(parsed.hostname)) {
        current = await platformResolveRedirect(current);
        try { parsed = new URL(current); } catch { return ""; }
    }
    // 路径里的 BV 号（/video/BVxxx）
    const m = current.match(/\/video\/(BV[0-9A-Za-z]{10})/i);
    if (m) return m[1];
    // 整段就是 BV 号
    const bare = current.match(/^(BV[0-9A-Za-z]{10})$/i);
    return bare ? bare[1] : "";
}

async function parseBilibili(rawUrl) {
    const bvid = await biliExtractBvid(rawUrl);
    if (!bvid) return output(400, "无法从链接中提取 BV 号");

    const view = await biliRequest(`/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`);
    if (!view || view.code !== 0 || !view.data) {
        return output(404, "B站未返回视频信息（可能已删除或需要登录）");
    }
    const v = view.data;
    const pages = Array.isArray(v.pages) ? v.pages : [];

    // 逐 P 取播放直链（并发，数量有界）
    const pageResults = await Promise.all(pages.slice(0, 30).map(async (page, index) => {
        const cid = page.cid;
        const play = await biliRequest(
            `/x/player/playurl?otype=json&fnver=0&fnval=3&player=3&qn=112&bvid=${encodeURIComponent(bvid)}&cid=${encodeURIComponent(String(cid))}&platform=html5&high_quality=1`
        );
        let durl = play && play.data && Array.isArray(play.data.durl) ? play.data.durl[0] : null;
        let videoUrl = durl && durl.url ? String(durl.url) : "";
        // 换成原项目使用的加速镜像域；拿不到就保留原始 url。
        if (videoUrl) {
            videoUrl = videoUrl.replace(/^https?:\/\/[^/]+\//, "https://upos-sz-mirrorhw.bilivideo.com/");
        }
        return {
            title: stringValue(page.part),
            duration: Number(page.duration) || 0,
            url: toHttps(videoUrl) || "",
            index: index + 1,
            accept: play && play.data && Array.isArray(play.data.accept_description)
                ? play.data.accept_description : [],
        };
    }));

    const validPages = pageResults.filter((p) => p.url);
    if (!validPages.length) return output(404, "B站未返回可用播放地址（可能需要登录 Cookie）");

    const first = validPages[0];
    const media = emptyMedia("video");
    media.title = stringValue(v.title);
    media.desc = stringValue(v.desc);
    media.author = {
        name: stringValue(v.owner && v.owner.name),
        id: stringValue(v.owner && v.owner.mid),
        avatar: toHttps(stringValue(v.owner && v.owner.face)) || "",
    };
    media.cover = toHttps(stringValue(v.pic)) || "";
    media.url = first.url;
    media.duration = first.duration || null;
    media.create_time = Number(v.pubdate) || 0;
    if (Array.isArray(validPages[0].accept) && validPages[0].accept.length) {
        media.quality = stringValue(validPages[0].accept[0]);
    }
    media.video_backup = validPages.slice(1).map((p) => ({
        label: `P${p.index} ${p.title}`,
        quality: p.accept && p.accept[0] ? stringValue(p.accept[0]) : "",
        url: p.url,
    }));
    media.extra = {
        bvid,
        aid: String(v.aid || ""),
        pages: validPages.map((p) => ({index: p.index, title: p.title, duration: p.duration, url: p.url})),
        total_pages: validPages.length,
    };

    return output(200, "解析成功", finalizeMedia(media));
}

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

/**
 * 豆包视频解析模块（平台无关）。移植自 api/doubao/video/DoubaoParser.php。
 * 免登录：POST creativity/share/get_video_share_info，携带游客 ttwid。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const DOUBAO_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36";
const DOUBAO_TTWID = "1%7CFGYNcsGXqieXVBP4QNemEXTZLZoArf0NEPXt1WhSmm8%7C1772615343%7Cc6580d4acaa52df7479b610305cc558176ba8dfcdd55bf8d9ce6fe86d3948009";
const DOUBAO_API = "https://www.doubao.com/creativity/share/get_video_share_info?version_code=20800&language=zh-CN&device_platform=web&aid=497858&real_aid=497858&pkg_type=release_version&device_id=&pc_version=3.8.3&region=&sys_region=&samantha_web=1&use-olympus-account=1&web_tab_id=4d5d17a6-6729-4c1e-9f55-09f093100f0a";

async function parseDoubao(rawUrl) {
    let current = await platformResolveRedirect(rawUrl);
    let parsed;
    try { parsed = new URL(current); } catch { return output(400, "链接格式错误"); }
    const shareId = parsed.searchParams.get("share_id") || "";
    const videoId = parsed.searchParams.get("video_id") || "";
    if (!shareId || !videoId) return output(400, "无法从链接提取 share_id / video_id");

    const body = JSON.stringify({share_id: shareId, vid: videoId, creation_id: ""});
    const referer = `https://www.doubao.com/video-sharing?share_id=${shareId}&source_type=mobile&video_id=${videoId}&share_scene=video_viewer`;
    let text;
    try {
        const res = await platformFetch(DOUBAO_API, {
            method: "POST",
            headers: {
                "content-type": "application/json",
                accept: "application/json, text/plain, */*",
                "accept-language": "zh-CN,zh;q=0.9",
                origin: "https://www.doubao.com",
                referer,
                "user-agent": DOUBAO_UA,
                cookie: `i18next=zh-CN; ttwid=${DOUBAO_TTWID}`,
            },
            body,
        });
        text = await res.text();
    } catch (error) {
        return output(500, `豆包接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "豆包接口返回非 JSON 数据"); }
    if (!json || json.code !== 0) return output(500, "解析失败，豆包接口返回错误", []);

    // 原项目直接透传 data；这里归一到统一媒体结构。
    const data = json.data || json;
    const media = emptyMedia("video");
    const video = data.video || data.video_info || {};
    const author = data.author || {};
    media.title = stringValue(data.title || data.desc || data.description);
    media.desc = media.title;
    media.author = {
        name: stringValue(author.name || author.nickname),
        id: stringValue(author.id || author.uid),
        avatar: toHttps(stringValue(author.avatar || author.avatar_url)) || "",
    };
    media.cover = toHttps(stringValue(data.cover || data.cover_url || video.cover_url)) || "";
    media.url = toHttps(stringValue(
        video.video_url || video.play_url || video.download_url || data.video_url || data.url
    )) || null;
    const dur = Number(video.duration || video.duration_ms);
    if (Number.isFinite(dur) && dur > 0) media.duration = dur >= 1000 ? Math.round(dur / 100) / 1000 : dur;
    media.create_time = Number(data.create_time) || 0;
    if (!media.url) return output(404, "豆包接口未返回可用播放地址");
    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 抖音用户主页解析模块（平台无关，需登录 Cookie）。移植自 api/douyin-home/DouyinHomeParser.php。
 * 复用 douyin-sign.js 的 signedGetWithLogin 对 /aweme/v1/web/aweme/post/ 签名，
 * 分页抓取用户作品，逐条映射成统一 16 字段契约（data 为数组）。
 * 由 build.py 内联进 handleUser 的 IIFE（与 PARSE_BUNDLE 同作用域，helper 与签名库可见）。
 */

/** 从分享链接或 sec_uid 提取 sec_user_id。 */
async function douyinHomeSecUid(rawUrl) {
    let value = String(rawUrl || "").trim();
    // 纯 ID（不是 URL）：直接当 sec_uid
    if (!/^https?:\/\//i.test(value)) return value;
    let current = value;
    // v.douyin.com 短链先跟随
    if (/(^|\.)douyin\.com$/i.test(host(current)) && /\/user\//.test(current) === false) {
        current = await platformResolveRedirect(current, 4);
    }
    const m = current.match(/\/user\/([^?&#/]+)/);
    return m ? m[1] : "";
}

/** feed 返回的单条 aweme → 统一 media 对象。 */
function douyinHomeParseItem(aweme, index) {
    const media = emptyMedia(Array.isArray(aweme.images) && aweme.images.length ? "image" : "video");
    media.title = stringValue(aweme.desc);
    media.desc = media.title;
    const author = isObject(aweme.author) ? aweme.author : {};
    media.author = {
        name: stringValue(author.nickname),
        id: stringValue(author.uid),
        avatar: toHttps(stringValue(Array.isArray(author.avatar_thumb?.url_list) ? author.avatar_thumb.url_list[0] : "")) || "",
    };
    media.extra.index = index + 1;
    media.extra.aweme_id = stringValue(aweme.aweme_id);
    media.extra.author_sec_uid = stringValue(author.sec_uid);
    media.extra.share_url = `https://www.douyin.com/video/${stringValue(aweme.aweme_id)}`;
    if (Number(aweme.create_time) > 0) media.create_time = Number(aweme.create_time);

    const video = isObject(aweme.video) ? aweme.video : {};
    const coverList = video.cover && video.cover.url_list;
    media.cover = toHttps(stringValue(Array.isArray(coverList) ? coverList[0] : "")) || "";

    if (media.type === "image") {
        const images = [];
        for (const img of aweme.images) {
            const list = img && img.url_list;
            const u = stringValue(Array.isArray(list) ? list[0] : "");
            if (u) images.push(u);
        }
        media.images = images;
        media.url = images.length ? toHttps(images[0]) : null;
        media.cover = media.cover || (images.length ? toHttps(images[0]) : "");
    } else {
        let play = "";
        const playAddr = video.play_addr && video.play_addr.url_list;
        if (Array.isArray(playAddr) && playAddr[0]) play = stringValue(playAddr[0]);
        if (!play && Array.isArray(video.bit_rate)) {
            for (const br of video.bit_rate) {
                const l = br && br.play_addr && br.play_addr.url_list;
                if (Array.isArray(l) && l[0]) { play = stringValue(l[0]); break; }
            }
        }
        // 抖音 CDN 约定补 mime_type=video_mp4
        if (play && /^https?:/i.test(play) && !/[?&]mime_type=/.test(play)) {
            play += (play.includes("?") ? "&" : "?") + "mime_type=video_mp4";
        }
        media.url = play ? toHttps(play) : null;
        if (Number(video.duration) > 0) media.duration = Number(video.duration) / 1000;
    }

    const music = isObject(aweme.music) ? aweme.music : {};
    const musicList = music.play_url && music.play_url.url_list;
    media.music = {
        title: stringValue(music.title),
        author: stringValue(music.author),
        url: toHttps(stringValue(Array.isArray(musicList) ? musicList[0] : "")) || "",
        cover: "",
    };
    if (isObject(aweme.statistics)) {
        const s = aweme.statistics;
        media.extra.statistics = {
            digg_count: s.digg_count ?? 0,
            comment_count: s.comment_count ?? 0,
            share_count: s.share_count ?? 0,
            collect_count: s.collect_count ?? 0,
            play_count: s.play_count ?? 0,
        };
    }
    return finalizeMedia(media);
}

/**
 * 抓用户主页作品列表。
 * @returns {Promise<object>} output(code, msg, {list: [...], has_more, ...})
 */
async function parseDouyinHome({url = "", id = "", count = 18, loginCookie = ""}) {
    if (!loginCookie) {
        return output(401, "需要登录：请配置 DOUYIN_LOGIN_COOKIE（GitHub Secrets/Variables 填登录 CK 后自动部署），或单次请求用 X-Douyin-Cookie 头传入");
    }
    const secUid = await douyinHomeSecUid(url || id);
    if (!secUid) return output(400, "请提供有效的用户链接(url)或 sec_uid(id)");

    const want = Math.max(1, Math.min(Number(count) || 18, 200));
    const list = [];
    let maxCursor = 0;
    let hasMore = true;
    let page = 0;
    const maxPages = Math.min(Math.ceil(want / 18), 12);

    while (hasMore && list.length < want && page < maxPages) {
        page += 1;
        const fields = [
            ["sec_user_id", secUid],
            ["max_cursor", String(maxCursor)],
            ["count", String(Math.min(18, want - list.length))],
            ["publish_video_strategy_type", "2"],
        ];
        let json;
        try {
            json = await signedGetWithLogin("/aweme/v1/web/aweme/post/", {
                fields,
                loginCookie,
                referer: `${DY_WWW}/user/${secUid}`,
            });
        } catch (error) {
            if (!list.length) return output(500, `主页请求失败：${safeErrorMessage(error)}`);
            break;
        }
        const awemes = Array.isArray(json.aweme_list) ? json.aweme_list : [];
        for (const a of awemes) list.push(douyinHomeParseItem(a, list.length));
        hasMore = json.has_more === 1 || json.has_more === true;
        if (hasMore && Number(json.max_cursor) > 0) {
            maxCursor = Number(json.max_cursor);
            await new Promise((r) => setTimeout(r, 300));
        } else {
            break;
        }
    }

    if (!list.length) {
        return output(404, "未取到作品，登录态可能已失效或用户无公开作品");
    }
    const sliced = list.slice(0, want);
    return output(200, "解析成功", {
        sec_uid: secUid,
        total: sliced.length,
        has_more: hasMore,
        list: sliced,
    });
}

/**
 * 即梦 AI 视频解析模块（平台无关）。移植自 api/jimengai/JimengParser.php。
 * 免登录、无签名：POST jimeng.jianying.com/mweb/v1/get_item_info。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const JIMENG_API = "https://jimeng.jianying.com/mweb/v1/get_item_info";
const JIMENG_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36";

/** 从分享文本提取 item_id：URL 里的 item_id / /s/ 短链跳转 / 纯数字 ID。 */
async function jimengExtractItemId(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return "";
    if (/^\d{16,}$/.test(trimmed)) return trimmed;

    const urlMatch = trimmed.match(/\bhttps?:\/\/[^\s'"<>]+/i);
    if (!urlMatch) return "";
    let url = urlMatch[0];

    let id = jimengIdFromUrl(url);
    if (id) return id;

    // /s/ 分享短链：跟随跳转再取
    if (url.includes("/s/")) {
        const resolved = await platformResolveRedirect(url);
        id = jimengIdFromUrl(resolved);
        if (id) return id;
    }
    return "";
}

function jimengIdFromUrl(url) {
    try {
        const u = new URL(url);
        const itemId = u.searchParams.get("item_id");
        if (itemId) return itemId;
        const m = u.pathname.match(/\/(\d{16,})/);
        return m ? m[1] : "";
    } catch {
        return "";
    }
}

async function parseJimeng(rawUrl) {
    const itemId = await jimengExtractItemId(rawUrl);
    if (!itemId) return output(400, "链接格式错误，无法提取 item_id");

    let text;
    try {
        const res = await platformFetch(JIMENG_API, {
            method: "POST",
            headers: {"content-type": "application/json", "user-agent": JIMENG_UA},
            body: JSON.stringify({published_item_id: itemId}),
        });
        text = await res.text();
    } catch (error) {
        return output(500, `即梦接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "即梦接口返回非 JSON 数据"); }
    if (!json || (json.ret !== undefined && String(json.ret) !== "0")) {
        return output(500, "即梦接口返回错误", []);
    }
    const d = json.data || {};
    const common = d.common_attr || {};
    const author = d.author || {};
    const video = d.video || {};
    const statistic = d.statistic || {};

    const transcoded = video.transcoded_video || {};
    const originVideo = video.origin_video || {};
    const origin = transcoded.origin || {};

    let videoUrl = toHttps(stringValue(origin.video_url || originVideo.video_url)) || "";
    if (!videoUrl) return output(404, "即梦接口未返回可用播放地址");

    const media = emptyMedia("video");
    media.title = stringValue(common.description);
    media.desc = media.title;
    media.author = {
        name: stringValue(author.name),
        id: stringValue(author.uid || author.sec_uid),
        avatar: toHttps(stringValue(author.avatar_url)) || "",
    };

    const coverMap = common.cover_url_map || {};
    const coverUrl = coverMap["1080"] || coverMap["720"] || coverMap.original
        || (Object.keys(coverMap).length ? coverMap[Object.keys(coverMap)[0]] : "") || common.cover_url;
    media.cover = toHttps(stringValue(coverUrl)) || "";
    media.url = videoUrl;
    media.quality = "origin";

    const dur = Number(video.duration_ms || video.duration);
    if (Number.isFinite(dur) && dur > 0) media.duration = dur >= 1000 ? Math.round(dur / 100) / 1000 : dur;
    media.create_time = Number(common.create_time) || 0;

    const backups = [];
    if (originVideo.video_url && originVideo.video_url !== videoUrl) {
        backups.push({label: "origin_video", quality: "origin", url: toHttps(originVideo.video_url)});
    }
    for (const [q, item] of Object.entries(transcoded)) {
        if (item && item.video_url && item.video_url !== videoUrl) {
            backups.push({label: q, quality: q, url: toHttps(item.video_url)});
        }
    }
    media.video_backup = backups;
    media.extra = {
        item_id: stringValue(common.published_item_id || itemId),
        create_time: Number(common.create_time) || 0,
        statistics: {
            usage_num: Number(statistic.usage_num) || 0,
            favorite_num: Number(statistic.favorite_num) || 0,
            play_num: Number(statistic.play_num) || 0,
        },
    };
    return output(200, "解析成功", finalizeMedia(media));
}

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

/**
 * 皮皮搞笑视频解析模块（平台无关）。移植自 api/pipigx.php。
 * 免登录：URL query 取 pid/mid，POST h5.pipigx.com/ppapi/share/fetch_content。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

async function parsePigx(rawUrl) {
    let pid = "";
    let mid = "";
    try {
        const u = new URL(rawUrl);
        pid = u.searchParams.get("pid") || "";
        mid = u.searchParams.get("mid") || "";
    } catch { /* ignore */ }
    if (!pid || !mid) {
        const landed = await platformResolveRedirect(rawUrl);
        try {
            const u = new URL(landed);
            pid = pid || u.searchParams.get("pid") || "";
            mid = mid || u.searchParams.get("mid") || "";
        } catch { /* ignore */ }
    }
    if (!pid || !mid) return output(404, "提取参数出错，缺少 pid 或 mid");

    let text;
    try {
        const res = await platformFetch("https://h5.pipigx.com/ppapi/share/fetch_content", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "user-agent": DEFAULT_UA,
            },
            body: JSON.stringify({pid: parseInt(pid, 10) || pid, mid: parseInt(mid, 10) || mid, type: "post"}),
        });
        text = await res.text();
    } catch (error) {
        return output(500, `皮皮搞笑接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "皮皮搞笑接口返回非 JSON 数据"); }
    const post = json && json.data && json.data.post;
    if (!isObject(post)) return output(500, "响应中缺少 data.post 字段");
    const videos = Array.isArray(post.videos) ? post.videos.filter((v) => isObject(v)) : [];
    const first = videos[0] || {};

    const media = emptyMedia("video");
    media.title = stringValue(post.content);
    media.desc = media.title;
    media.cover = first.thumb ? toHttps("https://file.ippzone.com/img/frame/id/" + stringValue(first.thumb)) : "";
    media.url = toHttps(stringValue(first.url)) || null;
    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    media.extra = {pid: stringValue(pid), mid: stringValue(mid)};
    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 皮皮虾视频解析模块（平台无关）。移植自 api/ppxia.php。
 * 免登录：短链跟随到落地 URL，取 cell_id 后请求 cell_h5_comment 接口。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

/** 从分享链接（必要时跟随重定向）提取 item id。 */
async function pixiaItemId(rawUrl) {
    let current = rawUrl;
    try {
        const u = new URL(current);
        if (/\d/.test(u.pathname) || /item\//.test(u.pathname)) {
            const m = current.match(/item\/([^?&#/]+)/);
            if (m) return m[1];
        }
    } catch { /* ignore */ }
    const landed = await platformResolveRedirect(current);
    const m = landed.match(/item\/([^?&#/]+)/);
    return m ? m[1] : "";
}

async function parsePixia(rawUrl) {
    const itemId = await pixiaItemId(rawUrl);
    if (!itemId) return output(404, "无法从链接中提取视频 ID");

    const api = `https://h5.pipix.com/bds/cell/cell_h5_comment/?count=5&aid=1319&app_name=super&cell_id=${encodeURIComponent(itemId)}`;
    let text;
    try {
        const res = await platformFetch(api, {
            headers: {"user-agent": DEFAULT_UA, "accept": "application/json"},
        });
        text = await res.text();
    } catch (error) {
        return output(500, `皮皮虾接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "皮皮虾接口返回非 JSON 数据"); }
    const comments = json && json.data && json.data.cell_comments;
    const commentInfo = Array.isArray(comments) && isObject(comments[1]) ? comments[1].comment_info : null;
    const item = commentInfo && isObject(commentInfo.item) ? commentInfo.item : null;
    if (!item) return output(404, "解析失败，未找到所需数据");

    const author = isObject(item.author) ? item.author : {};
    const videoHigh = item.video && item.video.video_high;
    const videoUrl = videoHigh && Array.isArray(videoHigh.url_list) && isObject(videoHigh.url_list[0])
        ? videoHigh.url_list[0].url : "";

    const media = emptyMedia(videoUrl ? "video" : "image");
    media.title = stringValue(item.content);
    media.desc = media.title;
    const avatarList = author.avatar && author.avatar.download_list;
    media.author = {
        name: stringValue(author.name),
        id: stringValue(author.id || author.user_id),
        avatar: toHttps(stringValue(Array.isArray(avatarList) && isObject(avatarList[0]) ? avatarList[0].url : "")) || "",
    };
    const coverList = item.cover && item.cover.url_list;
    media.cover = toHttps(stringValue(Array.isArray(coverList) ? coverList[0] : "")) || "";

    const note = isObject(item.note) ? item.note : {};
    const images = [];
    if (Array.isArray(note.multi_image)) {
        for (const img of note.multi_image) {
            const list = img && img.url_list;
            const u = Array.isArray(list) && isObject(list[0]) ? list[0].url : "";
            if (u) images.push(u);
        }
    }

    if (videoUrl) {
        media.url = toHttps(stringValue(videoUrl)) || null;
    } else {
        media.images = images;
        media.url = images[0] || null;
    }
    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    media.extra = {item_id: itemId};
    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 今日头条视频解析模块（平台无关）。移植自 api/toutiao.php。
 * 免登录：抓 www.toutiao.com/video/{id} 页面的 RENDER_DATA（URL 编码 JSON）。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const TOUTIAO_UA =
    "Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/95.0.4638.69 Safari/537.36";

/** 从落地 URL 提取视频 id：优先 /video/{id}，否则取最长数字串。 */
function toutiaoExtractId(url) {
    try {
        const u = new URL(url);
        const m = u.pathname.match(/\/video\/(\d+)/);
        if (m) return m[1];
    } catch {
        // 落到下面的纯文本提取
    }
    const runs = String(url).match(/\d+/g) || [];
    let best = "";
    for (const run of runs) {
        if (run.length > best.length) best = run;
    }
    return best;
}

async function parseToutiao(rawUrl) {
    const landed = await platformResolveRedirect(rawUrl);
    const videoId = toutiaoExtractId(landed);
    if (!videoId) return output(400, "无法解析视频 ID");

    let html;
    try {
        const res = await platformFetch(`https://www.toutiao.com/video/${videoId}`, {
            headers: {"user-agent": TOUTIAO_UA, "accept-language": "zh-CN,zh;q=0.9"},
        });
        html = await res.text();
    } catch (error) {
        return output(500, `今日头条请求失败：${safeErrorMessage(error)}`);
    }

    const marker = '<script id="RENDER_DATA" type="application/json">';
    const pos = html.indexOf(marker);
    if (pos === -1) return output(404, "无法找到数据");
    const rest = html.slice(pos + marker.length);
    const end = rest.indexOf("</script>");
    if (end === -1) return output(404, "无法正确提取JSON数据，未找到结束标签");

    let parsed;
    try {
        parsed = JSON.parse(safeDecode(rest.slice(0, end)));
    } catch {
        return output(404, "JSON解析失败");
    }
    const data = parsed && parsed.data;
    const initial = isObject(data) && isObject(data.initialVideo) ? data.initialVideo : null;
    if (!data || !data.itemId || !initial) {
        return output(404, "当前分享链接已失效！");
    }

    const cell = isObject(initial.itemCell) ? initial.itemCell : {};
    const info = isObject(cell.userInfo) ? cell.userInfo : {};
    const play = isObject(initial.videoPlayInfo) ? initial.videoPlayInfo : {};
    const list = Array.isArray(play.video_list) ? play.video_list : [];
    const pick = (isObject(list[2]) && list[2].main_url) || (isObject(list[1]) && list[1].main_url) || "";

    const media = emptyMedia("video");
    media.title = stringValue(initial.title || info.description);
    media.desc = stringValue(info.description);
    media.author = {
        name: stringValue(info.name),
        id: stringValue(info.userID),
        avatar: toHttps(stringValue(info.avatarURL)) || "",
    };
    media.cover = toHttps(stringValue(initial.coverUrl)) || "";
    media.url = toHttps(pick) || null;
    media.quality = isObject(list[2]) && list[2].main_url ? "" : "low";

    const music = isObject(cell.videoAbility) && isObject(cell.videoAbility.music) ? cell.videoAbility.music : {};
    media.music = {
        title: stringValue(music.title || music.music_name),
        author: stringValue(music.user_name || music.author),
        url: toHttps(stringValue(music.play_url || music.url)) || "",
        cover: "",
    };
    media.extra = {item_id: stringValue(data.itemId), video_type: stringValue(data.videoType)};

    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    return output(200, "解析成功", finalizeMedia(media));
}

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

/**
 * 微博视频解析模块（平台无关）。移植自 api/weibo.php。
 * 免登录、无签名：POST weibo.com/tv/api/component 取 Component_Play_Playinfo。
 * 由 build.py 内联进 handleParse 的 IIFE，函数声明提升后对主分派可见。
 */

/** 从微博链接提取视频 oid（fid）。t.cn 短链先跟随跳转。 */
async function weiboVideoId(url) {
    let current = String(url || "").trim();
    // 老式纯 mid 格式（数字:数字，无 URL 前缀）：PHP weibo_v.php 直接接受
    if (!/^https?:\/\//i.test(current) && /^\d+:\d+$/.test(current)) return current;
    let parsed;
    try { parsed = new URL(current); } catch { return ""; }

    if (/t\.cn$/i.test(parsed.hostname)) {
        current = await platformResolveRedirect(current);
        try { parsed = new URL(current); } catch { return ""; }
    }

    let id = parsed.searchParams.get("fid") || "";
    if (!id) {
        // PHP 用 preg_match('/fid=(.*)/', $url) 从原始串抓，兼容 fragment / 非标准 query
        const m = current.match(/[?&#]fid=([^&#/\s]+)/i);
        if (m) id = m[1];
    }
    if (!id) {
        const m = current.match(/weibo\.com\/tv\/(?:show|v)\/([^?&#/]+)/i);
        if (m) id = m[1];
    }
    if (!id) {
        // m.weibo.cn 的 mid（数字:数字）形态
        const m = current.match(/\d+:\d+/);
        if (m) id = m[0];
    }
    return id;
}

/** 质量字符串 → 契约 quality 描述与优先级。 */
function weiboQuality(label) {
    if (/2K/i.test(label)) return {quality: "2K", priority: 4};
    if (/1080/i.test(label)) return {quality: "1080p", priority: 3};
    if (/720/i.test(label)) return {quality: "720p", priority: 2};
    if (/480/i.test(label)) return {quality: "480p", priority: 1};
    if (/360/i.test(label)) return {quality: "360p", priority: 0};
    return {quality: "", priority: -1};
}

async function parseWeibo(rawUrl) {
    const oid = await weiboVideoId(rawUrl);
    if (!oid) return output(404, "无法从链接中提取微博视频 ID");

    const api = `https://weibo.com/tv/api/component?page=${encodeURIComponent(`/tv/show/${oid}`)}`;
    const payload = "data=" + encodeURIComponent(JSON.stringify({Component_Play_Playinfo: {oid}}));
    let text;
    try {
        const res = await platformFetch(api, {
            method: "POST",
            headers: {
                "content-type": "application/x-www-form-urlencoded",
                "user-agent": DEFAULT_UA,
                referer: "https://weibo.com/",
                origin: "https://weibo.com",
            },
            body: payload,
        });
        text = await res.text();
    } catch (error) {
        return output(500, `微博接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "微博接口返回非 JSON 数据"); }
    if (json && json.code !== 100000) {
        return output(404, "解析失败，视频不存在或接口已失效");
    }
    const info = json && json.data && json.data.Component_Play_Playinfo;
    if (!info || typeof info !== "object") {
        return output(404, "微博接口未返回播放信息");
    }

    const media = emptyMedia("video");
    media.title = stringValue(info.title);
    media.desc = media.title;
    media.author = {
        name: stringValue(info.author),
        id: stringValue(info.author_id),
        avatar: toHttps(stringValue(info.avatar)) || "",
    };
    media.cover = toHttps(stringValue(info.cover_image)) || "";

    // urls: { 质量标签: 相对地址(//...) }，按清晰度选最优主地址，其余进 video_backup。
    const backups = [];
    let best = null;
    if (info.urls && typeof info.urls === "object") {
        for (const [label, raw] of Object.entries(info.urls)) {
            const full = toHttps("https:" + String(raw).replace(/^https?:/, "")) || "";
            if (!full) continue;
            const q = weiboQuality(label);
            backups.push({label: String(label), quality: q.quality, url: full});
            if (!best || q.priority > best.priority) best = {...q, url: full, label: String(label)};
        }
    }
    if (!best) return output(404, "微博接口未返回可用播放地址");
    media.url = best.url;
    media.quality = best.quality;
    media.video_backup = backups
        .filter((b) => b.url !== media.url)
        .map((b) => ({label: b.label, quality: b.quality, url: b.url}));

    const dur = Number(info.duration_time);
    if (Number.isFinite(dur) && dur > 0) media.duration = dur;

    media.extra = {
        play_count: info.play_count ?? "",
        reposts_count: info.reposts_count ?? "",
        comments_count: info.comments_count ?? "",
        attitudes_count: info.attitudes_count ?? "",
        ip_info: stringValue(info.ip_info_str),
        date: stringValue(info.date),
    };

    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 小红书视频/图文/实况解析模块（平台无关）。移植自 api/xiaohongshu/XiaohongshuParser.php。
 * 免登录、无签名：抓页面 window.__INITIAL_STATE__，必要时用 xsec_token 走 discovery/item 页。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const XHS_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/122.0.0.0";
const XHS_UA_MOBILE = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0";
const XHS_REFERER = "https://www.xiaohongshu.com/";

async function xhsExtractId(url) {
    let current = String(url).replace(/xhs\.com/g, "xhslink.com");
    let parsed;
    try { parsed = new URL(current); } catch { return {id: "", url: current}; }
    if (parsed.hostname !== "www.xiaohongshu.com") {
        current = await platformResolveRedirect(current);
    }
    const patterns = [
        /\/discovery\/item\/([a-zA-Z0-9]+)/,
        /\/explore\/([a-zA-Z0-9]+)/,
        /\/item\/([a-zA-Z0-9]+)/,
        /\/note\/([a-zA-Z0-9]+)/,
    ];
    for (const re of patterns) {
        const m = current.match(re);
        if (m) return {id: m[1], url: current};
    }
    return {id: "", url: current};
}

async function xhsFetch(url, ua) {
    const res = await platformFetch(url, {
        headers: {
            "user-agent": ua || XHS_UA,
            accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
            "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
            referer: XHS_REFERER,
        },
    });
    return res.text();
}

/** 去水印图片 URL 重写。 */
function xhsImageUrl(url) {
    let raw = stringValue(url);
    if (!raw) return "";
    // 多个 URL 粘连：按 http 出现处切开，逐个处理
    if (/3http/.test(raw) && !/^http/.test(raw)) {
        const parts = raw.split(/(?=3http)/).map((u) => xhsImageUrl(u.replace(/^3http/, "http")));
        return parts.join("");
    }
    let m = raw.match(/\/oss-sg\/([a-zA-Z0-9_]+)\/([a-zA-Z0-9]+)!/)
        || raw.match(/\/([a-zA-Z0-9_]+)\/([a-zA-Z0-9]+)!/);
    if (m && !/^[a-f0-9]{32}$/.test(m[1]) && !/^\d+$/.test(m[1])) {
        return `https://sns-img-hw.xhscdn.com/${m[1]}/${m[2]}?imageView2/2/w/0/format/jpg`;
    }
    m = raw.match(/(notes_pre_post|spectrum|notes_uhdr)\/([a-zA-Z0-9]+)/);
    if (m) return `https://sns-img-hw.xhscdn.com/${m[1]}/${m[2]}?imageView2/2/w/0/format/jpg`;
    m = raw.match(/\/([a-zA-Z0-9]+)!/);
    if (m) return `https://ci.xiaohongshu.com/${m[1]}?imageView2/2/w/0/format/jpg`;
    return raw;
}

function xhsFindNote(state, id) {
    if (!state || typeof state !== "object") return null;
    const map = state.note && state.note.noteDetailMap;
    if (map && map[id] && map[id].note) return map[id].note;
    const nd = state.noteData && state.noteData.data && state.noteData.data.noteData;
    return nd || null;
}

function xhsStreams(note) {
    const stream = note && note.video && note.video.media && note.video.media.stream;
    const out = [];
    for (const codec of ["h265", "h264"]) {
        const list = stream && Array.isArray(stream[codec]) ? stream[codec] : [];
        for (const s of list) {
            if (s && s.masterUrl) out.push({...s, _codec: codec});
        }
    }
    out.sort((a, b) => {
        if (a._codec !== b._codec) return a._codec === "h265" ? -1 : 1;
        const ba = Number(a.avgBitrate || a.videoBitrate || 0);
        const bb = Number(b.avgBitrate || b.videoBitrate || 0);
        return bb - ba;
    });
    return out;
}

function xhsFormatNote(note, id) {
    if (!note) return null;
    let type = stringValue(note.type || "image");
    if (type === "normal") type = "image";

    const media = emptyMedia(type === "video" ? "video" : "image");
    media.type = type;
    media.title = stringValue(note.title);
    media.desc = stringValue(note.desc);
    const user = note.user || {};
    media.author = {
        name: stringValue(user.nickname || user.nickName),
        id: stringValue(user.userId),
        avatar: toHttps(stringValue(user.avatar)) || "",
    };

    // 封面
    let coverUrl = "";
    const imgList = Array.isArray(note.imageList) ? note.imageList : [];
    if (imgList.length) {
        const f = imgList[0] || {};
        coverUrl = f.urlPre || f.urlDefault || f.url || "";
    }
    const vid = note.video || {};
    if (!coverUrl && type === "video" && vid.image && vid.image.thumbnailFileid) {
        coverUrl = "https://sns-img-hw.xhscdn.com/" + vid.image.thumbnailFileid;
    }
    if (!coverUrl && note.cover && note.cover.url) coverUrl = note.cover.url;
    if (!coverUrl && note.cover && note.cover.fileId) {
        coverUrl = "https://sns-img-hw.xhscdn.com/" + note.cover.fileId + "?imageView2/2/w/0/format/jpg";
    }
    media.cover = xhsImageUrl(coverUrl);

    // 视频
    if (type === "video") {
        const streams = xhsStreams(note);
        if (streams.length) {
            media.url = toHttps(streams[0].masterUrl) || null;
            media.video_backup = streams.slice(1).map((s) => ({label: s._codec, quality: "", url: toHttps(s.masterUrl)}));
        } else if (vid.consumer && vid.consumer.originVideoKey) {
            media.url = toHttps("https://sns-video-bd.xhscdn.com/" + vid.consumer.originVideoKey);
        }
    }

    // 图片 + 实况
    if (imgList.length) {
        for (const img of imgList) {
            const iu = img.url || img.urlDefault || img.urlPre;
            if (iu) media.images.push(xhsImageUrl(iu));
            const liveStream = (img.stream && img.stream.h264 && img.stream.h264[0] && img.stream.h264[0].masterUrl)
                || (img.stream && img.stream.h265 && img.stream.h265[0] && img.stream.h265[0].masterUrl);
            if (liveStream) {
                media.live_photo.push({image: xhsImageUrl(iu || ""), video: toHttps(liveStream)});
            }
        }
        if (media.live_photo.length) media.type = "live";
        if (media.type !== "video") media.url = null;
    }

    media.create_time = Number(note.time) ? Math.floor(Number(note.time) / 1000) : 0;
    media.extra = {note_id: stringValue(note.noteId || id), type: stringValue(note.type)};
    return finalizeMedia(media);
}

function xhsExtractFromHtml(html, id) {
    const state = extractScriptJson(html, "__INITIAL_STATE__");
    const note = xhsFindNote(state, id);
    return note ? xhsFormatNote(note, id) : null;
}

async function parseXiaohongshu(rawUrl) {
    let {id, url} = await xhsExtractId(rawUrl);
    if (!id) return output(400, "链接格式错误，无法提取笔记 ID");

    let html = await xhsFetch(url, XHS_UA);
    let media = xhsExtractFromHtml(html, id);

    // 备用 UA 重试
    if (!media) {
        html = await xhsFetch(url, XHS_UA_MOBILE);
        media = xhsExtractFromHtml(html, id);
    }

    // 取 xsec_token 走 discovery/item 页
    if (!media) {
        let token = "";
        const m1 = html.match(/token=(.*?)&/);
        const m2 = html.match(/"xsec_token":\s*"([^"]+)"/);
        token = m1 ? m1[1] : (m2 ? m2[1] : "");
        if (token) {
            const apiUrl = `https://www.xiaohongshu.com/discovery/item/${id}?app_platform=android&ignoreEngage=true&app_version=8.69.5&share_from_user_hidden=true&xsec_source=app_share&type=video&xsec_token=${encodeURIComponent(token)}`;
            const apiHtml = await xhsFetch(apiUrl, XHS_UA_MOBILE);
            media = xhsExtractFromHtml(apiHtml, id);
        }
    }

    if (!media) return output(404, "解析失败，未找到有效笔记内容（可能需要 Cookie）");
    return output(200, "解析成功", media);
}

/**
 * 最右视频解析模块（平台无关）。移植自 api/zuiyou.php。
 * 免登录：POST share.xiaochuankeji.cn/planck/share/post/detail_h5。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

/** 从 URL（必要时跟随重定向）提取 pid。 */
async function zuiyouPid(rawUrl) {
    let pid = "";
    try { pid = new URL(rawUrl).searchParams.get("pid") || ""; } catch { /* ignore */ }
    if (pid) return pid;
    const landed = await platformResolveRedirect(rawUrl);
    try { pid = new URL(landed).searchParams.get("pid") || ""; } catch { /* ignore */ }
    return pid;
}

async function parseZuiyou(rawUrl) {
    const pid = await zuiyouPid(rawUrl);
    if (!pid) return output(404, "找不到有效的 pid 参数（包括重定向后）");

    let text;
    try {
        const res = await platformFetch("https://share.xiaochuankeji.cn/planck/share/post/detail_h5", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "accept": "application/json",
                "user-agent": DEFAULT_UA,
            },
            body: JSON.stringify({pid: parseInt(pid, 10) || pid, h_av: "5.2.13.011"}),
        });
        text = await res.text();
    } catch (error) {
        return output(500, `最右接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "最右接口返回非 JSON 数据"); }
    const post = json && json.data && json.data.post;
    if (!isObject(post)) return output(404, "最右接口未返回帖子数据");

    const member = isObject(post.member) ? post.member : {};
    const imgs = Array.isArray(post.imgs) ? post.imgs : [];
    const firstImg = isObject(imgs[0]) ? imgs[0] : {};
    const videos = isObject(post.videos) ? post.videos : {};
    const vid = firstImg.id;
    const videoObj = isObject(videos[vid]) ? videos[vid] : null;

    const media = emptyMedia(videoObj ? "video" : "image");
    media.title = stringValue(post.content);
    media.desc = media.title;
    const originUrls = member.avatar_urls && member.avatar_urls.origin && member.avatar_urls.origin.urls;
    media.author = {
        name: stringValue(member.name),
        id: stringValue(member.uid || member.id),
        avatar: toHttps(stringValue(Array.isArray(originUrls) ? originUrls[0] : "")) || "",
    };

    const imgUrls = firstImg.urls && firstImg.urls["540_webp"] && firstImg.urls["540_webp"].urls;
    media.cover = toHttps(stringValue(Array.isArray(imgUrls) ? imgUrls[0] : "")) || "";

    if (videoObj) {
        media.url = toHttps(stringValue(videoObj.url)) || null;
        media.extra = {vid: stringValue(vid)};
    } else {
        const images = [];
        for (const img of imgs) {
            const list = img && img.urls && img.urls["540_webp"] && img.urls["540_webp"].urls;
            const u = stringValue(Array.isArray(list) ? list[0] : "");
            if (u) images.push(u);
        }
        media.images = images;
        media.url = images[0] || null;
    }

    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 抖音解析核心（平台无关）
 * 源自原项目 api/douyin-cloudflare workers/workers.js
 * 对外暴露 handleParse(request) -> Promise<Response>
 * Cloudflare Workers / Pages、EdgeOne Pages / Workers 共用此模块。
 */
/**
 *@Author: JH-Ahua
 *@CreateTime: 2026/4/14 10:41
 *@email: admin@bugpk.com
 *@blog: www.jiuhunwl.cn
 *@Api: api.bugpk.com
 *@tip: 抖音解析cloudflare workers版
 */
const DEFAULT_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36";

// 详情接口专用移动端 UA：配合 api.amemv.com 免 Cookie 详情接口使用（视频/图集/实况通用）

const REDIRECT_DONE_HOSTS = {
    "www.douyin.com": true,
};

const PLATFORM_HOSTS = {
    "www.douyin.com": true,
    "www.iesdouyin.com": true,
};

// 多平台分派：按域名（含短链域名）把链接归到对应解析模块。
// 抖音走本文件原有的 parseShareText，其余平台走 platforms/ 里的模块。
const PLATFORM_KEY_PATTERNS = [
    [/(^|\.)(douyin\.com|iesdouyin\.com)$/i, "douyin"],
    [/(^|\.)(weibo\.com|weibo\.cn|t\.cn)$/i, "weibo"],
    [/(^|\.)(bilibili\.com|b23\.tv)$/i, "bilibili"],
    [/(^|\.)(kuaishou\.com|gifshow\.com|kwai\.com)$/i, "kuaishou"],
    [/(^|\.)(xiaohongshu\.com|xhslink\.com|xhs\.com)$/i, "xiaohongshu"],
    [/(^|\.)(doubao\.com)$/i, "doubao"],
    [/(^|\.)(jimeng\.jianying\.com)$/i, "jimeng"],
    [/(^|\.)(toutiao\.com|toutiaovideo\.com|ixigua\.com)$/i, "toutiao"],
    [/(^|\.)(xiaochuankeji\.cn|zuiyou\.com)$/i, "zuiyou"],
    [/(^|\.)(pipix\.com)$/i, "pixia"],
    [/(^|\.)(pipigx\.com|ippzone\.com)$/i, "pigx"],
    [/(^|\.)(music\.163\.com|163cn\.tv|163\.com)$/i, "wangyiyun"],
];

function detectPlatformKey(url) {
    const h = host(url);
    if (!h) return null;
    // 豆包对话页与豆包视频分享同域名，按路径优先区分：/chat/ /thread/ 走对话页提取。
    if (/(^|\.)doubao\.com$/i.test(h) && /\/(chat|thread)\//i.test(url)) {
        return "doubao-duihua";
    }
    for (const [re, key] of PLATFORM_KEY_PATTERNS) {
        if (re.test(h)) return key;
    }
    return null;
}

// 平台解析函数映射。函数由 platforms/*.js 内联提供，声明提升后在作用域内可用。
const PLATFORM_PARSERS = {
    weibo: (url) => parseWeibo(url),
    bilibili: (url) => parseBilibili(url),
    kuaishou: (url) => parseKuaishou(url),
    xiaohongshu: (url) => parseXiaohongshu(url),
    doubao: (url) => parseDoubao(url),
    jimeng: (url) => parseJimeng(url),
    toutiao: (url) => parseToutiao(url),
    zuiyou: (url) => parseZuiyou(url),
    pixia: (url) => parsePixia(url),
    pigx: (url) => parsePigx(url),
    "doubao-duihua": (url) => parseDoubaoDuihua(url),
    wangyiyun: (url) => parseWangyiyun(url),
};

const CORS_HEADERS = {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "Content-Type",
    "cache-control": "no-cache, no-store, must-revalidate",
    "content-type": "application/json; charset=utf-8",
};

// 原画播放地址模板：传入 vid 拼接后 302 即为原画直链
const ORIGINAL_PLAY_ENDPOINT = "https://aweme.snssdk.com/aweme/v1/play/";
// 批量转换 vid 时的并发数与单次上限（防止超出 Workers 子请求配额，超出的回退拼接地址）
const VID_RESOLVE_CONCURRENCY = 8;
const VID_RESOLVE_MAX_COUNT = 30;

async function handleParse(request, env) {
        const denied = checkAccess(request, env, CORS_HEADERS);
        if (denied) return denied;

        if (request.method === "OPTIONS") {
            return new Response(null, {status: 204, headers: CORS_HEADERS});
        }

        try {
            const input = await getInputUrl(request);
            if (!input) {
                return jsonResponse(400, "请输入抖音链接");
            }

            const result = await parseShareText(input);
            return new Response(JSON.stringify(result), {
                status: result.code >= 500 ? 500 : 200,
                headers: CORS_HEADERS,
            });
        } catch (error) {
            return new Response(
                JSON.stringify(output(500, `服务异常：${safeErrorMessage(error)}`)),
                {
                    status: 500,
                    headers: CORS_HEADERS,
                }
            );
        }
}

async function getInputUrl(request) {
    const url = new URL(request.url);
    const fromQuery = url.searchParams.get("url");
    if (fromQuery && fromQuery.trim()) {
        return fromQuery.trim();
    }

    if (request.method === "POST") {
        const contentType = request.headers.get("content-type") || "";

        if (contentType.includes("application/json")) {
            const body = await request.json().catch(() => null);
            if (body && typeof body.url === "string" && body.url.trim()) {
                return body.url.trim();
            }
        }

        if (
            contentType.includes("application/x-www-form-urlencoded") ||
            contentType.includes("multipart/form-data")
        ) {
            const form = await request.formData().catch(() => null);
            const value = form?.get("url");
            if (typeof value === "string" && value.trim()) {
                return value.trim();
            }
        }

        if (contentType.startsWith("text/plain")) {
            const text = (await request.text().catch(() => "")).trim();
            if (text) {
                return text;
            }
        }
    }

    return "";
}

async function parseShareText(text) {
    const shareUrl = extractFirstUrl(text);
    if (!shareUrl) {
        // 微博老式纯 mid 格式（数字:数字，无 URL 前缀），兼容 api/weibo_v.php
        if (/^\s*\d+:\d+\s*$/.test(text)) {
            try {
                return await parseWeibo(text.trim());
            } catch (error) {
                return output(500, `解析失败：${safeErrorMessage(error)}`);
            }
        }
        return output(400, "未在文本中识别到有效链接");
    }

    // 多平台分派：先按原始 URL 域名判定平台，非抖音交给对应模块。
    // 放在 followRedirectsToPlatform 之前，避免抖音专用的重定向逻辑拦掉其它平台短链。
    const platformKey = detectPlatformKey(shareUrl);
    if (platformKey && platformKey !== "douyin") {
        const parser = PLATFORM_PARSERS[platformKey];
        if (parser) {
            try {
                return await parser(shareUrl);
            } catch (error) {
                return output(500, `解析失败：${safeErrorMessage(error)}`);
            }
        }
    }

    const resolved = await followRedirectsToPlatform(shareUrl);
    if (!resolved) {
        return output(400, "无法解析重定向或链接不属于抖音");
    }

    const resolvedHost = host(resolved);
    if (!resolvedHost || !PLATFORM_HOSTS[resolvedHost]) {
        return output(400, "该链接不是抖音网页链接");
    }

    const realUrl = extractVideoAddress(resolved);
    const awemeId = getVideoId(realUrl);
    if (!awemeId) {
        return output(400, `链接格式错误，无法提取ID。处理后的链接: ${realUrl}`);
    }

    const detailResult = await fetchAwemeDetail(awemeId);
    if (!detailResult.ok) {
        const data = detailResult.reason ? {reason: detailResult.reason} : {};
        return output(500, detailResult.reason ? `请求失败（${detailResult.reason}）` : "请求失败", data);
    }

    const payload = await buildLegacyFormatData(detailResult.detail.aweme_detail, awemeId);
    const ok =
        (payload.type === "video" && payload.url) ||
        ((payload.type === "image" || payload.type === "live") &&
            Array.isArray(payload.images) &&
            payload.images.length > 0);

    if (!ok) {
        return output(404, "解析失败，未找到有效内容", []);
    }

    return output(200, "解析成功", payload);
}

function output(code, msg, data = []) {
    return {code, msg, data};
}

function jsonResponse(code, msg, data = []) {
    return new Response(JSON.stringify(output(code, msg, data)), {
        status: code >= 500 ? 500 : 200,
        headers: CORS_HEADERS,
    });
}

function safeErrorMessage(error) {
    if (error instanceof Error && error.message) {
        return error.message;
    }
    return String(error || "unknown");
}

function extractFirstUrl(text) {
    const match = text.match(
        /\bhttps?:\/\/(?:www\.|[-a-zA-Z0-9.@:%_+~#=]{1,256}\.[a-zA-Z0-9()]{1,6})\b(?:[-a-zA-Z0-9()@:%_+.~#?&/=]*)?/i
    );
    return match ? match[0] : null;
}

async function followRedirectsToPlatform(startUrl, max = 8) {
    let current = startUrl;
    for (let i = 0; i < max; i += 1) {
        const currentHost = host(current);
        if (currentHost && REDIRECT_DONE_HOSTS[currentHost]) {
            return current;
        }

        const next = await requestLocation(current);
        if (!next) {
            break;
        }
        current = next;
    }

    const finalHost = host(current);
    return finalHost && PLATFORM_HOSTS[finalHost] ? current : null;
}

async function requestLocation(url) {
    const response = await fetch(url, {
        method: "GET",
        redirect: "manual",
        headers: {
            "user-agent": DEFAULT_UA,
            accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
            "accept-language": "zh-CN,zh;q=0.9",
        },
    }).catch(() => null);

    if (!response || response.status < 300 || response.status >= 400) {
        return null;
    }

    const location = response.headers.get("location");
    if (!location) {
        return null;
    }

    try {
        return new URL(location, url).toString();
    } catch {
        return null;
    }
}

function buildOriginalPlayUrl(vid, ratio = "default") {
    if (!vid) {
        return null;
    }
    return `${ORIGINAL_PLAY_ENDPOINT}?video_id=${encodeURIComponent(String(vid))}&ratio=${ratio}&line=0`;
}

// 原画核心逻辑：传入视频 vid，请求原画播放端点，302 直出原画 CDN 直链
// 这个破原画接口竟然还有人卖四位数，真是穷疯了
async function resolveOriginalVideoUrl(vid, ratio = "default") {
    const fallbackUrl = buildOriginalPlayUrl(vid, ratio);
    if (!fallbackUrl) {
        return null;
    }

    let current = fallbackUrl;
    try {
        for (let i = 0; i < 3; i += 1) {
            const next = await requestLocation(current);
            if (!next) {
                break;
            }
            current = next;
        }
    } catch {
        return fallbackUrl;
    }

    return current === fallbackUrl ? fallbackUrl : toHttps(current) || fallbackUrl;
}

// 从 video 信息中提取 vid（优先 play_addr.uri，兼容 playAddr[0].uri 与 video.uri）
function extractVidFromVideoInfo(videoInfo) {
    if (!isObject(videoInfo)) {
        return null;
    }
    if (isObject(videoInfo.play_addr) && videoInfo.play_addr.uri) {
        return String(videoInfo.play_addr.uri);
    }
    if (Array.isArray(videoInfo.playAddr) && isObject(videoInfo.playAddr[0]) && videoInfo.playAddr[0].uri) {
        return String(videoInfo.playAddr[0].uri);
    }
    if (typeof videoInfo.uri === "string" && videoInfo.uri) {
        return videoInfo.uri;
    }
    return null;
}

// 批量转换 vid：去重 + 缓存 + 并发控制 + 数量上限，超出上限的 vid 不在结果中（由调用方回退拼接地址）
async function resolveVidBatch(vidList) {
    const uniqueVids = [...new Set(vidList.filter(Boolean))];
    const limitedVids = uniqueVids.slice(0, VID_RESOLVE_MAX_COUNT);
    const cache = new Map();
    if (!limitedVids.length) {
        return cache;
    }

    let index = 0;
    const workers = Array.from(
        {length: Math.min(VID_RESOLVE_CONCURRENCY, limitedVids.length)},
        async () => {
            while (index < limitedVids.length) {
                const vid = limitedVids[index];
                index += 1;
                cache.set(vid, await resolveOriginalVideoUrl(vid));
            }
        }
    );
    await Promise.all(workers);
    return cache;
}

function extractVideoAddress(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        return url;
    }

    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    const normalized = `${parsed.protocol}//${parsed.host}${cleanPath}`;

    if (
        parsed.host === "www.douyin.com" ||
        parsed.host === "www.iesdouyin.com"
    ) {
        const modalId = parsed.searchParams.get("modal_id");
        if (modalId) {
            return `${normalized}?modal_id=${encodeURIComponent(modalId)}`;
        }
    }

    return normalized;
}

function getVideoId(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        return null;
    }

    for (const key of ["vid", "id", "modal_id", "v", "s", "pid"]) {
        const value = parsed.searchParams.get(key);
        if (value) {
            return value;
        }
    }

    const parts = parsed.pathname.split("/").filter(Boolean);
    let last = parts[parts.length - 1];
    if (!last) {
        return null;
    }
    if (last.endsWith(".html")) {
        last = last.slice(0, -5);
    }
    return last || null;
}

async function fetchAwemeDetail(awemeId) {
    // 游客 Cookie 签名详情接口：www.douyin.com/aweme/v1/web/aweme/detail/。
    // signedGet 内部用游客 seed（ttwid/UIFID_TEMP）组 Cookie、a_bogus + secsdk 签名，
    // 失败自动切换下一个 seed 重试。视频返回 play_addr.uri + bit_rate，图集返回
    // images[].url_list（原图），实况另含 images[].video，三种类型通用。
    if (typeof awemeId !== "string" || !/^[1-9][0-9]{15,19}$/.test(awemeId)) {
        return {ok: false, reason: "请输入作品 aweme_id，而不是合集 mix_id"};
    }
    try {
        const json = await signedGet("/aweme/v1/web/aweme/detail/", {
            fields: [
                ["aweme_id", awemeId],
                ["request_source", "600"],
                ["origin_type", "video_page"],
            ],
            referer: `${DY_WWW}/video/${awemeId}`,
        });
        const detail = json && json.aweme_detail;
        if (!detail || typeof detail !== "object" || Array.isArray(detail)) {
            const reason = json && json.status_code === 5
                ? "作品不存在、已删除或暂不可见"
                : "详情接口未返回 aweme_detail（不能据此断言作品已删除）";
            return {ok: false, reason};
        }
        if (String(detail.aweme_id || "") !== awemeId) {
            return {ok: false, reason: "详情接口返回的作品 ID 不匹配"};
        }
        // 保留完整上游对象，继续交给原有媒体选取/格式化流程；此处不裁剪图文和实况。
        return {ok: true, detail: json};
    } catch (error) {
        return {ok: false, reason: `详情请求失败：${safeErrorMessage(error)}`};
    }
}

async function buildLegacyFormatData(detail, fallbackVideoId) {
    const title = stringValue(detail?.desc);

    const authorArr = isObject(detail?.author) ? detail.author : {};
    const avatarThumb = isObject(authorArr.avatar_thumb) ? authorArr.avatar_thumb : {};
    const avatars = Array.isArray(avatarThumb.url_list) ? avatarThumb.url_list : [];
    const author = {
        name: stringValue(authorArr.nickname),
        id: stringValue(authorArr.uid || authorArr.unique_id || authorArr.short_id),
        avatar: stringValue(avatars[0]),
    };

    const music = isObject(detail?.music) ? detail.music : {};
    const musicPlay = isObject(music.play_url) ? music.play_url : {};
    const musicCoverSource = isObject(music.cover_thumb)
        ? music.cover_thumb
        : isObject(music.cover_thumb_medium)
            ? music.cover_thumb_medium
            : {};
    const musicOut = {
        title: stringValue(music.title || music.music_name),
        author: stringValue(music.author || music.owner_nickname),
        url: toHttps(stringValue(Array.isArray(musicPlay.url_list) ? musicPlay.url_list[0] : "")) || "",
        cover:
            toHttps(
                stringValue(
                    Array.isArray(musicCoverSource.url_list) ? musicCoverSource.url_list[0] : ""
                )
            ) || "",
    };

    const video = isObject(detail?.video) ? detail.video : null;
    // 契约要求秒：抖音原始 duration 为毫秒，>=1000 视为毫秒归一为秒
    let duration = video && Number.isFinite(Number(video.duration))
        ? Number(video.duration)
        : null;
    if (duration !== null && duration >= 1000) {
        duration = Math.round(duration / 1000 * 100) / 100;
    }

    const createTime = normalizeCreateTime(detail?.create_time ?? detail?.createTime);

    const result = {
        type: "unknown",
        title,
        desc: title,
        author,
        cover: "",
        url: null,
        quality: "",
        duration,
        size: 0,
        size_label: "",
        create_time: createTime,
        publish_time: formatPublishTime(createTime),
        video_backup: [],
        images: [],
        live_photo: [],
        music: musicOut,
        extra: {},
    };

    let images = Array.isArray(detail?.images) ? detail.images : [];
    if (!images.length && Array.isArray(detail?.image_list)) {
        images = detail.image_list;
    }

    if (images.length) {
        result.type = "image";
        const liveCandidates = [];
        for (const img of images) {
            if (!isObject(img)) {
                continue;
            }

            const imgUrl = pickImageListItemUrl(img);
            if (imgUrl) {
                result.images.push(imgUrl);
            }

            const videoInfo = isObject(img.video) ? img.video : {};
            let liveVideoUrl = extractLivePhotoVideoUrl(videoInfo);
            if (liveVideoUrl) {
                liveVideoUrl = toHttps(liveVideoUrl.replace(/playwm/g, "play")) || "";
            }
            if (imgUrl && liveVideoUrl) {
                liveCandidates.push({
                    image: imgUrl,
                    fallbackUrl: liveVideoUrl,
                    vid: extractVidFromVideoInfo(videoInfo),
                });
            }
        }

        // 多视频 vid 全部转 302 后的原画直链，拿不到的回退原地址
        const vidMap = await resolveVidBatch(liveCandidates.map((item) => item.vid));
        for (const item of liveCandidates) {
            const resolved = item.vid ? vidMap.get(item.vid) : null;
            result.live_photo.push({image: item.image, video: ensureVideoMimeType(resolved || item.fallbackUrl)});
        }

        if (result.live_photo.length) {
            result.type = "live";
        }
    } else {
        result.type = "video";
        const videoInfo = extractHighestQualityVideo(detail);

        let playUri = extractVidFromVideoInfo(video);
        let main = videoInfo.url;
        if (main) {
            main = toHttps(main.replace(/playwm/g, "play"));
        }

        // 原画优先：拿 vid 302 后的原画直链作为主地址；失败则回退原来的 main
        const resolvedOriginal = await resolveOriginalVideoUrl(playUri);
        if (resolvedOriginal) {
            if (main && main !== resolvedOriginal) {
                videoInfo.backup.unshift(main);
            }
            main = resolvedOriginal;
            // 只要主链接是原画 302 出来的，画质统一标 original
            result.quality = "original";
        } else if (videoInfo.gearName) {
            result.quality = videoInfo.gearName;
        }

        // 补齐 mime_type=video_mp4；主地址先归一，保证下面去重比较口径一致
        main = ensureVideoMimeType(main);

        if (main) {
            result.url = main;
            result.size = await probeVideoSize(main);
            result.size_label = formatSizeLabel(result.size);
        }

        const backups = [];
        for (const candidate of videoInfo.backup) {
            const converted = ensureVideoMimeType(toHttps(candidate.replace(/playwm/g, "play")));
            if (converted && converted !== result.url && !backups.includes(converted)) {
                backups.push(converted);
            }
        }
        result.video_backup = backups;

        result.video_id = playUri || fallbackVideoId;
    }

    const cover = pickCover(detail);
    result.cover = cover ? toHttps(cover) || "" : "";

    return result;
}

function pickImageListItemUrl(img) {
    let raw = "";
    if (Array.isArray(img.urlList) && typeof img.urlList[0] === "string") {
        raw = img.urlList[0];
    } else if (Array.isArray(img.url_list) && typeof img.url_list[0] === "string") {
        raw = img.url_list[0];
    } else if (Array.isArray(img.url_list) && img.url_list.length) {
        const last = img.url_list[img.url_list.length - 1];
        raw = typeof last === "string" ? last : "";
    }

    return raw ? toHttps(raw) : null;
}

function extractLivePhotoVideoUrl(videoInfo) {
    let liveVideoUrl = null;
    let v26Candidate = null;

    if (Array.isArray(videoInfo.playAddr)) {
        for (const addr of videoInfo.playAddr) {
            if (!isObject(addr) || typeof addr.src !== "string") {
                continue;
            }
            if (addr.src.includes("v3-web")) {
                liveVideoUrl = addr.src;
                break;
            }
            if (!v26Candidate && addr.src.includes("v26-web")) {
                v26Candidate = addr.src;
            }
        }

        if (!liveVideoUrl && v26Candidate) {
            liveVideoUrl = v26Candidate.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com");
        }

        if (!liveVideoUrl) {
            if (isObject(videoInfo.playAddr[1]) && typeof videoInfo.playAddr[1].src === "string") {
                liveVideoUrl = videoInfo.playAddr[1].src;
            } else if (isObject(videoInfo.playAddr[0]) && typeof videoInfo.playAddr[0].src === "string") {
                liveVideoUrl = videoInfo.playAddr[0].src;
            }
        }
    }

    if (!liveVideoUrl && isObject(videoInfo.play_addr) && Array.isArray(videoInfo.play_addr.url_list)) {
        let v26 = null;
        for (const candidate of videoInfo.play_addr.url_list) {
            if (typeof candidate !== "string") {
                continue;
            }
            if (candidate.includes("v3-web")) {
                liveVideoUrl = candidate;
                break;
            }
            if (!v26 && candidate.includes("v26-web")) {
                v26 = candidate;
            }
        }

        if (!liveVideoUrl && v26) {
            liveVideoUrl = v26.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com");
        }

        if (!liveVideoUrl) {
            if (typeof videoInfo.play_addr.url_list[1] === "string") {
                liveVideoUrl = videoInfo.play_addr.url_list[1];
            } else if (typeof videoInfo.play_addr.url_list[0] === "string") {
                liveVideoUrl = videoInfo.play_addr.url_list[0];
            }
        }
    }

    if (!liveVideoUrl && typeof videoInfo.playApi === "string" && videoInfo.playApi) {
        liveVideoUrl = videoInfo.playApi;
    }

    return liveVideoUrl || null;
}

function collectPlayUrlCandidatesFromBitRateItem(rateItem) {
    const candidates = [];

    if (Array.isArray(rateItem.playAddr)) {
        for (const item of rateItem.playAddr) {
            if (isObject(item) && typeof item.src === "string" && item.src) {
                candidates.push(item.src);
            }
        }
    }

    if (!candidates.length && isObject(rateItem.play_addr) && Array.isArray(rateItem.play_addr.url_list)) {
        for (const item of rateItem.play_addr.url_list) {
            if (typeof item === "string" && item) {
                candidates.push(item);
            }
        }
    }

    return candidates;
}

function extractHighestQualityVideo(detail) {
    const video = isObject(detail?.video) ? detail.video : {};
    let bitRateList = null;

    if (Array.isArray(video.bitRateList) && video.bitRateList.length) {
        bitRateList = [...video.bitRateList];
    } else if (Array.isArray(video.bit_rate) && video.bit_rate.length) {
        bitRateList = [...video.bit_rate];
    }

    let url = null;
    let gearName = "";
    const backup = [];

    if (bitRateList) {
        bitRateList.sort((a, b) => {
            const ba = isObject(a) ? Number(a.bitRate || a.bit_rate || 0) : 0;
            const bb = isObject(b) ? Number(b.bitRate || b.bit_rate || 0) : 0;
            return bb - ba;
        });

        for (const rateItem of bitRateList) {
            if (!isObject(rateItem)) {
                continue;
            }

            const candidates = collectPlayUrlCandidatesFromBitRateItem(rateItem);
            if (!candidates.length) {
                continue;
            }

            let v3Link = null;
            let v26Link = null;
            for (const candidate of candidates) {
                if (candidate.includes("v3-web")) {
                    v3Link = candidate;
                    break;
                }
                if (!v26Link && candidate.includes("v26-web")) {
                    v26Link = candidate;
                }
            }

            const currentBestUrl = v3Link
                ? v3Link
                : v26Link
                    ? v26Link.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com")
                    : candidates[0];

            if (!url) {
                url = currentBestUrl;
                gearName = stringValue(rateItem.gearName || rateItem.gear_name || "");
            }

            for (let candidate of candidates) {
                if (candidate.includes("v26-web")) {
                    candidate = candidate.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com");
                }
                if (candidate !== url && !backup.includes(candidate)) {
                    backup.push(candidate);
                }
            }

            if (url && backup.length) {
                break;
            }
        }
    }

    if (!url) {
        let uri = stringValue(video.uri);
        if (!uri && isObject(video.play_addr) && video.play_addr.uri) {
            uri = String(video.play_addr.uri);
        }

        let playApi =
            typeof video.playApi === "string" && video.playApi
                ? video.playApi
                : isObject(video.play_addr) && Array.isArray(video.play_addr.url_list) && typeof video.play_addr.url_list[0] === "string"
                    ? video.play_addr.url_list[0]
                    : "";

        if (playApi) {
            url = playApi.replace(/playwm/g, "play");
        } else if (uri) {
            // 原画兜底地址：buildLegacyFormatData 会用 vid 走 resolveOriginalVideoUrl 做 302 解析，失败回退此地址
            url = buildOriginalPlayUrl(uri);
        }

        const urlList = isObject(video.play_addr) && Array.isArray(video.play_addr.url_list)
            ? video.play_addr.url_list
            : [];
        if (urlList.length > 1) {
            urlList.forEach((link, index) => {
                if (index === 0 || typeof link !== "string") {
                    return;
                }
                const converted = link.replace(/playwm/g, "play");
                if (converted && converted !== url && !backup.includes(converted)) {
                    backup.push(converted);
                }
            });
        }
    }

    return {url, backup, gearName};
}

// 统一响应契约辅助：1024 进制 B/KB/MB/GB/TB，最多两位小数且不保留尾部 0
function formatSizeLabel(bytes) {
    const size = Number(bytes);
    if (!Number.isFinite(size) || size <= 0) {
        return "";
    }
    const units = ["B", "KB", "MB", "GB", "TB"];
    let value = size;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit += 1;
    }
    if (unit === 0) {
        return `${Math.round(value)}B`;
    }
    const label = value.toFixed(2).replace(/\.?0+$/, "");
    return `${label}${units[unit]}`;
}

// 发布时间归一化：秒级直用，毫秒级（>=1e12）除一次 1000，非法/超范围归 0
function normalizeCreateTime(value) {
    let ts = Number(value);
    if (!Number.isFinite(ts) || ts <= 0) {
        return 0;
    }
    if (ts >= 1000000000000) {
        ts = Math.floor(ts / 1000);
    } else {
        ts = Math.floor(ts);
    }
    if (ts < 1000000000 || ts > 4102444800) {
        return 0;
    }
    return ts;
}

// 固定东八区格式化为 YYYY-MM-DD HH:mm:ss，未知返回空串
function formatPublishTime(createTime) {
    if (!createTime) {
        return "";
    }
    try {
        const formatter = new Intl.DateTimeFormat("zh-CN", {
            timeZone: "Asia/Shanghai",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
        });
        const parts = formatter.formatToParts(new Date(createTime * 1000));
        const get = (type) => (parts.find((p) => p.type === type) || {}).value || "";
        return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
    } catch {
        return "";
    }
}

// 有界探测主视频真实字节大小：单次 HEAD、不下载正文，拿不到一律 0（契约允许未知）
async function probeVideoSize(url) {
    if (!url) {
        return 0;
    }
    try {
        const response = await fetch(url, {
            method: "HEAD",
            headers: {"user-agent": DEFAULT_UA},
        });
        if (!response.ok) {
            return 0;
        }
        const contentType = (response.headers.get("content-type") || "").toLowerCase();
        if (!contentType.includes("video") && !contentType.includes("octet-stream")) {
            return 0;
        }
        const length = Number(response.headers.get("content-length"));
        return Number.isFinite(length) && length > 0 ? Math.floor(length) : 0;
    } catch {
        return 0;
    }
}

function pickCover(detail) {
    const video = isObject(detail?.video) ? detail.video : null;

    if (video) {
        if (Array.isArray(video.originCover?.urlList) && video.originCover.urlList[0]) {
            return String(video.originCover.urlList[0]);
        }
        if (Array.isArray(video.origin_cover?.url_list) && video.origin_cover.url_list[0]) {
            return String(video.origin_cover.url_list[0]);
        }
        if (typeof video.originCover === "string") {
            return video.originCover;
        }
        if (Array.isArray(video.originCoverUrlList) && video.originCoverUrlList[0]) {
            return String(video.originCoverUrlList[0]);
        }

        if (isObject(video.cover)) {
            const line = video.cover.urlList?.[0] || video.cover.url_list?.[0] || "";
            if (typeof line === "string" && line) {
                return line;
            }
        }

        if (typeof video.cover === "string") {
            return video.cover;
        }
    }

    if (Array.isArray(detail?.cover?.url_list) && detail.cover.url_list[0]) {
        return String(detail.cover.url_list[0]);
    }

    if (video) {
        if (Array.isArray(video.dynamicCover?.urlList) && video.dynamicCover.urlList[0]) {
            return String(video.dynamicCover.urlList[0]);
        }
        if (Array.isArray(video.dynamic_cover?.url_list) && video.dynamic_cover.url_list[0]) {
            return String(video.dynamic_cover.url_list[0]);
        }
    }

    if (detail?.videoInfoRes?.item_list?.[0]?.video?.cover?.url_list?.[0]) {
        return String(detail.videoInfoRes.item_list[0].video.cover.url_list[0]);
    }

    let images = Array.isArray(detail?.images) ? detail.images : [];
    if (!images.length && Array.isArray(detail?.image_list)) {
        images = detail.image_list;
    }
    if (images.length && isObject(images[0]) && Array.isArray(images[0].url_list) && images[0].url_list[0]) {
        return String(images[0].url_list[0]);
    }

    return null;
}

function toHttps(url) {
    if (!url) {
        return null;
    }
    return url.startsWith("http://") ? `https://${url.slice(7)}` : url;
}

function host(url) {
    try {
        return new URL(url).host.toLowerCase();
    } catch {
        return null;
    }
}

function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value) {
    return typeof value === "string" ? value : value == null ? "" : String(value);
}

// 补齐视频直链的 mime_type=video_mp4（抖音 CDN 约定参数）：已存在该参数则原样返回。
// 只对 http(s) 地址生效；只做字符串追加，不用 URL 对象重写查询串——
// 抖音 CDN 直链带签名参数，重写会改变参数顺序与编码，可能破坏签名。
function ensureVideoMimeType(url) {
    const value = stringValue(url);
    if (!value || !/^https?:\/\//i.test(value)) {
        return value;
    }

    // fragment 不参与查询串判断，追加时要放在 fragment 之前
    const hashIndex = value.indexOf("#");
    const base = hashIndex === -1 ? value : value.slice(0, hashIndex);
    const fragment = hashIndex === -1 ? "" : value.slice(hashIndex);

    const questionIndex = base.indexOf("?");
    if (questionIndex !== -1) {
        for (const pair of base.slice(questionIndex + 1).split("&")) {
            if (safeDecode(pair.split("=")[0]) === "mime_type") {
                return value;
            }
        }
        return `${base}&mime_type=video_mp4${fragment}`;
    }

    return `${base}?mime_type=video_mp4${fragment}`;
}

function safeDecode(value) {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

/**
 * 抖音用户主页解析入口（需登录 Cookie）。暴露 handleUser(request, env)。
 * 由 build.py 内联进独立 IIFE；与 PARSE_BUNDLE 同作用域（helper、签名库、平台模块可见）。
 */

async function handleUser(request, env) {
    const runtimeEnv = env || {};
    const denied = checkAccess(request, env, CORS_HEADERS);
    if (denied) return denied;

    if (request.method === "OPTIONS") {
        return new Response(null, {status: 204, headers: CORS_HEADERS});
    }

    // 服务端 key 校验：/api/user 可借登录 Cookie 抓取任意用户主页，属敏感接口。
    // 未配置 USER_API_KEY 时禁用接口（fail-closed）；配置后请求须带匹配的 X-API-Key。
    // OPTIONS 预检已在上面放行，不参与 key 校验，避免浏览器跨域预检被挡。
    const apiKey = String(runtimeEnv.USER_API_KEY || "");
    if (!apiKey) {
        return jsonResponse(503, "接口未启用：请配置 USER_API_KEY");
    }
    const suppliedKey = request.headers.get("x-api-key") || "";
    if (suppliedKey !== apiKey) {
        return jsonResponse(401, "API Key 无效或缺失");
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

return handleUser;
})();

const handleComment = (() => {
/**
 * 抖音游客 Cookie 罐（平台无关，由 build.py 内联进解析入口）。
 *
 * 每个 seed 来自一次干净浏览器无登录访问（见 scripts/mint-seeds.mjs），
 * 是匿名会话凭证而非账号密码。ttwid / UIFID_TEMP 有效期约一年。
 *
 * 本文件由 scripts/mint-seeds.mjs 覆写，并由 .github/workflows/refresh-seeds.yml
 * 定时（每周）自动刷新、提交并重新部署三个平台。请勿手工改动字段结构。
 */
const SEEDS = [
  {
    "id": "seed0",
    "ttwid": "1%7C2OFaXZuX0-r0BNPaNAJkDv5rf7bMlUUNchncxwdIAW8%7C1797234625%7Cdbb6bcf15df8d58b2d6dac1f4a83af14de745190cdb29d078cc87020fd23020f",
    "uifid": "599531c2d0c6d0ef0aa9c3ee38b4d46f988bdec21e42bd2919803ff63c227dd14f238b2ea8b190145a4afc8534241c1e927b3ac679bb892f1f851ead698be8c187f7798dd4b756b973e973feccc02a4d",
    "svwebid": "verify_mxmz3a13_KMk90ZUG_JvSV_4drw_9tj4_fEymz62yIJlx",
    "webid": "7719063868744926746",
    "created": 1797234627
  },
  {
    "id": "seed1",
    "ttwid": "1%7CBrRCIfrA_00-p2fggILt9Srfnuycn0dSXiqGWb3nA28%7C1797234631%7C507774757d85163a09632b9868235d9fa542fd333ade0f621f2007a49dba15a2",
    "uifid": "599531c2d0c6d0ef0aa9c3ee38b4d46f988bdec21e42bd2919803ff63c227dd14f238b2ea8b190145a4afc8534241c1e5a0f19372804fdc2fcea3897dc8127054b8b627604948ac99c6a71a848f5d964",
    "svwebid": "verify_mxmz3fkh_GjeE7ZzQ_KAQO_4CFP_9GX8_1YxDPeoapANj",
    "webid": "7719063903364515378",
    "created": 1797234633
  },
  {
    "id": "seed2",
    "ttwid": "1%7CnnAgKeuolgo6IBzj3nehBD6R_FUxtfSk8cNFqe5AJ9s%7C1797234638%7C1ce9681b04ebb4f96eaebaf733a24eeaa720133b02f6e463d524b0709a7ed7ec",
    "uifid": "599531c2d0c6d0ef0aa9c3ee38b4d46f988bdec21e42bd2919803ff63c227dd14f238b2ea8b190145a4afc8534241c1e5a0f19372804fdc2fcea3897dc812705e33df3e84ada0e463df21494651627ac",
    "svwebid": "verify_mxmz3kcg_yP4GAZ4F_WDBU_4koz_ABeq_pR3d9faIgo7E",
    "webid": "7719063903758730767",
    "created": 1797234639
  }
];

/** 与游客 Cookie 配套的浏览器指纹，签名参数与 a_bogus 全部据此生成。 */
const DEVICE = {
  "ua": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36",
  "screen": [1920, 1080, 1920, 1040],
  "window": [1920, 1040, 1920, 953],
  "hardware_concurrency": 16,
  "device_memory": 16,
  "platform": "Win32",
  "browser": "Chrome",
  "browser_version": "150.0.0.0"
};

/**
 * 抖音 www 接口签名库（平台无关，由 build.py 内联进解析入口）。
 * 源自 douyin-tool-cloudflare 的 src/lib/{sm3,md5,abogus,secsdk,device}.js 与 douyin.js 的 signedGet 切片。
 * 全部为纯 JS + Web 标准 API（TextEncoder / Uint8Array / BigInt / crypto.getRandomValues），
 * Cloudflare Workers / Pages 与 EdgeOne Workers / Pages 均可运行，无 Node 专用 API、无外部依赖。
 *
 * 文件内容被 build.py 与 seeds.js / access.js / parser.js 拼进同一个 IIFE 作用域，
 * 因此这里的函数都是普通声明（无 import / export），且符号不与 parser.js 冲突。
 */

/* ------------------------------------------------------------------ */
/* SM3（GB/T 32905-2016）：a_bogus 摘要                                */
/* ------------------------------------------------------------------ */
const SM3_IV = new Uint32Array([
  0x7380166f, 0x4914b2b9, 0x172442d7, 0xda8a0600,
  0xa96f30bc, 0x163138aa, 0xe38dee4d, 0xb0fb0e4e,
]);

const rotl = (x, n) => {
  n &= 31;
  return ((x << n) | (x >>> (32 - n))) >>> 0;
};
const p0 = (x) => (x ^ rotl(x, 9) ^ rotl(x, 17)) >>> 0;
const p1 = (x) => (x ^ rotl(x, 15) ^ rotl(x, 23)) >>> 0;
const sm3ff = (x, y, z, j) => (j < 16 ? (x ^ y ^ z) : ((x & y) | (x & z) | (y & z))) >>> 0;
const sm3gg = (x, y, z, j) => (j < 16 ? (x ^ y ^ z) : ((x & y) | (~x & z))) >>> 0;
const sm3tj = (j) => (j < 16 ? 0x79cc4519 : 0x7a879d8a);

function sm3Compress(v, block, offset) {
  const w = new Uint32Array(68);
  for (let i = 0; i < 16; i++) {
    w[i] = (block[offset + i * 4] << 24) |
      (block[offset + i * 4 + 1] << 16) |
      (block[offset + i * 4 + 2] << 8) |
      block[offset + i * 4 + 3];
  }
  for (let j = 16; j < 68; j++) {
    w[j] = (p1((w[j - 16] ^ w[j - 9] ^ rotl(w[j - 3], 15)) >>> 0) ^
      rotl(w[j - 13], 7) ^ w[j - 6]) >>> 0;
  }
  const w1 = new Uint32Array(64);
  for (let j = 0; j < 64; j++) w1[j] = (w[j] ^ w[j + 4]) >>> 0;

  let a = v[0], b = v[1], c = v[2], d = v[3];
  let e = v[4], f = v[5], g = v[6], h = v[7];
  for (let j = 0; j < 64; j++) {
    const ss1 = rotl((rotl(a, 12) + e + rotl(sm3tj(j), j)) >>> 0, 7);
    const ss2 = (ss1 ^ rotl(a, 12)) >>> 0;
    const tt1 = (sm3ff(a, b, c, j) + d + ss2 + w1[j]) >>> 0;
    const tt2 = (sm3gg(e, f, g, j) + h + ss1 + w[j]) >>> 0;
    d = c;
    c = rotl(b, 9);
    b = a;
    a = tt1;
    h = g;
    g = rotl(f, 19);
    f = e;
    e = p0(tt2);
  }
  v[0] = (v[0] ^ a) >>> 0;
  v[1] = (v[1] ^ b) >>> 0;
  v[2] = (v[2] ^ c) >>> 0;
  v[3] = (v[3] ^ d) >>> 0;
  v[4] = (v[4] ^ e) >>> 0;
  v[5] = (v[5] ^ f) >>> 0;
  v[6] = (v[6] ^ g) >>> 0;
  v[7] = (v[7] ^ h) >>> 0;
}

function sm3(data) {
  const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  const len = bytes.length;
  const pad = (56 - ((len + 1) % 64) + 64) % 64;
  const total = len + 1 + pad + 8;
  const buf = new Uint8Array(total);
  buf.set(bytes, 0);
  buf[len] = 0x80;
  const bits = BigInt(len) * 8n;
  for (let i = 0; i < 8; i++) {
    buf[total - 8 + i] = Number((bits >> BigInt(8 * (7 - i))) & 0xffn);
  }
  const v = new Uint32Array(SM3_IV);
  for (let off = 0; off < total; off += 64) sm3Compress(v, buf, off);
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    const x = v[i];
    out[i * 4] = (x >>> 24) & 255;
    out[i * 4 + 1] = (x >>> 16) & 255;
    out[i * 4 + 2] = (x >>> 8) & 255;
    out[i * 4 + 3] = x & 255;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* MD5：x-secsdk-web-signature（Web Crypto 无 MD5，手写 RFC 1321）     */
/* ------------------------------------------------------------------ */
const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];
const MD5_K = new Uint32Array(64);
for (let i = 0; i < 64; i++) MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
const MD5_ROLES = [
  ['a', 'b', 'c', 'd'],
  ['d', 'a', 'b', 'c'],
  ['c', 'd', 'a', 'b'],
  ['b', 'c', 'd', 'a'],
];

function md5(data) {
  const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  const len = bytes.length;
  const pad = (56 - ((len + 1) % 64) + 64) % 64;
  const total = len + 1 + pad + 8;
  const buf = new Uint8Array(total);
  buf.set(bytes, 0);
  buf[len] = 0x80;
  const bits = BigInt(len) * 8n;
  for (let i = 0; i < 8; i++) {
    buf[total - 8 + i] = Number((bits >> BigInt(8 * i)) & 0xffn);
  }

  const state = {a: 0x67452301, b: 0xefcdab89, c: 0x98badcfe, d: 0x10325476};
  const M = new Uint32Array(16);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) {
      M[i] = (buf[off + i * 4] |
        (buf[off + i * 4 + 1] << 8) |
        (buf[off + i * 4 + 2] << 16) |
        (buf[off + i * 4 + 3] << 24)) >>> 0;
    }
    const init = {a: state.a, b: state.b, c: state.c, d: state.d};
    for (let i = 0; i < 64; i++) {
      const [t, x, y, z] = MD5_ROLES[i % 4];
      const X = state[x], Y = state[y], Z = state[z];
      let f, g;
      if (i < 16) { f = (X & Y) | (~X & Z); g = i; }
      else if (i < 32) { f = (Z & X) | (~Z & Y); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = X ^ Y ^ Z; g = (3 * i + 5) % 16; }
      else { f = Y ^ (X | ~Z); g = (7 * i) % 16; }
      state[t] = (X + rotl((state[t] + (f >>> 0) + MD5_K[i] + M[g]) >>> 0, MD5_S[i])) >>> 0;
    }
    state.a = (init.a + state.a) >>> 0;
    state.b = (init.b + state.b) >>> 0;
    state.c = (init.c + state.c) >>> 0;
    state.d = (init.d + state.d) >>> 0;
  }
  const out = new Uint8Array(16);
  [state.a, state.b, state.c, state.d].forEach((x, i) => {
    out[i * 4] = x & 255;
    out[i * 4 + 1] = (x >>> 8) & 255;
    out[i * 4 + 2] = (x >>> 16) & 255;
    out[i * 4 + 3] = (x >>> 24) & 255;
  });
  return out;
}
const md5Hex = (data) => [...md5(data)].map((b) => b.toString(16).padStart(2, "0")).join("");

/* ------------------------------------------------------------------ */
/* a_bogus 生成器                                                      */
/* ------------------------------------------------------------------ */
const AB_SALT = "dhzx";
const AB_EPOCH = 1721836800000;
const AB_RC4_KEY = 211;
const AB_BROWSER_OFFSET = {Chrome: 0, Firefox: 40, Safari: 81, Edge: 125, Huawei: 170};
const AB_ALPHABET_UA = "ckdp1h4ZKsUB80/Mfvw36XIgR25+WQAlEi7NLboqYTOPuzmFjJnryx9HVGDaStCe";
const AB_ALPHABET_OUT = "Dkdpgh2ZmsQB80/MfvV36XI1R45-WUAlEixNLwoqYTOPuzKFjJnry79HbGcaStCe";
const AB_CHECK_FIELDS = [
  24, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 38, 39, 40, 41, 42, 43,
  44, 45, 46, 47, 48, 49, 51, 52, 53, 55, 56, 57, 59, 60, 61, 62, 63, 64,
  65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 79, 80, 84, 85,
];
const AB_OUTPUT_FIELDS = [
  34, 44, 56, 61, 73, 29, 70, 45, 35, 49, 38, 66, 51, 68, 28, 48, 64, 47,
  30, 71, 26, 55, 31, 69, 59, 40, 62, 63, 27, 72, 41, 74, 57, 52, 42, 39,
  33, 67, 53, 43, 65, 46, 36, 24, 60, 32, 79, 80, 84, 85,
];
const AB_HOSTS = {
  "www.douyin.com": {sdk_version: 1, sdk_minor: 8, l40: 132, l41: 1, l42: 1, aid: 6383, page_id: 11881},
};
const AB_TE = new TextEncoder();

/** RFC3986, same as Python urllib.parse.quote(value, safe=''). */
function encodeStrict(value) {
  return encodeURIComponent(String(value)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}
/** Python quote(value, safe="!*'()") — used by secsdk canonicalization. */
function encodeLoose(value) {
  return encodeURIComponent(String(value));
}

function abB64(data, alphabet) {
  let out = "";
  for (let i = 0; i < data.length; i += 3) {
    const chunk = [data[i], data[i + 1] ?? 0, data[i + 2] ?? 0];
    const n = Math.min(3, data.length - i);
    const v = (chunk[0] << 16) | (chunk[1] << 8) | chunk[2];
    const idx = [(v >>> 18) & 63, (v >>> 12) & 63, (v >>> 6) & 63, v & 63];
    if (n === 1) out += alphabet[idx[0]] + alphabet[idx[1]] + "==";
    else if (n === 2) out += alphabet[idx[0]] + alphabet[idx[1]] + alphabet[idx[2]] + "=";
    else out += alphabet[idx[0]] + alphabet[idx[1]] + alphabet[idx[2]] + alphabet[idx[3]];
  }
  return out;
}

function abRc4(key, data) {
  const box = new Uint8Array(256);
  for (let i = 0; i < 256; i++) box[i] = 255 - i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j * box[i] + j + key[i % key.length]) % 256;
    const t = box[i]; box[i] = box[j]; box[j] = t;
  }
  const out = [];
  let i = 0; j = 0;
  for (const b of data) {
    i = (i + 1) % 256;
    j = (j + box[i]) % 256;
    const t = box[i]; box[i] = box[j]; box[j] = t;
    out.push(b ^ box[(box[i] + box[j]) % 256]);
  }
  return out;
}

const abLe = (value, count) => {
  const out = [];
  for (let i = 0; i < count; i++) out.push(Math.floor(value / 2 ** (8 * i)) & 255);
  return out;
};
const abToInt32 = (value) => {
  value &= 0xffffffff;
  return value >= 0x80000000 ? value - 0x100000000 : value;
};
function abEscapeByte(digest, idx, reserved, fallback, force) {
  let value = idx < digest.length ? digest[idx] : fallback;
  while (value === reserved) {
    idx++;
    value = idx < digest.length ? digest[idx] : fallback;
  }
  return force ? reserved : value;
}
function abBlend(c0, c1, r0, r1) {
  return [(r0 & 170) | (c0 & 85), (r0 & 85) | (c0 & 170), (r1 & 170) | (c1 & 85), (r1 & 85) | (c1 & 170)];
}
function abExpand(arr, rng) {
  const out = [];
  let i = 0;
  const n = arr.length;
  while (i < n) {
    if (i + 2 < n) {
      const r = Math.floor(rng() * 1000) & 255;
      out.push(
        (r & 145) | (arr[i] & 110),
        (r & 66) | (arr[i + 1] & 189),
        (r & 44) | (arr[i + 2] & 211),
        (arr[i] & 145) | (arr[i + 1] & 66) | (arr[i + 2] & 44),
      );
    } else {
      out.push(arr[i]);
      if (i + 1 < n && arr[i + 1]) out.push(arr[i + 1]);
    }
    i += 3;
  }
  return out;
}
const abCounterBucket = (counter) => (counter > 10745 ? 3 : counter > 1283 ? 4 : counter > 139 ? 5 : 6);
function abRandomCheck(rng, flags) {
  if (flags & 64) {
    const r = Math.floor(rng() * 109);
    return r + 110 + (r % 2);
  }
  const r = Math.floor(rng() * 240);
  return r > 109 ? r + (r % 2) + 1 : r;
}
const abPermissionBits = (rng) => (Math.floor(rng() * 255) & 77) | 2 | 16 | 32 | 128;
const abBrowserOffset = (rng, browser) => Math.floor(rng() * 40) + (AB_BROWSER_OFFSET[browser] ?? 210);

class Abogus {
  constructor({ host, ua, geo, platform = "Win32", hostConfig, rng = Math.random }) {
    this.cfg = { ...(AB_HOSTS[host] || AB_HOSTS["www.douyin.com"]), ...(hostConfig || {}) };
    this.ua = ua;
    this.geo = [...geo, platform];
    this.rng = rng;
    this.counter = 2;
  }

  sign(query, body = "") {
    const cfg = this.cfg;
    this.counter += 1;
    const t = Date.now();

    const h1 = sm3(sm3(AB_TE.encode(query + AB_SALT)));
    const h2 = sm3(sm3(AB_TE.encode(body + AB_SALT)));
    const vMain = Number(cfg.sdk_version);
    const vMinor = Number(cfg.sdk_minor);
    const uaCipher = abRc4([vMain >> 8, vMain & 255, vMinor & 255], [...this.ua.trim()].map((c) => c.charCodeAt(0)));
    const hUa = sm3(AB_TE.encode(abB64(uaCipher, AB_ALPHABET_UA)));

    const flags = 1;
    const L = new Array(88).fill(0);
    L[12] = 3;
    L[23] = [3, 82];
    L[24] = 41;
    L[25] = [1, 0, 1, 0, 1];
    L[26] = Math.trunc((t - AB_EPOCH) / 1000 / 60 / 60 / 24 / 14);
    L[27] = abCounterBucket(this.counter);
    L[28] = 3;
    abLe(t, 6).forEach((b, i) => { L[29 + i] = b; });
    L[35] = vMain & 255;
    L[36] = (vMain >> 8) & 255;
    L[37] = [0, 0, 0, 0, flags];
    L[38] = flags & 255;
    L[39] = 0;
    L[40] = Number(cfg.l40);
    L[41] = Number(cfg.l41);
    L[42] = Number(cfg.l42);
    L[43] = 0;
    abLe(vMinor, 4).forEach((b, i) => { L[44 + i] = b; });
    L[48] = h1[9];
    L[49] = h1[18];
    L[51] = abEscapeByte(h1, 3, 11, 12, !!(flags & 2));
    L[52] = h2[10];
    L[53] = h2[19];
    L[55] = abEscapeByte(h2, 4, 8, 9, !!(flags & 4));
    L[56] = hUa[11];
    L[57] = hUa[21];
    L[59] = abEscapeByte(hUa, 5, 12, 13, !!(flags & 8));
    abLe(t - 1, 6).forEach((b, i) => { L[60 + i] = b; });
    L[66] = L[12];
    abLe(Number(cfg.page_id), 4).forEach((b, i) => { L[67 + i] = b; });
    abLe(Number(cfg.aid), 4).forEach((b, i) => { L[71 + i] = b; });

    const geoStr = this.geo.join("|");
    L[77] = [...geoStr].map((c) => c.charCodeAt(0));
    L[78] = L[77].length;
    L[79] = L[78] & 255;
    L[80] = (L[78] >> 8) & 255;
    const tail = [...`${(t + 3) & 255},`].map((c) => c.charCodeAt(0));
    L[82] = tail;
    L[83] = tail.length;
    L[84] = L[83] & 255;
    L[85] = (L[83] >> 8) & 255;

    const v6 = this.rng() * 65535;
    let a8 = abBlend(L[25][0], L[25][1], Math.floor(v6) & 255, (Math.floor(v6) >> 8) & 255);
    this.rng();
    a8 = a8.concat(abBlend(L[25][2], L[25][3], abRandomCheck(this.rng, flags), abPermissionBits(this.rng)));
    L[86] = a8;

    let chk = 0;
    for (const b of a8.concat(AB_CHECK_FIELDS.map((s) => L[s]))) chk ^= b;
    L[87] = abToInt32(chk);

    const payload = AB_OUTPUT_FIELDS.map((s) => L[s]).concat(L[77], L[82], [L[87]]);
    const head = abBlend(3, 82, Math.floor(this.rng() * 65535) & 255, abBrowserOffset(this.rng, "Chrome"));
    const plain = a8.concat(abExpand(payload, this.rng));
    const cipher = abRc4([AB_RC4_KEY], plain.map((x) => x & 0xffff));
    return abB64(head.concat(cipher.map((c) => c & 255)), AB_ALPHABET_OUT);
  }

  signPairs(pairs, bodyPairs) {
    const query = pairs.map(([k, v]) => `${k}=${encodeStrict(v)}`).join("&");
    const body = bodyPairs ? bodyPairs.map(([k, v]) => `${k}=${encodeStrict(v)}`).join("&") : "";
    return this.sign(query, body);
  }

  static geoFromDevice(device) {
    const s = device.screen;
    const w = device.window;
    return [s[0], w[3], s[0], w[1], s[0], s[3], s[0], s[1]];
  }
}

/* ------------------------------------------------------------------ */
/* secsdk：x-secsdk-web-signature                                     */
/* ------------------------------------------------------------------ */
const WEBSIGN_CONST = "A96D855A08C0A9707F8BEF0D9A527E4E";

function secDecode(value) {
  try { return decodeURIComponent(String(value).replace(/\+/g, " ")); } catch { return String(value); }
}
function secCanonicalQuery(raw) {
  const parts = [];
  for (const pair of String(raw).split("&")) {
    if (!pair) continue;
    const idx = pair.indexOf("=");
    const key = idx >= 0 ? pair.slice(0, idx) : pair;
    const value = idx >= 0 ? pair.slice(idx + 1) : "";
    parts.push(`${secDecode(key)}=${encodeLoose(secDecode(value))}`);
  }
  return parts.join("&");
}

function signUrl(url, { ts = Math.floor(Date.now() / 1000), uifid = "" } = {}) {
  const q = url.indexOf("?");
  const base = q === -1 ? url : url.slice(0, q);
  const raw = q === -1 ? "" : url.slice(q + 1);
  const kept = raw.split("&").filter((pair) => {
    if (!pair) return false;
    const name = pair.split("=", 1)[0];
    return name !== "timestamp" && name !== "x-secsdk-web-signature";
  }).join("&");

  let canon = secCanonicalQuery(kept);
  const names = canon.split("&").filter(Boolean).map((p) => p.split("=", 1)[0]);
  if (!names.includes("uifid") && uifid) {
    canon = canon ? `${canon}&uifid=${encodeLoose(uifid)}` : `uifid=${encodeLoose(uifid)}`;
  }
  const signedQuery = canon ? `${canon}&timestamp=${ts}` : `timestamp=${ts}`;

  let uifidValue = "";
  for (const pair of signedQuery.split("&")) {
    if (pair.startsWith("uifid=")) {
      uifidValue = secDecode(pair.slice(6));
      break;
    }
  }
  if (!uifidValue) uifidValue = uifid;

  const plain = `${uifidValue}_${ts}_${WEBSIGN_CONST}_${signedQuery}`;
  const signature = md5Hex(plain);
  return `${base}?${signedQuery}&x-secsdk-web-signature=${signature}`;
}

/* ------------------------------------------------------------------ */
/* device：web 公共查询参数                                            */
/* ------------------------------------------------------------------ */
function webParams(device = DEVICE) {
  const [sw, sh] = device.screen;
  const major = String(device.browser_version || "150.0.0.0").split(".")[0];
  return [
    ["device_platform", "webapp"],
    ["aid", "6383"],
    ["channel", "channel_pc_web"],
    ["update_version_code", "170400"],
    ["pc_client_type", "1"],
    ["pc_libra_divert", "Windows"],
    ["support_h265", "1"],
    ["support_dash", "1"],
    ["cpu_core_num", String(device.hardware_concurrency ?? 16)],
    ["version_code", "170400"],
    ["version_name", "17.4.0"],
    ["cookie_enabled", "true"],
    ["screen_width", String(sw)],
    ["screen_height", String(sh)],
    ["browser_language", "zh-CN"],
    ["browser_platform", "Win32"],
    ["browser_name", "Chrome"],
    ["browser_version", `${major}.0.0.0`],
    ["browser_online", "true"],
    ["engine_name", "Blink"],
    ["engine_version", `${major}.0.0.0`],
    ["os_name", "Windows"],
    ["os_version", "10"],
    ["device_memory", String(device.device_memory ?? 16)],
    ["platform", "PC"],
    ["downlink", "10"],
    ["effective_type", "4g"],
    ["round_trip_time", "0"],
  ];
}

/* ------------------------------------------------------------------ */
/* 游客 seed 状态机 + 签名请求                                         */
/* ------------------------------------------------------------------ */
const DY_WWW = "https://www.douyin.com";
const seedState = SEEDS.map((s) => ({ ...s, fails: 0, lastOk: 0 }));

function orderedSeeds() {
  return [...seedState].sort((a, b) => a.fails - b.fails || a.lastOk - b.lastOk);
}
function nextSeed() {
  return orderedSeeds()[0];
}
function markSeed(seed, ok) {
  if (!seed) return;
  if (ok) {
    seed.fails = 0;
    seed.lastOk = Date.now();
  } else {
    seed.fails = Math.min(seed.fails + 1, 20);
  }
}
function seedHealth() {
  return seedState.map((s) => ({ id: s.id, fails: s.fails, last_ok: s.lastOk }));
}
function randomToken(n = 128) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let out = "";
  const buf = new Uint8Array(n);
  crypto.getRandomValues(buf);
  for (let i = 0; i < n; i++) out += chars[buf[i] & 63];
  return out;
}
function douyinBaseHeaders(seed, referer) {
  return {
    accept: "application/json, text/plain, */*",
    "accept-language": "zh-CN,zh;q=0.9",
    "user-agent": DEVICE.ua,
    referer,
    uifid: seed.uifid,
    cookie: `ttwid=${seed.ttwid}; UIFID_TEMP=${seed.uifid}`,
    "sec-ch-ua": '"Chromium";v="150", "Google Chrome";v="150", "Not_A Brand";v="99"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-site",
  };
}

/** 签名并请求一个 www.douyin.com JSON 接口，失败自动换下一个 seed 重试。 */
async function signedGet(path, {
  fields = [],
  referer = `${DY_WWW}/`,
  sign = true,
  timeout = 20000,
  retries = 2,
} = {}) {
  let lastError;
  const attempts = Math.max(1, Math.min(retries + 1, seedState.length + 1));
  for (let attempt = 0; attempt < attempts; attempt++) {
    const seed = nextSeed();
    try {
      const web = webParams(DEVICE);
      const pairs = [...web.slice(0, 3), ...fields, ...web.slice(3)];
      pairs.push(
        ["webid", seed.webid],
        ["uifid", seed.uifid],
        ["verifyFp", seed.svwebid || "verify_"],
        ["fp", seed.svwebid || "verify_"],
        ["msToken", randomToken()],
      );
      const signer = new Abogus({
        host: "www.douyin.com",
        ua: DEVICE.ua,
        geo: Abogus.geoFromDevice(DEVICE),
        platform: "Win32",
      });
      const abogus = signer.signPairs(pairs, null);
      pairs.push(["a_bogus", abogus]);
      let url = `${DY_WWW}${path}?${pairs.map(([k, v]) => `${k}=${encodeLoose(v)}`).join("&")}`;
      if (sign) url = signUrl(url, { uifid: seed.uifid });

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      let res, text;
      try {
        res = await fetch(url, {
          headers: douyinBaseHeaders(seed, referer),
          signal: controller.signal,
          redirect: "follow",
        });
        text = await res.text();
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) {
        const err = new Error(`抖音接口 HTTP ${res.status}`);
        err.upstreamStatus = res.status;
        throw err;
      }
      if (!text) throw new Error("抖音返回空响应（游客凭证可能已失效）");
      let json;
      try { json = JSON.parse(text); } catch { throw new Error("抖音返回非 JSON 数据"); }
      if (json.status_code && json.status_code !== 0) {
        const err = new Error(`抖音接口错误：${json.status_msg || json.status_code}`);
        err.upstreamStatus = json.status_code;
        throw err;
      }
      markSeed(seed, true);
      return json;
    } catch (err) {
      markSeed(seed, false);
      lastError = err;
      if (attempt + 1 < attempts) await new Promise((r) => setTimeout(r, 120));
    }
  }
  throw lastError || new Error("抖音接口请求失败");
}

/** 从完整登录 Cookie 串里取某个字段值。 */
function cookieValue(cookieString, name) {
  const m = String(cookieString || "").match(new RegExp("(?:^|;\\s*)" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "=([^;]*)"));
  return m ? m[1].trim() : "";
}

/**
 * 登录态签名 GET：签名流程与游客 signedGet 相同，但凭证换成登录账号的 Cookie。
 * 用于 www.douyin.com 的用户主页 feed（/aweme/v1/web/aweme/post/）等需登录接口。
 * @param {string} path 相对路径，如 /aweme/v1/web/aweme/post/
 * @param {object} opts.loginCookie 完整登录 Cookie 串（含 sessionid/sid_tt 等）
 * @param {object} opts.fields 额外的 query 键值对数组
 * @returns {Promise<object>} 已解析 JSON
 */
async function signedGetWithLogin(path, {
  fields = [],
  loginCookie = "",
  referer = `${DY_WWW}/`,
  sign = true,
  timeout = 20000,
} = {}) {
  const sessionId = cookieValue(loginCookie, "sessionid");
  const sidTt = cookieValue(loginCookie, "sid_tt");
  const sidGuard = cookieValue(loginCookie, "sid_guard");
  const uidTt = cookieValue(loginCookie, "uid_tt");
  const sessionidTt = cookieValue(loginCookie, "sessionid_ss");
  const ttwid = cookieValue(loginCookie, "ttwid") || SEEDS[0]?.ttwid || "";
  const uifid = cookieValue(loginCookie, "UIFID_TEMP") || SEEDS[0]?.uifid || "";
  const webid = cookieValue(loginCookie, "webid") || SEEDS[0]?.webid || "";
  const svwebid = cookieValue(loginCookie, "s_v_web_id") || SEEDS[0]?.svwebid || "verify_";

  const web = webParams(DEVICE);
  const pairs = [...web.slice(0, 3), ...fields, ...web.slice(3)];
  pairs.push(
    ["webid", webid],
    ["uifid", uifid],
    ["verifyFp", svwebid || "verify_"],
    ["fp", svwebid || "verify_"],
    ["msToken", randomToken()],
  );
  const signer = new Abogus({
    host: "www.douyin.com",
    ua: DEVICE.ua,
    geo: Abogus.geoFromDevice(DEVICE),
    platform: "Win32",
  });
  const abogus = signer.signPairs(pairs, null);
  pairs.push(["a_bogus", abogus]);
  let url = `${DY_WWW}${path}?${pairs.map(([k, v]) => `${k}=${encodeLoose(v)}`).join("&")}`;
  if (sign) url = signUrl(url, {uifid});

  const headers = {
    accept: "application/json, text/plain, */*",
    "accept-language": "zh-CN,zh;q=0.9",
    "user-agent": DEVICE.ua,
    referer,
    cookie: loginCookie,
    "sec-ch-ua": '"Chromium";v="150", "Google Chrome";v="150", "Not_A Brand";v="99"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-dest": "empty",
    "sec-fetch-mode": "cors",
    "sec-fetch-site": "same-origin",
  };
  if (sidTt) headers["x-secsdk-sessionid"] = sidTt;
  if (sessionId) headers.uifid = sessionId;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  let res, text;
  try {
    res = await fetch(url, {headers, signal: controller.signal, redirect: "follow"});
    text = await res.text();
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const err = new Error(`抖音接口 HTTP ${res.status}`);
    err.upstreamStatus = res.status;
    throw err;
  }
  if (!text) throw new Error("抖音返回空响应（登录态可能已失效）");
  let json;
  try { json = JSON.parse(text); } catch { throw new Error("抖音返回非 JSON 数据"); }
  if (json.status_code && json.status_code !== 0) {
    const err = new Error(`抖音接口错误：${json.status_msg || json.status_code}`);
    err.upstreamStatus = json.status_code;
    throw err;
  }
  // 保留若干登录字段供上层判断登录态是否仍然有效（未登录时 status_code 可能为 0 但无数据）。
  json.__login = {sessionid: sessionId, sid_tt: sidTt, sid_guard: sidGuard, uid_tt: uidTt, sessionid_ss: sessionidTt};
  return json;
}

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

/**
 * B 站视频解析模块（平台无关）。移植自 api/bilibili/BilibiliParser.php。
 * 免登录、无 WBI 签名：view 取元数据 + playurl 取 durl 直链。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const BILI_API = "https://api.bilibili.com";
const BILI_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_14_6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/94.0.0.0 Safari/537.36";
const BILI_REFERER = "https://www.bilibili.com/";

async function biliRequest(path) {
    const res = await platformFetch(BILI_API + path, {
        headers: {
            "user-agent": BILI_UA,
            referer: BILI_REFERER,
            accept: "application/json, text/plain, */*",
        },
    });
    const text = await res.text();
    try { return JSON.parse(text); } catch { return null; }
}

/** 从 bilibili / b23.tv 链接提取 BV 号。b23.tv 先跟随跳转。 */
async function biliExtractBvid(url) {
    let current = url;
    let parsed;
    try { parsed = new URL(current); } catch { return ""; }
    if (/(^|\.)b23\.tv$/i.test(parsed.hostname)) {
        current = await platformResolveRedirect(current);
        try { parsed = new URL(current); } catch { return ""; }
    }
    // 路径里的 BV 号（/video/BVxxx）
    const m = current.match(/\/video\/(BV[0-9A-Za-z]{10})/i);
    if (m) return m[1];
    // 整段就是 BV 号
    const bare = current.match(/^(BV[0-9A-Za-z]{10})$/i);
    return bare ? bare[1] : "";
}

async function parseBilibili(rawUrl) {
    const bvid = await biliExtractBvid(rawUrl);
    if (!bvid) return output(400, "无法从链接中提取 BV 号");

    const view = await biliRequest(`/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`);
    if (!view || view.code !== 0 || !view.data) {
        return output(404, "B站未返回视频信息（可能已删除或需要登录）");
    }
    const v = view.data;
    const pages = Array.isArray(v.pages) ? v.pages : [];

    // 逐 P 取播放直链（并发，数量有界）
    const pageResults = await Promise.all(pages.slice(0, 30).map(async (page, index) => {
        const cid = page.cid;
        const play = await biliRequest(
            `/x/player/playurl?otype=json&fnver=0&fnval=3&player=3&qn=112&bvid=${encodeURIComponent(bvid)}&cid=${encodeURIComponent(String(cid))}&platform=html5&high_quality=1`
        );
        let durl = play && play.data && Array.isArray(play.data.durl) ? play.data.durl[0] : null;
        let videoUrl = durl && durl.url ? String(durl.url) : "";
        // 换成原项目使用的加速镜像域；拿不到就保留原始 url。
        if (videoUrl) {
            videoUrl = videoUrl.replace(/^https?:\/\/[^/]+\//, "https://upos-sz-mirrorhw.bilivideo.com/");
        }
        return {
            title: stringValue(page.part),
            duration: Number(page.duration) || 0,
            url: toHttps(videoUrl) || "",
            index: index + 1,
            accept: play && play.data && Array.isArray(play.data.accept_description)
                ? play.data.accept_description : [],
        };
    }));

    const validPages = pageResults.filter((p) => p.url);
    if (!validPages.length) return output(404, "B站未返回可用播放地址（可能需要登录 Cookie）");

    const first = validPages[0];
    const media = emptyMedia("video");
    media.title = stringValue(v.title);
    media.desc = stringValue(v.desc);
    media.author = {
        name: stringValue(v.owner && v.owner.name),
        id: stringValue(v.owner && v.owner.mid),
        avatar: toHttps(stringValue(v.owner && v.owner.face)) || "",
    };
    media.cover = toHttps(stringValue(v.pic)) || "";
    media.url = first.url;
    media.duration = first.duration || null;
    media.create_time = Number(v.pubdate) || 0;
    if (Array.isArray(validPages[0].accept) && validPages[0].accept.length) {
        media.quality = stringValue(validPages[0].accept[0]);
    }
    media.video_backup = validPages.slice(1).map((p) => ({
        label: `P${p.index} ${p.title}`,
        quality: p.accept && p.accept[0] ? stringValue(p.accept[0]) : "",
        url: p.url,
    }));
    media.extra = {
        bvid,
        aid: String(v.aid || ""),
        pages: validPages.map((p) => ({index: p.index, title: p.title, duration: p.duration, url: p.url})),
        total_pages: validPages.length,
    };

    return output(200, "解析成功", finalizeMedia(media));
}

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

/**
 * 豆包视频解析模块（平台无关）。移植自 api/doubao/video/DoubaoParser.php。
 * 免登录：POST creativity/share/get_video_share_info，携带游客 ttwid。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const DOUBAO_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36";
const DOUBAO_TTWID = "1%7CFGYNcsGXqieXVBP4QNemEXTZLZoArf0NEPXt1WhSmm8%7C1772615343%7Cc6580d4acaa52df7479b610305cc558176ba8dfcdd55bf8d9ce6fe86d3948009";
const DOUBAO_API = "https://www.doubao.com/creativity/share/get_video_share_info?version_code=20800&language=zh-CN&device_platform=web&aid=497858&real_aid=497858&pkg_type=release_version&device_id=&pc_version=3.8.3&region=&sys_region=&samantha_web=1&use-olympus-account=1&web_tab_id=4d5d17a6-6729-4c1e-9f55-09f093100f0a";

async function parseDoubao(rawUrl) {
    let current = await platformResolveRedirect(rawUrl);
    let parsed;
    try { parsed = new URL(current); } catch { return output(400, "链接格式错误"); }
    const shareId = parsed.searchParams.get("share_id") || "";
    const videoId = parsed.searchParams.get("video_id") || "";
    if (!shareId || !videoId) return output(400, "无法从链接提取 share_id / video_id");

    const body = JSON.stringify({share_id: shareId, vid: videoId, creation_id: ""});
    const referer = `https://www.doubao.com/video-sharing?share_id=${shareId}&source_type=mobile&video_id=${videoId}&share_scene=video_viewer`;
    let text;
    try {
        const res = await platformFetch(DOUBAO_API, {
            method: "POST",
            headers: {
                "content-type": "application/json",
                accept: "application/json, text/plain, */*",
                "accept-language": "zh-CN,zh;q=0.9",
                origin: "https://www.doubao.com",
                referer,
                "user-agent": DOUBAO_UA,
                cookie: `i18next=zh-CN; ttwid=${DOUBAO_TTWID}`,
            },
            body,
        });
        text = await res.text();
    } catch (error) {
        return output(500, `豆包接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "豆包接口返回非 JSON 数据"); }
    if (!json || json.code !== 0) return output(500, "解析失败，豆包接口返回错误", []);

    // 原项目直接透传 data；这里归一到统一媒体结构。
    const data = json.data || json;
    const media = emptyMedia("video");
    const video = data.video || data.video_info || {};
    const author = data.author || {};
    media.title = stringValue(data.title || data.desc || data.description);
    media.desc = media.title;
    media.author = {
        name: stringValue(author.name || author.nickname),
        id: stringValue(author.id || author.uid),
        avatar: toHttps(stringValue(author.avatar || author.avatar_url)) || "",
    };
    media.cover = toHttps(stringValue(data.cover || data.cover_url || video.cover_url)) || "";
    media.url = toHttps(stringValue(
        video.video_url || video.play_url || video.download_url || data.video_url || data.url
    )) || null;
    const dur = Number(video.duration || video.duration_ms);
    if (Number.isFinite(dur) && dur > 0) media.duration = dur >= 1000 ? Math.round(dur / 100) / 1000 : dur;
    media.create_time = Number(data.create_time) || 0;
    if (!media.url) return output(404, "豆包接口未返回可用播放地址");
    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 抖音用户主页解析模块（平台无关，需登录 Cookie）。移植自 api/douyin-home/DouyinHomeParser.php。
 * 复用 douyin-sign.js 的 signedGetWithLogin 对 /aweme/v1/web/aweme/post/ 签名，
 * 分页抓取用户作品，逐条映射成统一 16 字段契约（data 为数组）。
 * 由 build.py 内联进 handleUser 的 IIFE（与 PARSE_BUNDLE 同作用域，helper 与签名库可见）。
 */

/** 从分享链接或 sec_uid 提取 sec_user_id。 */
async function douyinHomeSecUid(rawUrl) {
    let value = String(rawUrl || "").trim();
    // 纯 ID（不是 URL）：直接当 sec_uid
    if (!/^https?:\/\//i.test(value)) return value;
    let current = value;
    // v.douyin.com 短链先跟随
    if (/(^|\.)douyin\.com$/i.test(host(current)) && /\/user\//.test(current) === false) {
        current = await platformResolveRedirect(current, 4);
    }
    const m = current.match(/\/user\/([^?&#/]+)/);
    return m ? m[1] : "";
}

/** feed 返回的单条 aweme → 统一 media 对象。 */
function douyinHomeParseItem(aweme, index) {
    const media = emptyMedia(Array.isArray(aweme.images) && aweme.images.length ? "image" : "video");
    media.title = stringValue(aweme.desc);
    media.desc = media.title;
    const author = isObject(aweme.author) ? aweme.author : {};
    media.author = {
        name: stringValue(author.nickname),
        id: stringValue(author.uid),
        avatar: toHttps(stringValue(Array.isArray(author.avatar_thumb?.url_list) ? author.avatar_thumb.url_list[0] : "")) || "",
    };
    media.extra.index = index + 1;
    media.extra.aweme_id = stringValue(aweme.aweme_id);
    media.extra.author_sec_uid = stringValue(author.sec_uid);
    media.extra.share_url = `https://www.douyin.com/video/${stringValue(aweme.aweme_id)}`;
    if (Number(aweme.create_time) > 0) media.create_time = Number(aweme.create_time);

    const video = isObject(aweme.video) ? aweme.video : {};
    const coverList = video.cover && video.cover.url_list;
    media.cover = toHttps(stringValue(Array.isArray(coverList) ? coverList[0] : "")) || "";

    if (media.type === "image") {
        const images = [];
        for (const img of aweme.images) {
            const list = img && img.url_list;
            const u = stringValue(Array.isArray(list) ? list[0] : "");
            if (u) images.push(u);
        }
        media.images = images;
        media.url = images.length ? toHttps(images[0]) : null;
        media.cover = media.cover || (images.length ? toHttps(images[0]) : "");
    } else {
        let play = "";
        const playAddr = video.play_addr && video.play_addr.url_list;
        if (Array.isArray(playAddr) && playAddr[0]) play = stringValue(playAddr[0]);
        if (!play && Array.isArray(video.bit_rate)) {
            for (const br of video.bit_rate) {
                const l = br && br.play_addr && br.play_addr.url_list;
                if (Array.isArray(l) && l[0]) { play = stringValue(l[0]); break; }
            }
        }
        // 抖音 CDN 约定补 mime_type=video_mp4
        if (play && /^https?:/i.test(play) && !/[?&]mime_type=/.test(play)) {
            play += (play.includes("?") ? "&" : "?") + "mime_type=video_mp4";
        }
        media.url = play ? toHttps(play) : null;
        if (Number(video.duration) > 0) media.duration = Number(video.duration) / 1000;
    }

    const music = isObject(aweme.music) ? aweme.music : {};
    const musicList = music.play_url && music.play_url.url_list;
    media.music = {
        title: stringValue(music.title),
        author: stringValue(music.author),
        url: toHttps(stringValue(Array.isArray(musicList) ? musicList[0] : "")) || "",
        cover: "",
    };
    if (isObject(aweme.statistics)) {
        const s = aweme.statistics;
        media.extra.statistics = {
            digg_count: s.digg_count ?? 0,
            comment_count: s.comment_count ?? 0,
            share_count: s.share_count ?? 0,
            collect_count: s.collect_count ?? 0,
            play_count: s.play_count ?? 0,
        };
    }
    return finalizeMedia(media);
}

/**
 * 抓用户主页作品列表。
 * @returns {Promise<object>} output(code, msg, {list: [...], has_more, ...})
 */
async function parseDouyinHome({url = "", id = "", count = 18, loginCookie = ""}) {
    if (!loginCookie) {
        return output(401, "需要登录：请配置 DOUYIN_LOGIN_COOKIE（GitHub Secrets/Variables 填登录 CK 后自动部署），或单次请求用 X-Douyin-Cookie 头传入");
    }
    const secUid = await douyinHomeSecUid(url || id);
    if (!secUid) return output(400, "请提供有效的用户链接(url)或 sec_uid(id)");

    const want = Math.max(1, Math.min(Number(count) || 18, 200));
    const list = [];
    let maxCursor = 0;
    let hasMore = true;
    let page = 0;
    const maxPages = Math.min(Math.ceil(want / 18), 12);

    while (hasMore && list.length < want && page < maxPages) {
        page += 1;
        const fields = [
            ["sec_user_id", secUid],
            ["max_cursor", String(maxCursor)],
            ["count", String(Math.min(18, want - list.length))],
            ["publish_video_strategy_type", "2"],
        ];
        let json;
        try {
            json = await signedGetWithLogin("/aweme/v1/web/aweme/post/", {
                fields,
                loginCookie,
                referer: `${DY_WWW}/user/${secUid}`,
            });
        } catch (error) {
            if (!list.length) return output(500, `主页请求失败：${safeErrorMessage(error)}`);
            break;
        }
        const awemes = Array.isArray(json.aweme_list) ? json.aweme_list : [];
        for (const a of awemes) list.push(douyinHomeParseItem(a, list.length));
        hasMore = json.has_more === 1 || json.has_more === true;
        if (hasMore && Number(json.max_cursor) > 0) {
            maxCursor = Number(json.max_cursor);
            await new Promise((r) => setTimeout(r, 300));
        } else {
            break;
        }
    }

    if (!list.length) {
        return output(404, "未取到作品，登录态可能已失效或用户无公开作品");
    }
    const sliced = list.slice(0, want);
    return output(200, "解析成功", {
        sec_uid: secUid,
        total: sliced.length,
        has_more: hasMore,
        list: sliced,
    });
}

/**
 * 即梦 AI 视频解析模块（平台无关）。移植自 api/jimengai/JimengParser.php。
 * 免登录、无签名：POST jimeng.jianying.com/mweb/v1/get_item_info。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const JIMENG_API = "https://jimeng.jianying.com/mweb/v1/get_item_info";
const JIMENG_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36";

/** 从分享文本提取 item_id：URL 里的 item_id / /s/ 短链跳转 / 纯数字 ID。 */
async function jimengExtractItemId(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return "";
    if (/^\d{16,}$/.test(trimmed)) return trimmed;

    const urlMatch = trimmed.match(/\bhttps?:\/\/[^\s'"<>]+/i);
    if (!urlMatch) return "";
    let url = urlMatch[0];

    let id = jimengIdFromUrl(url);
    if (id) return id;

    // /s/ 分享短链：跟随跳转再取
    if (url.includes("/s/")) {
        const resolved = await platformResolveRedirect(url);
        id = jimengIdFromUrl(resolved);
        if (id) return id;
    }
    return "";
}

function jimengIdFromUrl(url) {
    try {
        const u = new URL(url);
        const itemId = u.searchParams.get("item_id");
        if (itemId) return itemId;
        const m = u.pathname.match(/\/(\d{16,})/);
        return m ? m[1] : "";
    } catch {
        return "";
    }
}

async function parseJimeng(rawUrl) {
    const itemId = await jimengExtractItemId(rawUrl);
    if (!itemId) return output(400, "链接格式错误，无法提取 item_id");

    let text;
    try {
        const res = await platformFetch(JIMENG_API, {
            method: "POST",
            headers: {"content-type": "application/json", "user-agent": JIMENG_UA},
            body: JSON.stringify({published_item_id: itemId}),
        });
        text = await res.text();
    } catch (error) {
        return output(500, `即梦接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "即梦接口返回非 JSON 数据"); }
    if (!json || (json.ret !== undefined && String(json.ret) !== "0")) {
        return output(500, "即梦接口返回错误", []);
    }
    const d = json.data || {};
    const common = d.common_attr || {};
    const author = d.author || {};
    const video = d.video || {};
    const statistic = d.statistic || {};

    const transcoded = video.transcoded_video || {};
    const originVideo = video.origin_video || {};
    const origin = transcoded.origin || {};

    let videoUrl = toHttps(stringValue(origin.video_url || originVideo.video_url)) || "";
    if (!videoUrl) return output(404, "即梦接口未返回可用播放地址");

    const media = emptyMedia("video");
    media.title = stringValue(common.description);
    media.desc = media.title;
    media.author = {
        name: stringValue(author.name),
        id: stringValue(author.uid || author.sec_uid),
        avatar: toHttps(stringValue(author.avatar_url)) || "",
    };

    const coverMap = common.cover_url_map || {};
    const coverUrl = coverMap["1080"] || coverMap["720"] || coverMap.original
        || (Object.keys(coverMap).length ? coverMap[Object.keys(coverMap)[0]] : "") || common.cover_url;
    media.cover = toHttps(stringValue(coverUrl)) || "";
    media.url = videoUrl;
    media.quality = "origin";

    const dur = Number(video.duration_ms || video.duration);
    if (Number.isFinite(dur) && dur > 0) media.duration = dur >= 1000 ? Math.round(dur / 100) / 1000 : dur;
    media.create_time = Number(common.create_time) || 0;

    const backups = [];
    if (originVideo.video_url && originVideo.video_url !== videoUrl) {
        backups.push({label: "origin_video", quality: "origin", url: toHttps(originVideo.video_url)});
    }
    for (const [q, item] of Object.entries(transcoded)) {
        if (item && item.video_url && item.video_url !== videoUrl) {
            backups.push({label: q, quality: q, url: toHttps(item.video_url)});
        }
    }
    media.video_backup = backups;
    media.extra = {
        item_id: stringValue(common.published_item_id || itemId),
        create_time: Number(common.create_time) || 0,
        statistics: {
            usage_num: Number(statistic.usage_num) || 0,
            favorite_num: Number(statistic.favorite_num) || 0,
            play_num: Number(statistic.play_num) || 0,
        },
    };
    return output(200, "解析成功", finalizeMedia(media));
}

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

/**
 * 皮皮搞笑视频解析模块（平台无关）。移植自 api/pipigx.php。
 * 免登录：URL query 取 pid/mid，POST h5.pipigx.com/ppapi/share/fetch_content。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

async function parsePigx(rawUrl) {
    let pid = "";
    let mid = "";
    try {
        const u = new URL(rawUrl);
        pid = u.searchParams.get("pid") || "";
        mid = u.searchParams.get("mid") || "";
    } catch { /* ignore */ }
    if (!pid || !mid) {
        const landed = await platformResolveRedirect(rawUrl);
        try {
            const u = new URL(landed);
            pid = pid || u.searchParams.get("pid") || "";
            mid = mid || u.searchParams.get("mid") || "";
        } catch { /* ignore */ }
    }
    if (!pid || !mid) return output(404, "提取参数出错，缺少 pid 或 mid");

    let text;
    try {
        const res = await platformFetch("https://h5.pipigx.com/ppapi/share/fetch_content", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "user-agent": DEFAULT_UA,
            },
            body: JSON.stringify({pid: parseInt(pid, 10) || pid, mid: parseInt(mid, 10) || mid, type: "post"}),
        });
        text = await res.text();
    } catch (error) {
        return output(500, `皮皮搞笑接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "皮皮搞笑接口返回非 JSON 数据"); }
    const post = json && json.data && json.data.post;
    if (!isObject(post)) return output(500, "响应中缺少 data.post 字段");
    const videos = Array.isArray(post.videos) ? post.videos.filter((v) => isObject(v)) : [];
    const first = videos[0] || {};

    const media = emptyMedia("video");
    media.title = stringValue(post.content);
    media.desc = media.title;
    media.cover = first.thumb ? toHttps("https://file.ippzone.com/img/frame/id/" + stringValue(first.thumb)) : "";
    media.url = toHttps(stringValue(first.url)) || null;
    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    media.extra = {pid: stringValue(pid), mid: stringValue(mid)};
    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 皮皮虾视频解析模块（平台无关）。移植自 api/ppxia.php。
 * 免登录：短链跟随到落地 URL，取 cell_id 后请求 cell_h5_comment 接口。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

/** 从分享链接（必要时跟随重定向）提取 item id。 */
async function pixiaItemId(rawUrl) {
    let current = rawUrl;
    try {
        const u = new URL(current);
        if (/\d/.test(u.pathname) || /item\//.test(u.pathname)) {
            const m = current.match(/item\/([^?&#/]+)/);
            if (m) return m[1];
        }
    } catch { /* ignore */ }
    const landed = await platformResolveRedirect(current);
    const m = landed.match(/item\/([^?&#/]+)/);
    return m ? m[1] : "";
}

async function parsePixia(rawUrl) {
    const itemId = await pixiaItemId(rawUrl);
    if (!itemId) return output(404, "无法从链接中提取视频 ID");

    const api = `https://h5.pipix.com/bds/cell/cell_h5_comment/?count=5&aid=1319&app_name=super&cell_id=${encodeURIComponent(itemId)}`;
    let text;
    try {
        const res = await platformFetch(api, {
            headers: {"user-agent": DEFAULT_UA, "accept": "application/json"},
        });
        text = await res.text();
    } catch (error) {
        return output(500, `皮皮虾接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "皮皮虾接口返回非 JSON 数据"); }
    const comments = json && json.data && json.data.cell_comments;
    const commentInfo = Array.isArray(comments) && isObject(comments[1]) ? comments[1].comment_info : null;
    const item = commentInfo && isObject(commentInfo.item) ? commentInfo.item : null;
    if (!item) return output(404, "解析失败，未找到所需数据");

    const author = isObject(item.author) ? item.author : {};
    const videoHigh = item.video && item.video.video_high;
    const videoUrl = videoHigh && Array.isArray(videoHigh.url_list) && isObject(videoHigh.url_list[0])
        ? videoHigh.url_list[0].url : "";

    const media = emptyMedia(videoUrl ? "video" : "image");
    media.title = stringValue(item.content);
    media.desc = media.title;
    const avatarList = author.avatar && author.avatar.download_list;
    media.author = {
        name: stringValue(author.name),
        id: stringValue(author.id || author.user_id),
        avatar: toHttps(stringValue(Array.isArray(avatarList) && isObject(avatarList[0]) ? avatarList[0].url : "")) || "",
    };
    const coverList = item.cover && item.cover.url_list;
    media.cover = toHttps(stringValue(Array.isArray(coverList) ? coverList[0] : "")) || "";

    const note = isObject(item.note) ? item.note : {};
    const images = [];
    if (Array.isArray(note.multi_image)) {
        for (const img of note.multi_image) {
            const list = img && img.url_list;
            const u = Array.isArray(list) && isObject(list[0]) ? list[0].url : "";
            if (u) images.push(u);
        }
    }

    if (videoUrl) {
        media.url = toHttps(stringValue(videoUrl)) || null;
    } else {
        media.images = images;
        media.url = images[0] || null;
    }
    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    media.extra = {item_id: itemId};
    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 今日头条视频解析模块（平台无关）。移植自 api/toutiao.php。
 * 免登录：抓 www.toutiao.com/video/{id} 页面的 RENDER_DATA（URL 编码 JSON）。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const TOUTIAO_UA =
    "Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/95.0.4638.69 Safari/537.36";

/** 从落地 URL 提取视频 id：优先 /video/{id}，否则取最长数字串。 */
function toutiaoExtractId(url) {
    try {
        const u = new URL(url);
        const m = u.pathname.match(/\/video\/(\d+)/);
        if (m) return m[1];
    } catch {
        // 落到下面的纯文本提取
    }
    const runs = String(url).match(/\d+/g) || [];
    let best = "";
    for (const run of runs) {
        if (run.length > best.length) best = run;
    }
    return best;
}

async function parseToutiao(rawUrl) {
    const landed = await platformResolveRedirect(rawUrl);
    const videoId = toutiaoExtractId(landed);
    if (!videoId) return output(400, "无法解析视频 ID");

    let html;
    try {
        const res = await platformFetch(`https://www.toutiao.com/video/${videoId}`, {
            headers: {"user-agent": TOUTIAO_UA, "accept-language": "zh-CN,zh;q=0.9"},
        });
        html = await res.text();
    } catch (error) {
        return output(500, `今日头条请求失败：${safeErrorMessage(error)}`);
    }

    const marker = '<script id="RENDER_DATA" type="application/json">';
    const pos = html.indexOf(marker);
    if (pos === -1) return output(404, "无法找到数据");
    const rest = html.slice(pos + marker.length);
    const end = rest.indexOf("</script>");
    if (end === -1) return output(404, "无法正确提取JSON数据，未找到结束标签");

    let parsed;
    try {
        parsed = JSON.parse(safeDecode(rest.slice(0, end)));
    } catch {
        return output(404, "JSON解析失败");
    }
    const data = parsed && parsed.data;
    const initial = isObject(data) && isObject(data.initialVideo) ? data.initialVideo : null;
    if (!data || !data.itemId || !initial) {
        return output(404, "当前分享链接已失效！");
    }

    const cell = isObject(initial.itemCell) ? initial.itemCell : {};
    const info = isObject(cell.userInfo) ? cell.userInfo : {};
    const play = isObject(initial.videoPlayInfo) ? initial.videoPlayInfo : {};
    const list = Array.isArray(play.video_list) ? play.video_list : [];
    const pick = (isObject(list[2]) && list[2].main_url) || (isObject(list[1]) && list[1].main_url) || "";

    const media = emptyMedia("video");
    media.title = stringValue(initial.title || info.description);
    media.desc = stringValue(info.description);
    media.author = {
        name: stringValue(info.name),
        id: stringValue(info.userID),
        avatar: toHttps(stringValue(info.avatarURL)) || "",
    };
    media.cover = toHttps(stringValue(initial.coverUrl)) || "";
    media.url = toHttps(pick) || null;
    media.quality = isObject(list[2]) && list[2].main_url ? "" : "low";

    const music = isObject(cell.videoAbility) && isObject(cell.videoAbility.music) ? cell.videoAbility.music : {};
    media.music = {
        title: stringValue(music.title || music.music_name),
        author: stringValue(music.user_name || music.author),
        url: toHttps(stringValue(music.play_url || music.url)) || "",
        cover: "",
    };
    media.extra = {item_id: stringValue(data.itemId), video_type: stringValue(data.videoType)};

    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    return output(200, "解析成功", finalizeMedia(media));
}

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

/**
 * 微博视频解析模块（平台无关）。移植自 api/weibo.php。
 * 免登录、无签名：POST weibo.com/tv/api/component 取 Component_Play_Playinfo。
 * 由 build.py 内联进 handleParse 的 IIFE，函数声明提升后对主分派可见。
 */

/** 从微博链接提取视频 oid（fid）。t.cn 短链先跟随跳转。 */
async function weiboVideoId(url) {
    let current = String(url || "").trim();
    // 老式纯 mid 格式（数字:数字，无 URL 前缀）：PHP weibo_v.php 直接接受
    if (!/^https?:\/\//i.test(current) && /^\d+:\d+$/.test(current)) return current;
    let parsed;
    try { parsed = new URL(current); } catch { return ""; }

    if (/t\.cn$/i.test(parsed.hostname)) {
        current = await platformResolveRedirect(current);
        try { parsed = new URL(current); } catch { return ""; }
    }

    let id = parsed.searchParams.get("fid") || "";
    if (!id) {
        // PHP 用 preg_match('/fid=(.*)/', $url) 从原始串抓，兼容 fragment / 非标准 query
        const m = current.match(/[?&#]fid=([^&#/\s]+)/i);
        if (m) id = m[1];
    }
    if (!id) {
        const m = current.match(/weibo\.com\/tv\/(?:show|v)\/([^?&#/]+)/i);
        if (m) id = m[1];
    }
    if (!id) {
        // m.weibo.cn 的 mid（数字:数字）形态
        const m = current.match(/\d+:\d+/);
        if (m) id = m[0];
    }
    return id;
}

/** 质量字符串 → 契约 quality 描述与优先级。 */
function weiboQuality(label) {
    if (/2K/i.test(label)) return {quality: "2K", priority: 4};
    if (/1080/i.test(label)) return {quality: "1080p", priority: 3};
    if (/720/i.test(label)) return {quality: "720p", priority: 2};
    if (/480/i.test(label)) return {quality: "480p", priority: 1};
    if (/360/i.test(label)) return {quality: "360p", priority: 0};
    return {quality: "", priority: -1};
}

async function parseWeibo(rawUrl) {
    const oid = await weiboVideoId(rawUrl);
    if (!oid) return output(404, "无法从链接中提取微博视频 ID");

    const api = `https://weibo.com/tv/api/component?page=${encodeURIComponent(`/tv/show/${oid}`)}`;
    const payload = "data=" + encodeURIComponent(JSON.stringify({Component_Play_Playinfo: {oid}}));
    let text;
    try {
        const res = await platformFetch(api, {
            method: "POST",
            headers: {
                "content-type": "application/x-www-form-urlencoded",
                "user-agent": DEFAULT_UA,
                referer: "https://weibo.com/",
                origin: "https://weibo.com",
            },
            body: payload,
        });
        text = await res.text();
    } catch (error) {
        return output(500, `微博接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "微博接口返回非 JSON 数据"); }
    if (json && json.code !== 100000) {
        return output(404, "解析失败，视频不存在或接口已失效");
    }
    const info = json && json.data && json.data.Component_Play_Playinfo;
    if (!info || typeof info !== "object") {
        return output(404, "微博接口未返回播放信息");
    }

    const media = emptyMedia("video");
    media.title = stringValue(info.title);
    media.desc = media.title;
    media.author = {
        name: stringValue(info.author),
        id: stringValue(info.author_id),
        avatar: toHttps(stringValue(info.avatar)) || "",
    };
    media.cover = toHttps(stringValue(info.cover_image)) || "";

    // urls: { 质量标签: 相对地址(//...) }，按清晰度选最优主地址，其余进 video_backup。
    const backups = [];
    let best = null;
    if (info.urls && typeof info.urls === "object") {
        for (const [label, raw] of Object.entries(info.urls)) {
            const full = toHttps("https:" + String(raw).replace(/^https?:/, "")) || "";
            if (!full) continue;
            const q = weiboQuality(label);
            backups.push({label: String(label), quality: q.quality, url: full});
            if (!best || q.priority > best.priority) best = {...q, url: full, label: String(label)};
        }
    }
    if (!best) return output(404, "微博接口未返回可用播放地址");
    media.url = best.url;
    media.quality = best.quality;
    media.video_backup = backups
        .filter((b) => b.url !== media.url)
        .map((b) => ({label: b.label, quality: b.quality, url: b.url}));

    const dur = Number(info.duration_time);
    if (Number.isFinite(dur) && dur > 0) media.duration = dur;

    media.extra = {
        play_count: info.play_count ?? "",
        reposts_count: info.reposts_count ?? "",
        comments_count: info.comments_count ?? "",
        attitudes_count: info.attitudes_count ?? "",
        ip_info: stringValue(info.ip_info_str),
        date: stringValue(info.date),
    };

    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 小红书视频/图文/实况解析模块（平台无关）。移植自 api/xiaohongshu/XiaohongshuParser.php。
 * 免登录、无签名：抓页面 window.__INITIAL_STATE__，必要时用 xsec_token 走 discovery/item 页。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

const XHS_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/122.0.0.0";
const XHS_UA_MOBILE = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36 EdgA/143.0.0.0";
const XHS_REFERER = "https://www.xiaohongshu.com/";

async function xhsExtractId(url) {
    let current = String(url).replace(/xhs\.com/g, "xhslink.com");
    let parsed;
    try { parsed = new URL(current); } catch { return {id: "", url: current}; }
    if (parsed.hostname !== "www.xiaohongshu.com") {
        current = await platformResolveRedirect(current);
    }
    const patterns = [
        /\/discovery\/item\/([a-zA-Z0-9]+)/,
        /\/explore\/([a-zA-Z0-9]+)/,
        /\/item\/([a-zA-Z0-9]+)/,
        /\/note\/([a-zA-Z0-9]+)/,
    ];
    for (const re of patterns) {
        const m = current.match(re);
        if (m) return {id: m[1], url: current};
    }
    return {id: "", url: current};
}

async function xhsFetch(url, ua) {
    const res = await platformFetch(url, {
        headers: {
            "user-agent": ua || XHS_UA,
            accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
            "accept-language": "zh-CN,zh;q=0.9,en;q=0.8",
            referer: XHS_REFERER,
        },
    });
    return res.text();
}

/** 去水印图片 URL 重写。 */
function xhsImageUrl(url) {
    let raw = stringValue(url);
    if (!raw) return "";
    // 多个 URL 粘连：按 http 出现处切开，逐个处理
    if (/3http/.test(raw) && !/^http/.test(raw)) {
        const parts = raw.split(/(?=3http)/).map((u) => xhsImageUrl(u.replace(/^3http/, "http")));
        return parts.join("");
    }
    let m = raw.match(/\/oss-sg\/([a-zA-Z0-9_]+)\/([a-zA-Z0-9]+)!/)
        || raw.match(/\/([a-zA-Z0-9_]+)\/([a-zA-Z0-9]+)!/);
    if (m && !/^[a-f0-9]{32}$/.test(m[1]) && !/^\d+$/.test(m[1])) {
        return `https://sns-img-hw.xhscdn.com/${m[1]}/${m[2]}?imageView2/2/w/0/format/jpg`;
    }
    m = raw.match(/(notes_pre_post|spectrum|notes_uhdr)\/([a-zA-Z0-9]+)/);
    if (m) return `https://sns-img-hw.xhscdn.com/${m[1]}/${m[2]}?imageView2/2/w/0/format/jpg`;
    m = raw.match(/\/([a-zA-Z0-9]+)!/);
    if (m) return `https://ci.xiaohongshu.com/${m[1]}?imageView2/2/w/0/format/jpg`;
    return raw;
}

function xhsFindNote(state, id) {
    if (!state || typeof state !== "object") return null;
    const map = state.note && state.note.noteDetailMap;
    if (map && map[id] && map[id].note) return map[id].note;
    const nd = state.noteData && state.noteData.data && state.noteData.data.noteData;
    return nd || null;
}

function xhsStreams(note) {
    const stream = note && note.video && note.video.media && note.video.media.stream;
    const out = [];
    for (const codec of ["h265", "h264"]) {
        const list = stream && Array.isArray(stream[codec]) ? stream[codec] : [];
        for (const s of list) {
            if (s && s.masterUrl) out.push({...s, _codec: codec});
        }
    }
    out.sort((a, b) => {
        if (a._codec !== b._codec) return a._codec === "h265" ? -1 : 1;
        const ba = Number(a.avgBitrate || a.videoBitrate || 0);
        const bb = Number(b.avgBitrate || b.videoBitrate || 0);
        return bb - ba;
    });
    return out;
}

function xhsFormatNote(note, id) {
    if (!note) return null;
    let type = stringValue(note.type || "image");
    if (type === "normal") type = "image";

    const media = emptyMedia(type === "video" ? "video" : "image");
    media.type = type;
    media.title = stringValue(note.title);
    media.desc = stringValue(note.desc);
    const user = note.user || {};
    media.author = {
        name: stringValue(user.nickname || user.nickName),
        id: stringValue(user.userId),
        avatar: toHttps(stringValue(user.avatar)) || "",
    };

    // 封面
    let coverUrl = "";
    const imgList = Array.isArray(note.imageList) ? note.imageList : [];
    if (imgList.length) {
        const f = imgList[0] || {};
        coverUrl = f.urlPre || f.urlDefault || f.url || "";
    }
    const vid = note.video || {};
    if (!coverUrl && type === "video" && vid.image && vid.image.thumbnailFileid) {
        coverUrl = "https://sns-img-hw.xhscdn.com/" + vid.image.thumbnailFileid;
    }
    if (!coverUrl && note.cover && note.cover.url) coverUrl = note.cover.url;
    if (!coverUrl && note.cover && note.cover.fileId) {
        coverUrl = "https://sns-img-hw.xhscdn.com/" + note.cover.fileId + "?imageView2/2/w/0/format/jpg";
    }
    media.cover = xhsImageUrl(coverUrl);

    // 视频
    if (type === "video") {
        const streams = xhsStreams(note);
        if (streams.length) {
            media.url = toHttps(streams[0].masterUrl) || null;
            media.video_backup = streams.slice(1).map((s) => ({label: s._codec, quality: "", url: toHttps(s.masterUrl)}));
        } else if (vid.consumer && vid.consumer.originVideoKey) {
            media.url = toHttps("https://sns-video-bd.xhscdn.com/" + vid.consumer.originVideoKey);
        }
    }

    // 图片 + 实况
    if (imgList.length) {
        for (const img of imgList) {
            const iu = img.url || img.urlDefault || img.urlPre;
            if (iu) media.images.push(xhsImageUrl(iu));
            const liveStream = (img.stream && img.stream.h264 && img.stream.h264[0] && img.stream.h264[0].masterUrl)
                || (img.stream && img.stream.h265 && img.stream.h265[0] && img.stream.h265[0].masterUrl);
            if (liveStream) {
                media.live_photo.push({image: xhsImageUrl(iu || ""), video: toHttps(liveStream)});
            }
        }
        if (media.live_photo.length) media.type = "live";
        if (media.type !== "video") media.url = null;
    }

    media.create_time = Number(note.time) ? Math.floor(Number(note.time) / 1000) : 0;
    media.extra = {note_id: stringValue(note.noteId || id), type: stringValue(note.type)};
    return finalizeMedia(media);
}

function xhsExtractFromHtml(html, id) {
    const state = extractScriptJson(html, "__INITIAL_STATE__");
    const note = xhsFindNote(state, id);
    return note ? xhsFormatNote(note, id) : null;
}

async function parseXiaohongshu(rawUrl) {
    let {id, url} = await xhsExtractId(rawUrl);
    if (!id) return output(400, "链接格式错误，无法提取笔记 ID");

    let html = await xhsFetch(url, XHS_UA);
    let media = xhsExtractFromHtml(html, id);

    // 备用 UA 重试
    if (!media) {
        html = await xhsFetch(url, XHS_UA_MOBILE);
        media = xhsExtractFromHtml(html, id);
    }

    // 取 xsec_token 走 discovery/item 页
    if (!media) {
        let token = "";
        const m1 = html.match(/token=(.*?)&/);
        const m2 = html.match(/"xsec_token":\s*"([^"]+)"/);
        token = m1 ? m1[1] : (m2 ? m2[1] : "");
        if (token) {
            const apiUrl = `https://www.xiaohongshu.com/discovery/item/${id}?app_platform=android&ignoreEngage=true&app_version=8.69.5&share_from_user_hidden=true&xsec_source=app_share&type=video&xsec_token=${encodeURIComponent(token)}`;
            const apiHtml = await xhsFetch(apiUrl, XHS_UA_MOBILE);
            media = xhsExtractFromHtml(apiHtml, id);
        }
    }

    if (!media) return output(404, "解析失败，未找到有效笔记内容（可能需要 Cookie）");
    return output(200, "解析成功", media);
}

/**
 * 最右视频解析模块（平台无关）。移植自 api/zuiyou.php。
 * 免登录：POST share.xiaochuankeji.cn/planck/share/post/detail_h5。
 * 由 build.py 内联进 handleParse 的 IIFE。
 */

/** 从 URL（必要时跟随重定向）提取 pid。 */
async function zuiyouPid(rawUrl) {
    let pid = "";
    try { pid = new URL(rawUrl).searchParams.get("pid") || ""; } catch { /* ignore */ }
    if (pid) return pid;
    const landed = await platformResolveRedirect(rawUrl);
    try { pid = new URL(landed).searchParams.get("pid") || ""; } catch { /* ignore */ }
    return pid;
}

async function parseZuiyou(rawUrl) {
    const pid = await zuiyouPid(rawUrl);
    if (!pid) return output(404, "找不到有效的 pid 参数（包括重定向后）");

    let text;
    try {
        const res = await platformFetch("https://share.xiaochuankeji.cn/planck/share/post/detail_h5", {
            method: "POST",
            headers: {
                "content-type": "application/json",
                "accept": "application/json",
                "user-agent": DEFAULT_UA,
            },
            body: JSON.stringify({pid: parseInt(pid, 10) || pid, h_av: "5.2.13.011"}),
        });
        text = await res.text();
    } catch (error) {
        return output(500, `最右接口请求失败：${safeErrorMessage(error)}`);
    }

    let json;
    try { json = JSON.parse(text); } catch { return output(500, "最右接口返回非 JSON 数据"); }
    const post = json && json.data && json.data.post;
    if (!isObject(post)) return output(404, "最右接口未返回帖子数据");

    const member = isObject(post.member) ? post.member : {};
    const imgs = Array.isArray(post.imgs) ? post.imgs : [];
    const firstImg = isObject(imgs[0]) ? imgs[0] : {};
    const videos = isObject(post.videos) ? post.videos : {};
    const vid = firstImg.id;
    const videoObj = isObject(videos[vid]) ? videos[vid] : null;

    const media = emptyMedia(videoObj ? "video" : "image");
    media.title = stringValue(post.content);
    media.desc = media.title;
    const originUrls = member.avatar_urls && member.avatar_urls.origin && member.avatar_urls.origin.urls;
    media.author = {
        name: stringValue(member.name),
        id: stringValue(member.uid || member.id),
        avatar: toHttps(stringValue(Array.isArray(originUrls) ? originUrls[0] : "")) || "",
    };

    const imgUrls = firstImg.urls && firstImg.urls["540_webp"] && firstImg.urls["540_webp"].urls;
    media.cover = toHttps(stringValue(Array.isArray(imgUrls) ? imgUrls[0] : "")) || "";

    if (videoObj) {
        media.url = toHttps(stringValue(videoObj.url)) || null;
        media.extra = {vid: stringValue(vid)};
    } else {
        const images = [];
        for (const img of imgs) {
            const list = img && img.urls && img.urls["540_webp"] && img.urls["540_webp"].urls;
            const u = stringValue(Array.isArray(list) ? list[0] : "");
            if (u) images.push(u);
        }
        media.images = images;
        media.url = images[0] || null;
    }

    if (!media.url) return output(404, "解析失败，未找到有效播放地址");
    return output(200, "解析成功", finalizeMedia(media));
}

/**
 * 抖音解析核心（平台无关）
 * 源自原项目 api/douyin-cloudflare workers/workers.js
 * 对外暴露 handleParse(request) -> Promise<Response>
 * Cloudflare Workers / Pages、EdgeOne Pages / Workers 共用此模块。
 */
/**
 *@Author: JH-Ahua
 *@CreateTime: 2026/4/14 10:41
 *@email: admin@bugpk.com
 *@blog: www.jiuhunwl.cn
 *@Api: api.bugpk.com
 *@tip: 抖音解析cloudflare workers版
 */
const DEFAULT_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36";

// 详情接口专用移动端 UA：配合 api.amemv.com 免 Cookie 详情接口使用（视频/图集/实况通用）

const REDIRECT_DONE_HOSTS = {
    "www.douyin.com": true,
};

const PLATFORM_HOSTS = {
    "www.douyin.com": true,
    "www.iesdouyin.com": true,
};

// 多平台分派：按域名（含短链域名）把链接归到对应解析模块。
// 抖音走本文件原有的 parseShareText，其余平台走 platforms/ 里的模块。
const PLATFORM_KEY_PATTERNS = [
    [/(^|\.)(douyin\.com|iesdouyin\.com)$/i, "douyin"],
    [/(^|\.)(weibo\.com|weibo\.cn|t\.cn)$/i, "weibo"],
    [/(^|\.)(bilibili\.com|b23\.tv)$/i, "bilibili"],
    [/(^|\.)(kuaishou\.com|gifshow\.com|kwai\.com)$/i, "kuaishou"],
    [/(^|\.)(xiaohongshu\.com|xhslink\.com|xhs\.com)$/i, "xiaohongshu"],
    [/(^|\.)(doubao\.com)$/i, "doubao"],
    [/(^|\.)(jimeng\.jianying\.com)$/i, "jimeng"],
    [/(^|\.)(toutiao\.com|toutiaovideo\.com|ixigua\.com)$/i, "toutiao"],
    [/(^|\.)(xiaochuankeji\.cn|zuiyou\.com)$/i, "zuiyou"],
    [/(^|\.)(pipix\.com)$/i, "pixia"],
    [/(^|\.)(pipigx\.com|ippzone\.com)$/i, "pigx"],
    [/(^|\.)(music\.163\.com|163cn\.tv|163\.com)$/i, "wangyiyun"],
];

function detectPlatformKey(url) {
    const h = host(url);
    if (!h) return null;
    // 豆包对话页与豆包视频分享同域名，按路径优先区分：/chat/ /thread/ 走对话页提取。
    if (/(^|\.)doubao\.com$/i.test(h) && /\/(chat|thread)\//i.test(url)) {
        return "doubao-duihua";
    }
    for (const [re, key] of PLATFORM_KEY_PATTERNS) {
        if (re.test(h)) return key;
    }
    return null;
}

// 平台解析函数映射。函数由 platforms/*.js 内联提供，声明提升后在作用域内可用。
const PLATFORM_PARSERS = {
    weibo: (url) => parseWeibo(url),
    bilibili: (url) => parseBilibili(url),
    kuaishou: (url) => parseKuaishou(url),
    xiaohongshu: (url) => parseXiaohongshu(url),
    doubao: (url) => parseDoubao(url),
    jimeng: (url) => parseJimeng(url),
    toutiao: (url) => parseToutiao(url),
    zuiyou: (url) => parseZuiyou(url),
    pixia: (url) => parsePixia(url),
    pigx: (url) => parsePigx(url),
    "doubao-duihua": (url) => parseDoubaoDuihua(url),
    wangyiyun: (url) => parseWangyiyun(url),
};

const CORS_HEADERS = {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "Content-Type",
    "cache-control": "no-cache, no-store, must-revalidate",
    "content-type": "application/json; charset=utf-8",
};

// 原画播放地址模板：传入 vid 拼接后 302 即为原画直链
const ORIGINAL_PLAY_ENDPOINT = "https://aweme.snssdk.com/aweme/v1/play/";
// 批量转换 vid 时的并发数与单次上限（防止超出 Workers 子请求配额，超出的回退拼接地址）
const VID_RESOLVE_CONCURRENCY = 8;
const VID_RESOLVE_MAX_COUNT = 30;

async function handleParse(request, env) {
        const denied = checkAccess(request, env, CORS_HEADERS);
        if (denied) return denied;

        if (request.method === "OPTIONS") {
            return new Response(null, {status: 204, headers: CORS_HEADERS});
        }

        try {
            const input = await getInputUrl(request);
            if (!input) {
                return jsonResponse(400, "请输入抖音链接");
            }

            const result = await parseShareText(input);
            return new Response(JSON.stringify(result), {
                status: result.code >= 500 ? 500 : 200,
                headers: CORS_HEADERS,
            });
        } catch (error) {
            return new Response(
                JSON.stringify(output(500, `服务异常：${safeErrorMessage(error)}`)),
                {
                    status: 500,
                    headers: CORS_HEADERS,
                }
            );
        }
}

async function getInputUrl(request) {
    const url = new URL(request.url);
    const fromQuery = url.searchParams.get("url");
    if (fromQuery && fromQuery.trim()) {
        return fromQuery.trim();
    }

    if (request.method === "POST") {
        const contentType = request.headers.get("content-type") || "";

        if (contentType.includes("application/json")) {
            const body = await request.json().catch(() => null);
            if (body && typeof body.url === "string" && body.url.trim()) {
                return body.url.trim();
            }
        }

        if (
            contentType.includes("application/x-www-form-urlencoded") ||
            contentType.includes("multipart/form-data")
        ) {
            const form = await request.formData().catch(() => null);
            const value = form?.get("url");
            if (typeof value === "string" && value.trim()) {
                return value.trim();
            }
        }

        if (contentType.startsWith("text/plain")) {
            const text = (await request.text().catch(() => "")).trim();
            if (text) {
                return text;
            }
        }
    }

    return "";
}

async function parseShareText(text) {
    const shareUrl = extractFirstUrl(text);
    if (!shareUrl) {
        // 微博老式纯 mid 格式（数字:数字，无 URL 前缀），兼容 api/weibo_v.php
        if (/^\s*\d+:\d+\s*$/.test(text)) {
            try {
                return await parseWeibo(text.trim());
            } catch (error) {
                return output(500, `解析失败：${safeErrorMessage(error)}`);
            }
        }
        return output(400, "未在文本中识别到有效链接");
    }

    // 多平台分派：先按原始 URL 域名判定平台，非抖音交给对应模块。
    // 放在 followRedirectsToPlatform 之前，避免抖音专用的重定向逻辑拦掉其它平台短链。
    const platformKey = detectPlatformKey(shareUrl);
    if (platformKey && platformKey !== "douyin") {
        const parser = PLATFORM_PARSERS[platformKey];
        if (parser) {
            try {
                return await parser(shareUrl);
            } catch (error) {
                return output(500, `解析失败：${safeErrorMessage(error)}`);
            }
        }
    }

    const resolved = await followRedirectsToPlatform(shareUrl);
    if (!resolved) {
        return output(400, "无法解析重定向或链接不属于抖音");
    }

    const resolvedHost = host(resolved);
    if (!resolvedHost || !PLATFORM_HOSTS[resolvedHost]) {
        return output(400, "该链接不是抖音网页链接");
    }

    const realUrl = extractVideoAddress(resolved);
    const awemeId = getVideoId(realUrl);
    if (!awemeId) {
        return output(400, `链接格式错误，无法提取ID。处理后的链接: ${realUrl}`);
    }

    const detailResult = await fetchAwemeDetail(awemeId);
    if (!detailResult.ok) {
        const data = detailResult.reason ? {reason: detailResult.reason} : {};
        return output(500, detailResult.reason ? `请求失败（${detailResult.reason}）` : "请求失败", data);
    }

    const payload = await buildLegacyFormatData(detailResult.detail.aweme_detail, awemeId);
    const ok =
        (payload.type === "video" && payload.url) ||
        ((payload.type === "image" || payload.type === "live") &&
            Array.isArray(payload.images) &&
            payload.images.length > 0);

    if (!ok) {
        return output(404, "解析失败，未找到有效内容", []);
    }

    return output(200, "解析成功", payload);
}

function output(code, msg, data = []) {
    return {code, msg, data};
}

function jsonResponse(code, msg, data = []) {
    return new Response(JSON.stringify(output(code, msg, data)), {
        status: code >= 500 ? 500 : 200,
        headers: CORS_HEADERS,
    });
}

function safeErrorMessage(error) {
    if (error instanceof Error && error.message) {
        return error.message;
    }
    return String(error || "unknown");
}

function extractFirstUrl(text) {
    const match = text.match(
        /\bhttps?:\/\/(?:www\.|[-a-zA-Z0-9.@:%_+~#=]{1,256}\.[a-zA-Z0-9()]{1,6})\b(?:[-a-zA-Z0-9()@:%_+.~#?&/=]*)?/i
    );
    return match ? match[0] : null;
}

async function followRedirectsToPlatform(startUrl, max = 8) {
    let current = startUrl;
    for (let i = 0; i < max; i += 1) {
        const currentHost = host(current);
        if (currentHost && REDIRECT_DONE_HOSTS[currentHost]) {
            return current;
        }

        const next = await requestLocation(current);
        if (!next) {
            break;
        }
        current = next;
    }

    const finalHost = host(current);
    return finalHost && PLATFORM_HOSTS[finalHost] ? current : null;
}

async function requestLocation(url) {
    const response = await fetch(url, {
        method: "GET",
        redirect: "manual",
        headers: {
            "user-agent": DEFAULT_UA,
            accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
            "accept-language": "zh-CN,zh;q=0.9",
        },
    }).catch(() => null);

    if (!response || response.status < 300 || response.status >= 400) {
        return null;
    }

    const location = response.headers.get("location");
    if (!location) {
        return null;
    }

    try {
        return new URL(location, url).toString();
    } catch {
        return null;
    }
}

function buildOriginalPlayUrl(vid, ratio = "default") {
    if (!vid) {
        return null;
    }
    return `${ORIGINAL_PLAY_ENDPOINT}?video_id=${encodeURIComponent(String(vid))}&ratio=${ratio}&line=0`;
}

// 原画核心逻辑：传入视频 vid，请求原画播放端点，302 直出原画 CDN 直链
// 这个破原画接口竟然还有人卖四位数，真是穷疯了
async function resolveOriginalVideoUrl(vid, ratio = "default") {
    const fallbackUrl = buildOriginalPlayUrl(vid, ratio);
    if (!fallbackUrl) {
        return null;
    }

    let current = fallbackUrl;
    try {
        for (let i = 0; i < 3; i += 1) {
            const next = await requestLocation(current);
            if (!next) {
                break;
            }
            current = next;
        }
    } catch {
        return fallbackUrl;
    }

    return current === fallbackUrl ? fallbackUrl : toHttps(current) || fallbackUrl;
}

// 从 video 信息中提取 vid（优先 play_addr.uri，兼容 playAddr[0].uri 与 video.uri）
function extractVidFromVideoInfo(videoInfo) {
    if (!isObject(videoInfo)) {
        return null;
    }
    if (isObject(videoInfo.play_addr) && videoInfo.play_addr.uri) {
        return String(videoInfo.play_addr.uri);
    }
    if (Array.isArray(videoInfo.playAddr) && isObject(videoInfo.playAddr[0]) && videoInfo.playAddr[0].uri) {
        return String(videoInfo.playAddr[0].uri);
    }
    if (typeof videoInfo.uri === "string" && videoInfo.uri) {
        return videoInfo.uri;
    }
    return null;
}

// 批量转换 vid：去重 + 缓存 + 并发控制 + 数量上限，超出上限的 vid 不在结果中（由调用方回退拼接地址）
async function resolveVidBatch(vidList) {
    const uniqueVids = [...new Set(vidList.filter(Boolean))];
    const limitedVids = uniqueVids.slice(0, VID_RESOLVE_MAX_COUNT);
    const cache = new Map();
    if (!limitedVids.length) {
        return cache;
    }

    let index = 0;
    const workers = Array.from(
        {length: Math.min(VID_RESOLVE_CONCURRENCY, limitedVids.length)},
        async () => {
            while (index < limitedVids.length) {
                const vid = limitedVids[index];
                index += 1;
                cache.set(vid, await resolveOriginalVideoUrl(vid));
            }
        }
    );
    await Promise.all(workers);
    return cache;
}

function extractVideoAddress(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        return url;
    }

    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    const normalized = `${parsed.protocol}//${parsed.host}${cleanPath}`;

    if (
        parsed.host === "www.douyin.com" ||
        parsed.host === "www.iesdouyin.com"
    ) {
        const modalId = parsed.searchParams.get("modal_id");
        if (modalId) {
            return `${normalized}?modal_id=${encodeURIComponent(modalId)}`;
        }
    }

    return normalized;
}

function getVideoId(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        return null;
    }

    for (const key of ["vid", "id", "modal_id", "v", "s", "pid"]) {
        const value = parsed.searchParams.get(key);
        if (value) {
            return value;
        }
    }

    const parts = parsed.pathname.split("/").filter(Boolean);
    let last = parts[parts.length - 1];
    if (!last) {
        return null;
    }
    if (last.endsWith(".html")) {
        last = last.slice(0, -5);
    }
    return last || null;
}

async function fetchAwemeDetail(awemeId) {
    // 游客 Cookie 签名详情接口：www.douyin.com/aweme/v1/web/aweme/detail/。
    // signedGet 内部用游客 seed（ttwid/UIFID_TEMP）组 Cookie、a_bogus + secsdk 签名，
    // 失败自动切换下一个 seed 重试。视频返回 play_addr.uri + bit_rate，图集返回
    // images[].url_list（原图），实况另含 images[].video，三种类型通用。
    if (typeof awemeId !== "string" || !/^[1-9][0-9]{15,19}$/.test(awemeId)) {
        return {ok: false, reason: "请输入作品 aweme_id，而不是合集 mix_id"};
    }
    try {
        const json = await signedGet("/aweme/v1/web/aweme/detail/", {
            fields: [
                ["aweme_id", awemeId],
                ["request_source", "600"],
                ["origin_type", "video_page"],
            ],
            referer: `${DY_WWW}/video/${awemeId}`,
        });
        const detail = json && json.aweme_detail;
        if (!detail || typeof detail !== "object" || Array.isArray(detail)) {
            const reason = json && json.status_code === 5
                ? "作品不存在、已删除或暂不可见"
                : "详情接口未返回 aweme_detail（不能据此断言作品已删除）";
            return {ok: false, reason};
        }
        if (String(detail.aweme_id || "") !== awemeId) {
            return {ok: false, reason: "详情接口返回的作品 ID 不匹配"};
        }
        // 保留完整上游对象，继续交给原有媒体选取/格式化流程；此处不裁剪图文和实况。
        return {ok: true, detail: json};
    } catch (error) {
        return {ok: false, reason: `详情请求失败：${safeErrorMessage(error)}`};
    }
}

async function buildLegacyFormatData(detail, fallbackVideoId) {
    const title = stringValue(detail?.desc);

    const authorArr = isObject(detail?.author) ? detail.author : {};
    const avatarThumb = isObject(authorArr.avatar_thumb) ? authorArr.avatar_thumb : {};
    const avatars = Array.isArray(avatarThumb.url_list) ? avatarThumb.url_list : [];
    const author = {
        name: stringValue(authorArr.nickname),
        id: stringValue(authorArr.uid || authorArr.unique_id || authorArr.short_id),
        avatar: stringValue(avatars[0]),
    };

    const music = isObject(detail?.music) ? detail.music : {};
    const musicPlay = isObject(music.play_url) ? music.play_url : {};
    const musicCoverSource = isObject(music.cover_thumb)
        ? music.cover_thumb
        : isObject(music.cover_thumb_medium)
            ? music.cover_thumb_medium
            : {};
    const musicOut = {
        title: stringValue(music.title || music.music_name),
        author: stringValue(music.author || music.owner_nickname),
        url: toHttps(stringValue(Array.isArray(musicPlay.url_list) ? musicPlay.url_list[0] : "")) || "",
        cover:
            toHttps(
                stringValue(
                    Array.isArray(musicCoverSource.url_list) ? musicCoverSource.url_list[0] : ""
                )
            ) || "",
    };

    const video = isObject(detail?.video) ? detail.video : null;
    // 契约要求秒：抖音原始 duration 为毫秒，>=1000 视为毫秒归一为秒
    let duration = video && Number.isFinite(Number(video.duration))
        ? Number(video.duration)
        : null;
    if (duration !== null && duration >= 1000) {
        duration = Math.round(duration / 1000 * 100) / 100;
    }

    const createTime = normalizeCreateTime(detail?.create_time ?? detail?.createTime);

    const result = {
        type: "unknown",
        title,
        desc: title,
        author,
        cover: "",
        url: null,
        quality: "",
        duration,
        size: 0,
        size_label: "",
        create_time: createTime,
        publish_time: formatPublishTime(createTime),
        video_backup: [],
        images: [],
        live_photo: [],
        music: musicOut,
        extra: {},
    };

    let images = Array.isArray(detail?.images) ? detail.images : [];
    if (!images.length && Array.isArray(detail?.image_list)) {
        images = detail.image_list;
    }

    if (images.length) {
        result.type = "image";
        const liveCandidates = [];
        for (const img of images) {
            if (!isObject(img)) {
                continue;
            }

            const imgUrl = pickImageListItemUrl(img);
            if (imgUrl) {
                result.images.push(imgUrl);
            }

            const videoInfo = isObject(img.video) ? img.video : {};
            let liveVideoUrl = extractLivePhotoVideoUrl(videoInfo);
            if (liveVideoUrl) {
                liveVideoUrl = toHttps(liveVideoUrl.replace(/playwm/g, "play")) || "";
            }
            if (imgUrl && liveVideoUrl) {
                liveCandidates.push({
                    image: imgUrl,
                    fallbackUrl: liveVideoUrl,
                    vid: extractVidFromVideoInfo(videoInfo),
                });
            }
        }

        // 多视频 vid 全部转 302 后的原画直链，拿不到的回退原地址
        const vidMap = await resolveVidBatch(liveCandidates.map((item) => item.vid));
        for (const item of liveCandidates) {
            const resolved = item.vid ? vidMap.get(item.vid) : null;
            result.live_photo.push({image: item.image, video: ensureVideoMimeType(resolved || item.fallbackUrl)});
        }

        if (result.live_photo.length) {
            result.type = "live";
        }
    } else {
        result.type = "video";
        const videoInfo = extractHighestQualityVideo(detail);

        let playUri = extractVidFromVideoInfo(video);
        let main = videoInfo.url;
        if (main) {
            main = toHttps(main.replace(/playwm/g, "play"));
        }

        // 原画优先：拿 vid 302 后的原画直链作为主地址；失败则回退原来的 main
        const resolvedOriginal = await resolveOriginalVideoUrl(playUri);
        if (resolvedOriginal) {
            if (main && main !== resolvedOriginal) {
                videoInfo.backup.unshift(main);
            }
            main = resolvedOriginal;
            // 只要主链接是原画 302 出来的，画质统一标 original
            result.quality = "original";
        } else if (videoInfo.gearName) {
            result.quality = videoInfo.gearName;
        }

        // 补齐 mime_type=video_mp4；主地址先归一，保证下面去重比较口径一致
        main = ensureVideoMimeType(main);

        if (main) {
            result.url = main;
            result.size = await probeVideoSize(main);
            result.size_label = formatSizeLabel(result.size);
        }

        const backups = [];
        for (const candidate of videoInfo.backup) {
            const converted = ensureVideoMimeType(toHttps(candidate.replace(/playwm/g, "play")));
            if (converted && converted !== result.url && !backups.includes(converted)) {
                backups.push(converted);
            }
        }
        result.video_backup = backups;

        result.video_id = playUri || fallbackVideoId;
    }

    const cover = pickCover(detail);
    result.cover = cover ? toHttps(cover) || "" : "";

    return result;
}

function pickImageListItemUrl(img) {
    let raw = "";
    if (Array.isArray(img.urlList) && typeof img.urlList[0] === "string") {
        raw = img.urlList[0];
    } else if (Array.isArray(img.url_list) && typeof img.url_list[0] === "string") {
        raw = img.url_list[0];
    } else if (Array.isArray(img.url_list) && img.url_list.length) {
        const last = img.url_list[img.url_list.length - 1];
        raw = typeof last === "string" ? last : "";
    }

    return raw ? toHttps(raw) : null;
}

function extractLivePhotoVideoUrl(videoInfo) {
    let liveVideoUrl = null;
    let v26Candidate = null;

    if (Array.isArray(videoInfo.playAddr)) {
        for (const addr of videoInfo.playAddr) {
            if (!isObject(addr) || typeof addr.src !== "string") {
                continue;
            }
            if (addr.src.includes("v3-web")) {
                liveVideoUrl = addr.src;
                break;
            }
            if (!v26Candidate && addr.src.includes("v26-web")) {
                v26Candidate = addr.src;
            }
        }

        if (!liveVideoUrl && v26Candidate) {
            liveVideoUrl = v26Candidate.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com");
        }

        if (!liveVideoUrl) {
            if (isObject(videoInfo.playAddr[1]) && typeof videoInfo.playAddr[1].src === "string") {
                liveVideoUrl = videoInfo.playAddr[1].src;
            } else if (isObject(videoInfo.playAddr[0]) && typeof videoInfo.playAddr[0].src === "string") {
                liveVideoUrl = videoInfo.playAddr[0].src;
            }
        }
    }

    if (!liveVideoUrl && isObject(videoInfo.play_addr) && Array.isArray(videoInfo.play_addr.url_list)) {
        let v26 = null;
        for (const candidate of videoInfo.play_addr.url_list) {
            if (typeof candidate !== "string") {
                continue;
            }
            if (candidate.includes("v3-web")) {
                liveVideoUrl = candidate;
                break;
            }
            if (!v26 && candidate.includes("v26-web")) {
                v26 = candidate;
            }
        }

        if (!liveVideoUrl && v26) {
            liveVideoUrl = v26.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com");
        }

        if (!liveVideoUrl) {
            if (typeof videoInfo.play_addr.url_list[1] === "string") {
                liveVideoUrl = videoInfo.play_addr.url_list[1];
            } else if (typeof videoInfo.play_addr.url_list[0] === "string") {
                liveVideoUrl = videoInfo.play_addr.url_list[0];
            }
        }
    }

    if (!liveVideoUrl && typeof videoInfo.playApi === "string" && videoInfo.playApi) {
        liveVideoUrl = videoInfo.playApi;
    }

    return liveVideoUrl || null;
}

function collectPlayUrlCandidatesFromBitRateItem(rateItem) {
    const candidates = [];

    if (Array.isArray(rateItem.playAddr)) {
        for (const item of rateItem.playAddr) {
            if (isObject(item) && typeof item.src === "string" && item.src) {
                candidates.push(item.src);
            }
        }
    }

    if (!candidates.length && isObject(rateItem.play_addr) && Array.isArray(rateItem.play_addr.url_list)) {
        for (const item of rateItem.play_addr.url_list) {
            if (typeof item === "string" && item) {
                candidates.push(item);
            }
        }
    }

    return candidates;
}

function extractHighestQualityVideo(detail) {
    const video = isObject(detail?.video) ? detail.video : {};
    let bitRateList = null;

    if (Array.isArray(video.bitRateList) && video.bitRateList.length) {
        bitRateList = [...video.bitRateList];
    } else if (Array.isArray(video.bit_rate) && video.bit_rate.length) {
        bitRateList = [...video.bit_rate];
    }

    let url = null;
    let gearName = "";
    const backup = [];

    if (bitRateList) {
        bitRateList.sort((a, b) => {
            const ba = isObject(a) ? Number(a.bitRate || a.bit_rate || 0) : 0;
            const bb = isObject(b) ? Number(b.bitRate || b.bit_rate || 0) : 0;
            return bb - ba;
        });

        for (const rateItem of bitRateList) {
            if (!isObject(rateItem)) {
                continue;
            }

            const candidates = collectPlayUrlCandidatesFromBitRateItem(rateItem);
            if (!candidates.length) {
                continue;
            }

            let v3Link = null;
            let v26Link = null;
            for (const candidate of candidates) {
                if (candidate.includes("v3-web")) {
                    v3Link = candidate;
                    break;
                }
                if (!v26Link && candidate.includes("v26-web")) {
                    v26Link = candidate;
                }
            }

            const currentBestUrl = v3Link
                ? v3Link
                : v26Link
                    ? v26Link.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com")
                    : candidates[0];

            if (!url) {
                url = currentBestUrl;
                gearName = stringValue(rateItem.gearName || rateItem.gear_name || "");
            }

            for (let candidate of candidates) {
                if (candidate.includes("v26-web")) {
                    candidate = candidate.replace(/:\/\/([^/]+)/, "://v26-luna.douyinvod.com");
                }
                if (candidate !== url && !backup.includes(candidate)) {
                    backup.push(candidate);
                }
            }

            if (url && backup.length) {
                break;
            }
        }
    }

    if (!url) {
        let uri = stringValue(video.uri);
        if (!uri && isObject(video.play_addr) && video.play_addr.uri) {
            uri = String(video.play_addr.uri);
        }

        let playApi =
            typeof video.playApi === "string" && video.playApi
                ? video.playApi
                : isObject(video.play_addr) && Array.isArray(video.play_addr.url_list) && typeof video.play_addr.url_list[0] === "string"
                    ? video.play_addr.url_list[0]
                    : "";

        if (playApi) {
            url = playApi.replace(/playwm/g, "play");
        } else if (uri) {
            // 原画兜底地址：buildLegacyFormatData 会用 vid 走 resolveOriginalVideoUrl 做 302 解析，失败回退此地址
            url = buildOriginalPlayUrl(uri);
        }

        const urlList = isObject(video.play_addr) && Array.isArray(video.play_addr.url_list)
            ? video.play_addr.url_list
            : [];
        if (urlList.length > 1) {
            urlList.forEach((link, index) => {
                if (index === 0 || typeof link !== "string") {
                    return;
                }
                const converted = link.replace(/playwm/g, "play");
                if (converted && converted !== url && !backup.includes(converted)) {
                    backup.push(converted);
                }
            });
        }
    }

    return {url, backup, gearName};
}

// 统一响应契约辅助：1024 进制 B/KB/MB/GB/TB，最多两位小数且不保留尾部 0
function formatSizeLabel(bytes) {
    const size = Number(bytes);
    if (!Number.isFinite(size) || size <= 0) {
        return "";
    }
    const units = ["B", "KB", "MB", "GB", "TB"];
    let value = size;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit += 1;
    }
    if (unit === 0) {
        return `${Math.round(value)}B`;
    }
    const label = value.toFixed(2).replace(/\.?0+$/, "");
    return `${label}${units[unit]}`;
}

// 发布时间归一化：秒级直用，毫秒级（>=1e12）除一次 1000，非法/超范围归 0
function normalizeCreateTime(value) {
    let ts = Number(value);
    if (!Number.isFinite(ts) || ts <= 0) {
        return 0;
    }
    if (ts >= 1000000000000) {
        ts = Math.floor(ts / 1000);
    } else {
        ts = Math.floor(ts);
    }
    if (ts < 1000000000 || ts > 4102444800) {
        return 0;
    }
    return ts;
}

// 固定东八区格式化为 YYYY-MM-DD HH:mm:ss，未知返回空串
function formatPublishTime(createTime) {
    if (!createTime) {
        return "";
    }
    try {
        const formatter = new Intl.DateTimeFormat("zh-CN", {
            timeZone: "Asia/Shanghai",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
        });
        const parts = formatter.formatToParts(new Date(createTime * 1000));
        const get = (type) => (parts.find((p) => p.type === type) || {}).value || "";
        return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")}`;
    } catch {
        return "";
    }
}

// 有界探测主视频真实字节大小：单次 HEAD、不下载正文，拿不到一律 0（契约允许未知）
async function probeVideoSize(url) {
    if (!url) {
        return 0;
    }
    try {
        const response = await fetch(url, {
            method: "HEAD",
            headers: {"user-agent": DEFAULT_UA},
        });
        if (!response.ok) {
            return 0;
        }
        const contentType = (response.headers.get("content-type") || "").toLowerCase();
        if (!contentType.includes("video") && !contentType.includes("octet-stream")) {
            return 0;
        }
        const length = Number(response.headers.get("content-length"));
        return Number.isFinite(length) && length > 0 ? Math.floor(length) : 0;
    } catch {
        return 0;
    }
}

function pickCover(detail) {
    const video = isObject(detail?.video) ? detail.video : null;

    if (video) {
        if (Array.isArray(video.originCover?.urlList) && video.originCover.urlList[0]) {
            return String(video.originCover.urlList[0]);
        }
        if (Array.isArray(video.origin_cover?.url_list) && video.origin_cover.url_list[0]) {
            return String(video.origin_cover.url_list[0]);
        }
        if (typeof video.originCover === "string") {
            return video.originCover;
        }
        if (Array.isArray(video.originCoverUrlList) && video.originCoverUrlList[0]) {
            return String(video.originCoverUrlList[0]);
        }

        if (isObject(video.cover)) {
            const line = video.cover.urlList?.[0] || video.cover.url_list?.[0] || "";
            if (typeof line === "string" && line) {
                return line;
            }
        }

        if (typeof video.cover === "string") {
            return video.cover;
        }
    }

    if (Array.isArray(detail?.cover?.url_list) && detail.cover.url_list[0]) {
        return String(detail.cover.url_list[0]);
    }

    if (video) {
        if (Array.isArray(video.dynamicCover?.urlList) && video.dynamicCover.urlList[0]) {
            return String(video.dynamicCover.urlList[0]);
        }
        if (Array.isArray(video.dynamic_cover?.url_list) && video.dynamic_cover.url_list[0]) {
            return String(video.dynamic_cover.url_list[0]);
        }
    }

    if (detail?.videoInfoRes?.item_list?.[0]?.video?.cover?.url_list?.[0]) {
        return String(detail.videoInfoRes.item_list[0].video.cover.url_list[0]);
    }

    let images = Array.isArray(detail?.images) ? detail.images : [];
    if (!images.length && Array.isArray(detail?.image_list)) {
        images = detail.image_list;
    }
    if (images.length && isObject(images[0]) && Array.isArray(images[0].url_list) && images[0].url_list[0]) {
        return String(images[0].url_list[0]);
    }

    return null;
}

function toHttps(url) {
    if (!url) {
        return null;
    }
    return url.startsWith("http://") ? `https://${url.slice(7)}` : url;
}

function host(url) {
    try {
        return new URL(url).host.toLowerCase();
    } catch {
        return null;
    }
}

function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function stringValue(value) {
    return typeof value === "string" ? value : value == null ? "" : String(value);
}

// 补齐视频直链的 mime_type=video_mp4（抖音 CDN 约定参数）：已存在该参数则原样返回。
// 只对 http(s) 地址生效；只做字符串追加，不用 URL 对象重写查询串——
// 抖音 CDN 直链带签名参数，重写会改变参数顺序与编码，可能破坏签名。
function ensureVideoMimeType(url) {
    const value = stringValue(url);
    if (!value || !/^https?:\/\//i.test(value)) {
        return value;
    }

    // fragment 不参与查询串判断，追加时要放在 fragment 之前
    const hashIndex = value.indexOf("#");
    const base = hashIndex === -1 ? value : value.slice(0, hashIndex);
    const fragment = hashIndex === -1 ? "" : value.slice(hashIndex);

    const questionIndex = base.indexOf("?");
    if (questionIndex !== -1) {
        for (const pair of base.slice(questionIndex + 1).split("&")) {
            if (safeDecode(pair.split("=")[0]) === "mime_type") {
                return value;
            }
        }
        return `${base}&mime_type=video_mp4${fragment}`;
    }

    return `${base}?mime_type=video_mp4${fragment}`;
}

function safeDecode(value) {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

/* 抖音表情码 → 图片 URL（取自 www.douyin.com/aweme/v1/web/emoji/list，
 * display_name 去方括号 → emoji_url.url_list[0]；带签名长效链接约 2036 年过期，
 * 直连无需 Referer/cookie）。由 catbus 数据表同步，改动需重新抓取表情表。
 * 由 build.py 内联进评论入口，用于在评论文本里把 [微笑] 等占位符替换为表情图。
 */
const DOUYIN_EMOJI_MAP = Object.freeze({
    "微笑": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/54a0f69dc150401a85ba8c20c1a05db1?lk3s=343af0a2&x-expires=2109574800&x-signature=kZmc7ImhXP1Y3NI1rqnGJkWMAOk%3D&from=876277922",
    "色": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/27a1d35dea9748ac8c14f6c2c9829965?lk3s=343af0a2&x-expires=2109574800&x-signature=Axpm8ZEH52mxXx5HyntRdOHkDqk%3D&from=876277922",
    "发呆": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/88ebe7b3f2e24729aa4de3ff33ae5731?lk3s=343af0a2&x-expires=2109574800&x-signature=tUKXSIcuV8rd0lbcg07TP0Y8HWc%3D&from=876277922",
    "酷拽": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/0fac43466165409a805b3b6e3547ccef?lk3s=343af0a2&x-expires=2109574800&x-signature=Gt6iI29wNtoP7n5iHzDYChlLFLc%3D&from=876277922",
    "抠鼻": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/accde8fa9fe04c5e8fa3f25d1ddb5584?lk3s=343af0a2&x-expires=2109574800&x-signature=AWj3ofCVuldavV97ZO2iMnkMh%2FM%3D&from=876277922",
    "流泪": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/2d8dc1e2bb8a417cab4130df2d10e478?lk3s=343af0a2&x-expires=2109574800&x-signature=6IkktZqVxkByw97vBB%2Faw7bDTxg%3D&from=876277922",
    "捂脸": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/357ac72b9b6449f7bd3005ff66678822?lk3s=343af0a2&x-expires=2109574800&x-signature=lrF28c0Tp1QkUZKIbe4NsM%2FXygc%3D&from=876277922",
    "发怒": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/156352b6879b4b5f96fd80434ff72c8e?lk3s=343af0a2&x-expires=2109574800&x-signature=0jXrsTTMUpeLm%2FHmcHqs9%2FQYTAs%3D&from=876277922",
    "呲牙": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/17bc9c4501784279b8e7d886832b0f28?lk3s=343af0a2&x-expires=2109574800&x-signature=o5cEVpBG98I2gYYmTA0Bb96B0Gc%3D&from=876277922",
    "尬笑": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/96744c9a302345d1b14d7e0a9951c7b9?lk3s=343af0a2&x-expires=2109574800&x-signature=BoBDEPXkYSnTuWa1j6LB37dfcJQ%3D&from=876277922",
    "害羞": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/d05cee2608fe4f998fef3f90de9466df?lk3s=343af0a2&x-expires=2109574800&x-signature=IU1ziyNu%2Bk%2B63bfjFX%2BMkL%2FNk0s%3D&from=876277922",
    "调皮": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/a921fa28653043c1bbf162abe017c99a?lk3s=343af0a2&x-expires=2109574800&x-signature=lrKLlIl5hFDZ%2BGuJf9nxPgvKj0k%3D&from=876277922",
    "舔屏": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/d99bd102d422484188b98e8889c0c330?lk3s=343af0a2&x-expires=2109574800&x-signature=8uSUwYUcZFKDAhgOSzkVSY3Ow%2F0%3D&from=876277922",
    "看": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/87c2ae45679c4cc4a35bd7182fd76935?lk3s=343af0a2&x-expires=2109574800&x-signature=6Vct9aXJU8x3VBzlYjvCfkAoo%2BM%3D&from=876277922",
    "爱心": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/427b632213784532a4076c3b0ab269fb?lk3s=343af0a2&x-expires=2109574800&x-signature=iWZcgKqtER8Lbn6NvEPfzRifRrI%3D&from=876277922",
    "比心": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/75b4e7e2405447959578f54d87811e35?lk3s=343af0a2&x-expires=2109574800&x-signature=4EYipQzoC6YMo08BCve8557%2FsJ8%3D&from=876277922",
    "赞": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/1a09f79a0e7e433eb2bc143c9f026d65?lk3s=343af0a2&x-expires=2109574800&x-signature=B57IYa9esSXXo6x5kskO0tv%2FSzg%3D&from=876277922",
    "鼓掌": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/15d1258bec8e4c9ea9687f1134bd5f65?lk3s=343af0a2&x-expires=2109574800&x-signature=W03YMRWSXArXXSp7KJ5Vxh8jxUM%3D&from=876277922",
    "感谢": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/fabab8b14ec64f669283287a4b7041cb?lk3s=343af0a2&x-expires=2109574800&x-signature=3x5BfGVhtkDlpR%2FQIeAjPv8xmcY%3D&from=876277922",
    "抱抱你": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/299f50b8f96640d5b349cc6cb4a76030?lk3s=343af0a2&x-expires=2109574800&x-signature=Udaj56Z3XAUQq%2BGlXSBl5LB1hAU%3D&from=876277922",
    "玫瑰": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/683fcd46faf148af99c90e36ccc4c013?lk3s=343af0a2&x-expires=2109574800&x-signature=a102mJn3ooPxOodhjHUvuweaq4Y%3D&from=876277922",
    "尴尬流汗": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/160eca1320584e2e87122e7d7ba72a53?lk3s=343af0a2&x-expires=2109574800&x-signature=xCDdbHL0EqSimjUZEZdBUNV8QBE%3D&from=876277922",
    "戳手手": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/4268c0b885ec4eae8e95dab8635ca215?lk3s=343af0a2&x-expires=2109574800&x-signature=QruvitZ07xrz2tXeptnxM78Oa6c%3D&from=876277922",
    "星星眼": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/007064f99b694041a1890e52ff8c5768?lk3s=343af0a2&x-expires=2109574800&x-signature=kjHsbjtYNKzptog3jFA5ggoxvOk%3D&from=876277922",
    "杀马特": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/ed5fb68598cf4741b3e7f2affd825650?lk3s=343af0a2&x-expires=2109574800&x-signature=SAas21YApCkqphXpFMRFcxSLxRY%3D&from=876277922",
    "黄脸干杯": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/a0a1e35991334532b142572d93f38ac5?lk3s=343af0a2&x-expires=2109574800&x-signature=ZS1yw4umqNyU%2Bcn8xw4yYmu6KoI%3D&from=876277922",
    "抱紧自己": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/c0cf6b7d6a144b68b6045fd92bfe9fe2?lk3s=343af0a2&x-expires=2109574800&x-signature=H1zyDYUVpB4fZcofDDUm25O7hkg%3D&from=876277922",
    "拜拜": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/36cf73734e9c49d48b3e9a5bbe2affaf?lk3s=343af0a2&x-expires=2109574800&x-signature=ssbwktCMJ2iWNbI3%2Fv6xw16N76A%3D&from=876277922",
    "热化了": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/2cffc18234074d20acb0c6334c76f04a?lk3s=343af0a2&x-expires=2109574800&x-signature=MD%2F53Cl2wCr%2B8bq2SgYsfHgOy4U%3D&from=876277922",
    "黄脸祈祷": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/3f67722d0c694372b7023deda01bd91c?lk3s=343af0a2&x-expires=2109574800&x-signature=o5RDHVLH9Wrp%2F0vRPrIKhiHd89E%3D&from=876277922",
    "懵": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/dbd68a1183b344648759f5971cbc6238?lk3s=343af0a2&x-expires=2109574800&x-signature=2NquYtMSONqg9yeNvs%2FoMA0m%2BIA%3D&from=876277922",
    "举手": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/3c34da0d65db47c6933e6b66cc17e5aa?lk3s=343af0a2&x-expires=2109574800&x-signature=DWNjMECzAyPh0sCa6ikP8zAvtZE%3D&from=876277922",
    "加功德": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/49b00fcf022d4c36ba86bb19c7358ec6?lk3s=343af0a2&x-expires=2109574800&x-signature=DAH%2FiQSQTQDw3%2B90tWVELpY14jI%3D&from=876277922",
    "摊手": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/6ffc70d8850b4e5eb6c7a5aa9e7b1782?lk3s=343af0a2&x-expires=2109574800&x-signature=4pGKCM0jWT6FT7r4Ib5bx8Ky%2FKU%3D&from=876277922",
    "无语流汗": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/67f5a31e2895499dbfff97ff81efb0f8?lk3s=343af0a2&x-expires=2109574800&x-signature=CeopSNgmAHMD6RwNQz4X1ukdvkU%3D&from=876277922",
    "续火花吧": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/1da1cd2598ba48a78cf07dc7eea09338?lk3s=343af0a2&x-expires=2109574800&x-signature=I2%2FEHeNTIY5szmlwRWJQ%2BTGOdr4%3D&from=876277922",
    "点火": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/3bb9834bd95d4a5ba305ca2d788bd62e?lk3s=343af0a2&x-expires=2109574800&x-signature=knTwgrlRO8rPcYoUsm0eMpQ4OKc%3D&from=876277922",
    "哭哭": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/c380b32e707b43a2967ee7b492771c0f?lk3s=343af0a2&x-expires=2109574800&x-signature=0prhOiTiCotG9c1AJA8a69VHnJM%3D&from=876277922",
    "吐舌小狗": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/e4fb11ce2e2b432483ef58e058be6e0d?lk3s=343af0a2&x-expires=2109574800&x-signature=JBB1VYzFxPH%2FzhYGjdq8q%2Bx4ONE%3D&from=876277922",
    "送花": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/ff736698b03446d19ae05cbd6cc45256?lk3s=343af0a2&x-expires=2109574800&x-signature=zu1pK6d7ynxJF99zq%2Bz7g2zW6D8%3D&from=876277922",
    "爱心手": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/7f50f1d4d0c74571b1a60eba9b41a4d7?lk3s=343af0a2&x-expires=2109574800&x-signature=IoRODNxrXl70NjGn2rOT29u7%2Fq8%3D&from=876277922",
    "贴贴": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/c3dee11223784da3a2ed524d94bb2ce8?lk3s=343af0a2&x-expires=2109574800&x-signature=wExdP6qDjflifidiiAsu0V%2FHNJQ%3D&from=876277922",
    "灵机一动": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/801127f060844405b0f5e00bd01cb8ba?lk3s=343af0a2&x-expires=2109574800&x-signature=9Vrf1ekinNp4tW6LFytdPhMpPa0%3D&from=876277922",
    "耶": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/f00c1c8054ff41768994256236d305b1?lk3s=343af0a2&x-expires=2109574800&x-signature=cQIXJuwxPTRjnPHDe1D0cxA%2BCcE%3D&from=876277922",
    "打脸": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/d00f39c3d5d54144a395ad4d7f8d4489?lk3s=343af0a2&x-expires=2109574800&x-signature=57hTiCsRZREhdnixdcVlGh5AQZQ%3D&from=876277922",
    "大笑": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/ce993ad237174993a2ed8de550a63772?lk3s=343af0a2&x-expires=2109574800&x-signature=vw8ke0GHQhB1FRyTn%2F34roSylJQ%3D&from=876277922",
    "机智": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/ca113e21412d4609ae38032b3befddb9?lk3s=343af0a2&x-expires=2109574800&x-signature=Gr14epAKH6IXiZrg6LDl9eOp148%3D&from=876277922",
    "送心": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/72211d3eadb64791a967f43ab340a55a?lk3s=343af0a2&x-expires=2109574800&x-signature=5FtnPFyOx8t%2F6j1fShqYc7TL29Y%3D&from=876277922",
    "666": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/11a083f1a213461f859370ccbce074df?lk3s=343af0a2&x-expires=2109574800&x-signature=CRguSus8FZLhsBS8vMP1h5Gq8rE%3D&from=876277922",
    "闭嘴": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/d32f14b5edfd4489a4ea736a8ad39741?lk3s=343af0a2&x-expires=2109574800&x-signature=400kCiVkZ013HGoeBuT%2FXBE6x9M%3D&from=876277922",
    "来看我": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/27059cc0891649a8b2b0860b5b08f540?lk3s=343af0a2&x-expires=2109574800&x-signature=1PK%2BBIj%2BtARfdWr994xBmjn2RE0%3D&from=876277922",
    "一起加油": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/632214f7625a41ec8b558961929153f8?lk3s=343af0a2&x-expires=2109574800&x-signature=ReY1WmbWMJo8XdmH4QupVbcFr58%3D&from=876277922",
    "哈欠": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/8ef4e9f6ef36449dab4c5ecde36f7d6b?lk3s=343af0a2&x-expires=2109574800&x-signature=%2F2flYDnUL9cokyl%2BTp23LBFB%2FcI%3D&from=876277922",
    "震惊": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/7181d20e807f4c5787f484531d1d8468?lk3s=343af0a2&x-expires=2109574800&x-signature=FUq9ZcHsHU3bS1mEd8I8PlowIv0%3D&from=876277922",
    "晕": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/2af8cb49d2854197b7dd9b87f9dd106b?lk3s=343af0a2&x-expires=2109574800&x-signature=%2FLjypG7NCQJLsAcd0IGZYmoV%2BTQ%3D&from=876277922",
    "衰": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/aa5c7f4a1d0c430a94934287cacd3c17?lk3s=343af0a2&x-expires=2109574800&x-signature=ubPI%2FV%2Fs5PQ0JZIv%2FVzR5N%2Bi0Ns%3D&from=876277922",
    "困": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/23cdce75a6d64bd8bb7ff87037db1be0?lk3s=343af0a2&x-expires=2109574800&x-signature=swP2O7rKir3k4QsAQA%2BoSAyflXg%3D&from=876277922",
    "疑问": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/9ea78ef420fa4bf1b7e544a01e75b830?lk3s=343af0a2&x-expires=2109574800&x-signature=Df6UbNgDkZme2tzcxBXJ6lE95cM%3D&from=876277922",
    "泣不成声": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/7fb67c323a0d410ea5573d4825e347eb?lk3s=343af0a2&x-expires=2109574800&x-signature=i1JpGisWxMUlG9avN9U5VC8RGa4%3D&from=876277922",
    "小鼓掌": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/8f19f0db21324c7f9ce7b2dca984a309?lk3s=343af0a2&x-expires=2109574800&x-signature=25nog%2FOLMc8FeNk6DFg98fNOA9g%3D&from=876277922",
    "大金牙": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/b94090121f3e4549a3bee84e00515ed0?lk3s=343af0a2&x-expires=2109574800&x-signature=suMQcdh86BirNGYa6dGoKA9EGx0%3D&from=876277922",
    "偷笑": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/817c931baafa4d06a120a8d67973b6f0?lk3s=343af0a2&x-expires=2109574800&x-signature=D960baU11SToHAK9dtf5mWMP0vY%3D&from=876277922",
    "石化": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/88746458dcbd47b1aa801e3823e6c9a2?lk3s=343af0a2&x-expires=2109574800&x-signature=rAu%2FkrmLKNNgl06bPpYTKnQcrY8%3D&from=876277922",
    "思考": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/c3e345069adf42f58036c349ecc20a00?lk3s=343af0a2&x-expires=2109574800&x-signature=dgW7uGofkgb0bR6MLkurgxvynHQ%3D&from=876277922",
    "吐血": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/331299e25af844a38800ec75d8dd0a16?lk3s=343af0a2&x-expires=2109574800&x-signature=33e0f0za84E9pf0Xkj9MiV7nGaM%3D&from=876277922",
    "可怜": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/1369a30daa7d45d6b3fa5ab241938fd2?lk3s=343af0a2&x-expires=2109574800&x-signature=%2FY6m9RcFOtXaujBRllZQGys3bjw%3D&from=876277922",
    "嘘": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/7c02d77ba7b44cfda223941529ccb2e6?lk3s=343af0a2&x-expires=2109574800&x-signature=uX69m8ciqYlzHagaEmtezCTy44o%3D&from=876277922",
    "撇嘴": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/784ef77ac9de4e4990a607166856cd38?lk3s=343af0a2&x-expires=2109574800&x-signature=B9CMnmr5rTB9UVgPxuNqJVrwiFc%3D&from=876277922",
    "笑哭": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/e4f0c86449754bab8ae2cefe6317ceee?lk3s=343af0a2&x-expires=2109574800&x-signature=i4KHJrWeFMYyL4%2By%2BRE0HsgkPmc%3D&from=876277922",
    "奸笑": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/6ac6247beb3a41d9b9e0e982e0225506?lk3s=343af0a2&x-expires=2109574800&x-signature=MD7%2BBsi5GFquVmqLyse8UMb3Aqs%3D&from=876277922",
    "得意": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/b1b52b6e940a4ef8907819eb8e871c21?lk3s=343af0a2&x-expires=2109574800&x-signature=ILb%2BjlRPLUim99ePx85pwKIXwAY%3D&from=876277922",
    "憨笑": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/fceeae50c04b4343b44055ba9f9bb1a3?lk3s=343af0a2&x-expires=2109574800&x-signature=yoneZJJn0N%2BvUNT547whmTAeig4%3D&from=876277922",
    "坏笑": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/eab59a94674f40358b412586f148aac6?lk3s=343af0a2&x-expires=2109574800&x-signature=XLqveURan9st3pp%2B0CfAnfE%2BLHo%3D&from=876277922",
    "抓狂": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/e7ffd9db28e3455195872ebf666d2c66?lk3s=343af0a2&x-expires=2109574800&x-signature=FPLnIpBmYb%2B5B7Wfm89KBzhwqfY%3D&from=876277922",
    "泪奔": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/20dbe8334dd64d028f943abc2ccde4d9?lk3s=343af0a2&x-expires=2109574800&x-signature=GSvOSCNTLylFKBRMLoH1khQJy%2B4%3D&from=876277922",
    "钱": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/9a45bb9c0b8a4963b858846b079cfe2f?lk3s=343af0a2&x-expires=2109574800&x-signature=StIMSewTGa47SlzDlEwgVPJMntc%3D&from=876277922",
    "恐惧": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/c12d025f50a047c2b064ce5f1a196f94?lk3s=343af0a2&x-expires=2109574800&x-signature=95nBzwX%2BSBadihCz0wx9E6dDaLo%3D&from=876277922",
    "愉快": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/62266cefe5fe4422aceaeaeed9072b3b?lk3s=343af0a2&x-expires=2109574800&x-signature=erFts9qY%2BzInt0fKrqX84vq%2B3uc%3D&from=876277922",
    "快哭了": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/79df79563eaf424e9eb7a26558236ff7?lk3s=343af0a2&x-expires=2109574800&x-signature=h1nyPOjFzB5qH8KVKbBk4%2B68D7I%3D&from=876277922",
    "翻白眼": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/0e40da06368145848f7585edc937f34e?lk3s=343af0a2&x-expires=2109574800&x-signature=4LXeA2vLdMHjikxzY9rTCWbEAXs%3D&from=876277922",
    "互粉": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/cb46843009fe47808953af2c9ab2fb9a?lk3s=343af0a2&x-expires=2109574800&x-signature=GylDOvd6lavlrvLKZaHvB3RxvTI%3D&from=876277922",
    "我想静静": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/95d5d919b99c43f29d2fbc660ec873f0?lk3s=343af0a2&x-expires=2109574800&x-signature=%2FYn8%2BjDutofnYCwZepRdDvjWK7M%3D&from=876277922",
    "委屈": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/2f7509f2cbe248889f279d19ea3fd649?lk3s=343af0a2&x-expires=2109574800&x-signature=KLlCbYmpY4NPIC%2BOYmODy66X4zs%3D&from=876277922",
    "鄙视": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/5c13cbb44f334122a9cd7cf4bcc6598e?lk3s=343af0a2&x-expires=2109574800&x-signature=EiLawIncEndSoYIt3GHU9Dc%2FF1o%3D&from=876277922",
    "飞吻": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/6dcb7560c1c84d45b4abe2cb37ae7afb?lk3s=343af0a2&x-expires=2109574800&x-signature=YkIqkCcjsZH6DeIHwxmP0Ea0mvI%3D&from=876277922",
    "再见": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/cae63f89c3eb478f8d1cca893b1b1a0c?lk3s=343af0a2&x-expires=2109574800&x-signature=Rl6zU32VgwHfT8Ma3Sf%2FCHDHioQ%3D&from=876277922",
    "紫薇别走": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/1d921b6eff48473f872fa7d278d26926?lk3s=343af0a2&x-expires=2109574800&x-signature=Sl1R3Pm%2FHpE3bTVSqxY1rSgBhvw%3D&from=876277922",
    "听歌": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/82bed7a3182b4c6db21ca39417359fa1?lk3s=343af0a2&x-expires=2109574800&x-signature=RanKkrHjXuFPGBJHVDJ3iph4yVM%3D&from=876277922",
    "求抱抱": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/de99b54c6be24f73a5aaef8366a55e99?lk3s=343af0a2&x-expires=2109574800&x-signature=7XGS7mHLEVC3FZQpEXnRNc31%2FD0%3D&from=876277922",
    "绝望的凝视": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/19f6a9449e714d85bb393794daaf6d58?lk3s=343af0a2&x-expires=2109574800&x-signature=HmNJAfrhaFWgwEHJlQklxvbOmss%3D&from=876277922",
    "不失礼貌的微笑": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/b7b842ba92e14fb8a8f328f25db91276?lk3s=343af0a2&x-expires=2109574800&x-signature=paAvokPvRAff%2FldHso7kQazouNU%3D&from=876277922",
    "不看": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/626f19e473d94e95b21b67f098599281?lk3s=343af0a2&x-expires=2109574800&x-signature=AdFlGeWbYhDuUU%2Fg1rOi65bpotI%3D&from=876277922",
    "裂开": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/e8c40bd4201e4afda065c55688971a2f?lk3s=343af0a2&x-expires=2109574800&x-signature=aLfeuJxka5I4W49UeIpVkXnNYsM%3D&from=876277922",
    "干饭人": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/0b0adfdffaea4c62a73302ae44d67a66?lk3s=343af0a2&x-expires=2109574800&x-signature=Gk1gS5RP3%2BgHCBYlSTwjg0BBuxg%3D&from=876277922",
    "庆祝": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/9c1325e3650a4a4d96d8e299406d9d68?lk3s=343af0a2&x-expires=2109574800&x-signature=427CXVrFiMLyuHyLe9D3BWTw83U%3D&from=876277922",
    "吐舌": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/e577535321324e68a0cc8fcff1a2f421?lk3s=343af0a2&x-expires=2109574800&x-signature=c%2BWnHvf%2F7F07Omg8txN19k5IuVI%3D&from=876277922",
    "呆无辜": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/98c368cc39b74b94bf7923b6d9c479b9?lk3s=343af0a2&x-expires=2109574800&x-signature=mu%2Fg0zQVgJL5607%2FbvbTU3bfM3w%3D&from=876277922",
    "白眼": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/a9d1ba597042412f9275369807147bee?lk3s=343af0a2&x-expires=2109574800&x-signature=4rTkEoUnRI45OJee6suFHHXLRPU%3D&from=876277922",
    "猪头": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/4296ea156ee6479e9ad5c1381ec73cca?lk3s=343af0a2&x-expires=2109574800&x-signature=jiOJ0dXH4EjPXT5lce5GEArcac0%3D&from=876277922",
    "冷漠": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/ba1d020f28a749e388fb1d15e52ac4ae?lk3s=343af0a2&x-expires=2109574800&x-signature=RxKXRCsKBjwgkxRpTwTQlGeyo5A%3D&from=876277922",
    "暗中观察": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/3cf77301823a4e969cc4c0a04d245f3d?lk3s=343af0a2&x-expires=2109574800&x-signature=lmVKktSOFmOzhAzf7gQ%2Ftz%2BWxFo%3D&from=876277922",
    "二哈": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/2ddc8ae48fae4a4fb3767f666bb79d95?lk3s=343af0a2&x-expires=2109574800&x-signature=ixUEueZvMqZUVcVOVUIWBUbGtY8%3D&from=876277922",
    "菜狗": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/62baecf5a0084194ac383d3d199ab597?lk3s=343af0a2&x-expires=2109574800&x-signature=rOeyojoecwhtMxg9ZYfqU5DQ744%3D&from=876277922",
    "黑脸": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/b96c76ac689f44d09537583ca2357672?lk3s=343af0a2&x-expires=2109574800&x-signature=BtfyTHLhZF2HmfELjlNip%2Fsx5t4%3D&from=876277922",
    "展开说说": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/30f0c01ef9d24144a8ae05351485fe18?lk3s=343af0a2&x-expires=2109574800&x-signature=BF1jYZUaUzZtbg1pi%2F5ki6YeyB4%3D&from=876277922",
    "蜜蜂狗": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/d336f83b827b407d872bc48861a44c70?lk3s=343af0a2&x-expires=2109574800&x-signature=Yn%2Ff0BnchuBlHMEOCDZo4ZkkPZk%3D&from=876277922",
    "柴犬": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/764a5db2a67242c189f5fdabb1c75648?lk3s=343af0a2&x-expires=2109574800&x-signature=8n%2FLhQwIBty5O6bzS%2BEKez5jZEc%3D&from=876277922",
    "摸头": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/10790e118cbc4d13b48cdc19c1eecb96?lk3s=343af0a2&x-expires=2109574800&x-signature=VrOY4Law1IfIhMcIcatNttLKopA%3D&from=876277922",
    "皱眉": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/d143738426054c9f88657ee97b779643?lk3s=343af0a2&x-expires=2109574800&x-signature=zEKH4a24gG8%2FDFnS4WLA2Xdo2gQ%3D&from=876277922",
    "擦汗": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/0f7be11419c44d1ab158bbafa666101c?lk3s=343af0a2&x-expires=2109574800&x-signature=s%2BFn4TkiY%2B72Ufdco5lgukA7WHs%3D&from=876277922",
    "红脸": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/15efff0277f74e5b9e2b12c984eac159?lk3s=343af0a2&x-expires=2109574800&x-signature=bIIbwKr5Zq5M%2FWcNyvSvzezyzzQ%3D&from=876277922",
    "做鬼脸": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/e8d099b1dc5b41b0b8535b47747a94f4?lk3s=343af0a2&x-expires=2109574800&x-signature=%2FlKJuIs9u6WMzG5f89ec8yj1Bmk%3D&from=876277922",
    "强": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/0b815bcdb647471b9281e3105d8d6c8e?lk3s=343af0a2&x-expires=2109574800&x-signature=xw%2BrsFEeX8SvElX%2FQ3nyKx0d32Y%3D&from=876277922",
    "如花": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/dd44ccdacbe6444a9515bdca3fb56d5f?lk3s=343af0a2&x-expires=2109574800&x-signature=V8vHWUQI0ldpPx9i2YG9QwTdRDE%3D&from=876277922",
    "吐": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/c0157bfb1fc548d097933c039d6952ae?lk3s=343af0a2&x-expires=2109574800&x-signature=C5dcEXQc69s5C3fMZpVhAQ9p%2B1M%3D&from=876277922",
    "惊喜": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/e718e4d7913c4bcf9c49560ff96386e9?lk3s=343af0a2&x-expires=2109574800&x-signature=JK3toW6ZqHRMeqT1N9IC1RlFrpk%3D&from=876277922",
    "敲打": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/8067eb30b0d74ad29c15a8c5c7b11230?lk3s=343af0a2&x-expires=2109574800&x-signature=OCHS4bzSaP5OXOC480dWj%2BI7Hyc%3D&from=876277922",
    "奋斗": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/fb3fb08ab5204f2a83086d782944882d?lk3s=343af0a2&x-expires=2109574800&x-signature=Z%2F2t%2F1IXW2iJj3%2BLNyZZFTYTJXE%3D&from=876277922",
    "吐彩虹": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/0878b09fe3fa4d4a8f47c63748cf7762?lk3s=343af0a2&x-expires=2109574800&x-signature=5oTnjdX476kkXYBQ42XOacmk%2FG8%3D&from=876277922",
    "大哭": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/53246f7d51fa42e5b48b99c8074ca607?lk3s=343af0a2&x-expires=2109574800&x-signature=5PgE97Yv%2BqXiSmM8%2F8GYMgxgJS0%3D&from=876277922",
    "嘿哈": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/af4e2e63b51f4d66a060ff0a42d0098b?lk3s=343af0a2&x-expires=2109574800&x-signature=RGV95R9Cfmuo2bbJ4b8w9viDk74%3D&from=876277922",
    "惊恐": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/fd2f5745edbd4dadb6014096965d1c6c?lk3s=343af0a2&x-expires=2109574800&x-signature=aRfFyt%2FSRgzsbZzVgGjEqkimgJo%3D&from=876277922",
    "囧": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/4cd5a1e2c43341a9b4ac95ace6ed913e?lk3s=343af0a2&x-expires=2109574800&x-signature=rJF92yCKM%2FHGHZ509NzLZQdfbBU%3D&from=876277922",
    "难过": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/697dc91cd453495d988628058582fed3?lk3s=343af0a2&x-expires=2109574800&x-signature=dWS9CcaQD%2FExXlz0PhMUo1yMxCA%3D&from=876277922",
    "斜眼": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/63a00ad586eb4f9e81369a7e693b778b?lk3s=343af0a2&x-expires=2109574800&x-signature=CjqOdQc80oXCPHCKWaq7YS1OMoU%3D&from=876277922",
    "阴险": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/628bc8956092489399730d0c8178de5b?lk3s=343af0a2&x-expires=2109574800&x-signature=YZq4i46UbyrYFdDXAaPq1BnvwgY%3D&from=876277922",
    "悠闲": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/989818a338bd4d718f0afc47f7c76a4c?lk3s=343af0a2&x-expires=2109574800&x-signature=83z3op4dW2RtfvQ8TON3ckrok2k%3D&from=876277922",
    "咒骂": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/44802ec1a8bd4ff2aac38cfcf97201cb?lk3s=343af0a2&x-expires=2109574800&x-signature=8GOP%2F21qJrBZjwRQ3JjHC1sUSJ8%3D&from=876277922",
    "吃瓜群众": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/2e2059714acb489483735cbe63ff7dbc?lk3s=343af0a2&x-expires=2109574800&x-signature=IPrl1kkJOSP4bruxg9oVSmd6XLg%3D&from=876277922",
    "绿帽子": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/d23e058bab744349ac636c45e9a3687f?lk3s=343af0a2&x-expires=2109574800&x-signature=An2mXs8Mkh0msjIvHTRfX8Qqerg%3D&from=876277922",
    "敢怒不敢言": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/38b34096e69c41119b8d50cfd3a66882?lk3s=343af0a2&x-expires=2109574800&x-signature=UhHI%2B9Je3gZH9Vzs4yZbQkl19OM%3D&from=876277922",
    "求求了": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/3b99deef770044d79182c18a854f4f27?lk3s=343af0a2&x-expires=2109574800&x-signature=v1E4KRyVCU%2Fnp%2B8e%2FobkzHYU%2ByM%3D&from=876277922",
    "眼含热泪": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/daf0e01ed3404b8e88898f690533bb76?lk3s=343af0a2&x-expires=2109574800&x-signature=r%2BoDDQqREk7pZduIL2DH9acw%2BwI%3D&from=876277922",
    "叹气": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/d7c541c323de4272acf862f77bb8b8a2?lk3s=343af0a2&x-expires=2109574800&x-signature=3A8K8pBziPmvw6UXp7rroZl2tks%3D&from=876277922",
    "好开心": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/9b931359a63a42f693fdabe5934e95a9?lk3s=343af0a2&x-expires=2109574800&x-signature=8ZPI2QcdKxElkSE7P4l4NN5oA94%3D&from=876277922",
    "不是吧": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/a854fc87af894fddb1e36f97867c8169?lk3s=343af0a2&x-expires=2109574800&x-signature=I60Bo6ZGfgK0zWwx65YqNmGxjkk%3D&from=876277922",
    "鞠躬": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/93ffc02b07174d15a0d602b7a4cbb87f?lk3s=343af0a2&x-expires=2109574800&x-signature=levbIvvI7dtcNc4qUUv9PmtUifA%3D&from=876277922",
    "躺平": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/25625ce0678448fc9c556bd1ebcf638c?lk3s=343af0a2&x-expires=2109574800&x-signature=ALNQi9nRiQx6%2FUVX7FTUaKpaL%2F0%3D&from=876277922",
    "九转大肠": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/ea89e25c77dd423d8403d20740f23bb7?lk3s=343af0a2&x-expires=2109574800&x-signature=vzOCGv9RWOlyGSSKVond6TfDx98%3D&from=876277922",
    "不你不想": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/b4845baf417a404488e955464208cc3c?lk3s=343af0a2&x-expires=2109574800&x-signature=pTNwYLir4jhSRN4jdGdds9HeoSE%3D&from=876277922",
    "一头乱麻": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/db393c6b9bba40f3b37d4e079d1cbf1e?lk3s=343af0a2&x-expires=2109574800&x-signature=oXKKcp%2F2GJ5Fmhp9NeM5EGF3DUs%3D&from=876277922",
    "kisskiss": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/f971f6f859b24829a15196c5a0738df1?lk3s=343af0a2&x-expires=2109574800&x-signature=NXsZSfS0RXQj%2BUmQFxNFvjV3J84%3D&from=876277922",
    "你不大行": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/0f2d07ea48a94bf0a57818056392bb42?lk3s=343af0a2&x-expires=2109574800&x-signature=Muxxqv%2FkanBhFv9Px14X8dyJvfI%3D&from=876277922",
    "噢买尬": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/af75834bf58e44c88b1825f85d50b7da?lk3s=343af0a2&x-expires=2109574800&x-signature=hvUrYeQai98zthl9MwYrxopmI%2Bo%3D&from=876277922",
    "宕机": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/561341b97e7844148b6f040241357122?lk3s=343af0a2&x-expires=2109574800&x-signature=jxuD3uTKvB5dirAuuViq%2BFsqWKU%3D&from=876277922",
    "苦涩": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/e72ce46a6ab640b38c7686f4b77fb7e4?lk3s=343af0a2&x-expires=2109574800&x-signature=ecqcNiP3Kj2RCEyIjTeu4YmOZKY%3D&from=876277922",
    "逞强落泪": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/67b9bcd2e1d64888bf57fa433e5b4717?lk3s=343af0a2&x-expires=2109574800&x-signature=fgOjh9rbeQPJZp2ggi%2BP0mznbT4%3D&from=876277922",
    "求机位-黄脸": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/66e8109018b64af1b87ce68ff2bfc18e?lk3s=343af0a2&x-expires=2109574800&x-signature=ms4QemTKpXBIv8EdcqERK7OMpKs%3D&from=876277922",
    "求机位3": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/ec3d99650c114cb49f22cda9ce06d25f?lk3s=343af0a2&x-expires=2109574800&x-signature=IG6p97qJdEAaSffttzrLKLId5uw%3D&from=876277922",
    "点赞": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/8e7e1b35d32b4623a0240552dc784b0f?lk3s=343af0a2&x-expires=2109574800&x-signature=edJC8sYJsBxjDKY7eBys1uS7V%2Fo%3D&from=876277922",
    "精选": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/8d72402dd91a4a3a8cf4591b266ddb14?lk3s=343af0a2&x-expires=2109574800&x-signature=HKxU7CzZyg34D3G5zrIk1URxqRc%3D&from=876277922",
    "强壮": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/41a493d326e7475fb8f1ef0c614dbf25?lk3s=343af0a2&x-expires=2109574800&x-signature=cI9QzZ5A0lUImJsnJGeqvkZV8OY%3D&from=876277922",
    "碰拳": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/2bba2a8b361e467288d796c1581fec60?lk3s=343af0a2&x-expires=2109574800&x-signature=EKokx1Q54azWIJWkZdAKa%2FY%2FahU%3D&from=876277922",
    "OK": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/28dd2b330ea74d4cac2388f617177fe1?lk3s=343af0a2&x-expires=2109574800&x-signature=UOJI0JYvUM61NhBxP2gYvSMABXY%3D&from=876277922",
    "击掌": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/d3f83268e073468fbe8759638beb42ef?lk3s=343af0a2&x-expires=2109574800&x-signature=pJHewqXfB96mOyxGb0chnkHBKuE%3D&from=876277922",
    "左上": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/cf670dd2a4c2487181ee834aa0b048fa?lk3s=343af0a2&x-expires=2109574800&x-signature=UFJRMUHCBrV3b0RMeQtLE%2FCSO4I%3D&from=876277922",
    "握手": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/4550a48b841144d7b37fff3d02ec8a25?lk3s=343af0a2&x-expires=2109574800&x-signature=lxyygDjsfDkghC%2BBG2xH6owM48o%3D&from=876277922",
    "抱拳": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/5c6a7e331b7441ecb615e0adab43935a?lk3s=343af0a2&x-expires=2109574800&x-signature=B%2Bq%2BZnIDhUMtPo5xsmc7DwPZh64%3D&from=876277922",
    "勾引": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/6db49f314c1d4754a8205c3231edd396?lk3s=343af0a2&x-expires=2109574800&x-signature=I93jVz9kGMDX3SEEHlK6i3kXSb8%3D&from=876277922",
    "拳头": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/5bede8c4134b4be798c924faee784650?lk3s=343af0a2&x-expires=2109574800&x-signature=IZ%2BBc%2Fz0s3K9ylu7loV3Zr76S1k%3D&from=876277922",
    "弱": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/5028f8d3638a488b987008c384745afc?lk3s=343af0a2&x-expires=2109574800&x-signature=pkLMlbMjIm74TuReW0gZ1O63aY4%3D&from=876277922",
    "胜利": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/85abaf2fa4b940879a7b3bfdb45c3299?lk3s=343af0a2&x-expires=2109574800&x-signature=7LZy8TBhrHJWIzNHo0GXRhu5IH0%3D&from=876277922",
    "右边": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/11aadc9ed7b643279c38f94e8ed347c0?lk3s=343af0a2&x-expires=2109574800&x-signature=e3bnZpqegwjriYTWnGoguK47jKA%3D&from=876277922",
    "左边": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/bed344e70c214bf281db6a7944ef909a?lk3s=343af0a2&x-expires=2109574800&x-signature=BC8rSTIzfPQ6CjOzCkRZYCFCLGc%3D&from=876277922",
    "嘴唇": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/b1b3824e7b6c482b8d52b1c3b5577849?lk3s=343af0a2&x-expires=2109574800&x-signature=Kpp%2B1i6GEKaUt%2Bpbkk4uoZ%2BVmFM%3D&from=876277922",
    "心碎": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/371bb866809f454597ef538f604bd25a?lk3s=343af0a2&x-expires=2109574800&x-signature=AU8VR2HFmOf6Auf7M3qLoUNa3Ko%3D&from=876277922",
    "凋谢": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/c93a47ad594b4be3a8c288aff0d7543b?lk3s=343af0a2&x-expires=2109574800&x-signature=zeSAyrMUWvIJtsTtWD2CP8SUd28%3D&from=876277922",
    "愤怒": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/6dd1d010b5fd4f5197c1ecad3ce6796b?lk3s=343af0a2&x-expires=2109574800&x-signature=6sR0k2%2B6HBlR8Plg2OT0aU8fHa4%3D&from=876277922",
    "垃圾": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/d7d09280091445aabfd912bcca4d9a89?lk3s=343af0a2&x-expires=2109574800&x-signature=J5TyAmOvjid2BFew%2B5oPQtLtlKM%3D&from=876277922",
    "啤酒": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/a8ae1c4c2e0f467dbff1ba0964e0175d?lk3s=343af0a2&x-expires=2109574800&x-signature=WO4QkPQ97DS0SmLF%2FE1FJf57BZg%3D&from=876277922",
    "咖啡": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/dcbcf5d7ca07490a950a37ff66a5be74?lk3s=343af0a2&x-expires=2109574800&x-signature=qXR5oCsZoMYUsiWz1iQpcWoqNTo%3D&from=876277922",
    "蛋糕": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/1153a12fbb514977b3a5349d3dcc509b?lk3s=343af0a2&x-expires=2109574800&x-signature=rFotXsb2Hsi6LyWOHpgj2jxFeh4%3D&from=876277922",
    "礼物": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/e8e086e0f6544f9b87117abebd96e840?lk3s=343af0a2&x-expires=2109574800&x-signature=GB0OD%2F5qL5KluSkrTI0NZbUv49g%3D&from=876277922",
    "撒花": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/8cefd1b8c16b412298657b6e1d81f8ab?lk3s=343af0a2&x-expires=2109574800&x-signature=HIMPCOQej1M07FGImqYi2h4TxGs%3D&from=876277922",
    "加一": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/496076e82fd74be793ab16d2940e8f8c?lk3s=343af0a2&x-expires=2109574800&x-signature=KdNxrT2Ba2ebq57j%2ByHHvwsbQyQ%3D&from=876277922",
    "减一": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/ffc25006163e4ecfa70968744d1be61e?lk3s=343af0a2&x-expires=2109574800&x-signature=nU4qB9xKGS9y0%2FOZmW84h1senK0%3D&from=876277922",
    "okk": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/9309aa3f9bed475b88538346f56fc6e6?lk3s=343af0a2&x-expires=2109574800&x-signature=b6s8zUlnnu5fR7p6wYMle9t6XxA%3D&from=876277922",
    "V5": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/cddffb522b2d421d81eb9da0f7f3cbb1?lk3s=343af0a2&x-expires=2109574800&x-signature=XOAcgSf%2BSzp6OKAppjDgtBHNbYg%3D&from=876277922",
    "绝": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/f1e1a02468b7420c841733c780ec2576?lk3s=343af0a2&x-expires=2109574800&x-signature=%2BjbDxxev%2Fz7qcAtxDtw8yOD5HN4%3D&from=876277922",
    "给力": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/5387fc1361634b579946fbac7c4ea5f4?lk3s=343af0a2&x-expires=2109574800&x-signature=uPPCFzSa3IkcQao15sE%2FFL7apZ4%3D&from=876277922",
    "红包": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/3e78d79aa4964404bb78b445f34c78fd?lk3s=343af0a2&x-expires=2109574800&x-signature=cC2HOIaqW9h3NKTxHJC9lx92ffM%3D&from=876277922",
    "屎": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/eae0730620d644bdbb91985bd9cfff4e?lk3s=343af0a2&x-expires=2109574800&x-signature=xOpX2KBrb6h5WCUzWG39A68LnAE%3D&from=876277922",
    "发": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/ee4f3e944a62429e8e963bd187d00536?lk3s=343af0a2&x-expires=2109574800&x-signature=zmOyRng7C3HQqD4642R1vlbEoNU%3D&from=876277922",
    "18禁": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/40724dd5538c474693ec54d34a14c613?lk3s=343af0a2&x-expires=2109574800&x-signature=6mESiiZ%2BAZ8lUZteWocR61PNoi8%3D&from=876277922",
    "炸弹": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/a309a1e9a10049d88b1c9848f5f7b287?lk3s=343af0a2&x-expires=2109574800&x-signature=Y78dsoP7T8QIY%2FgU8CC%2BQL9VGEc%3D&from=876277922",
    "西瓜": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/39ca333313da4187bd5651a5404aed26?lk3s=343af0a2&x-expires=2109574800&x-signature=ftHEBmSDuJfldOSyQ3bSE12qw9Y%3D&from=876277922",
    "加鸡腿": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/1391aac43d004af986f2202f43253f94?lk3s=343af0a2&x-expires=2109574800&x-signature=64zBe0PRAbQ3iD5KuoBAA%2FssErY%3D&from=876277922",
    "握爪": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/966210d6153146e8b58686aa1cc763ca?lk3s=343af0a2&x-expires=2109574800&x-signature=R6iqX4E%2BHm%2FIaJJcNJ4UUv5gc8c%3D&from=876277922",
    "太阳": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/5c9e5b67fc524f14b4ae49b5977afd9d?lk3s=343af0a2&x-expires=2109574800&x-signature=VBvL5y04c0Js5yQ%2FDRuPaXGMmLo%3D&from=876277922",
    "月亮": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/cfa03e7f7b534eb2a9bc16fec54ed23f?lk3s=343af0a2&x-expires=2109574800&x-signature=BsUxW4xmQaw6gJPEXk0a4xHIUe8%3D&from=876277922",
    "给跪了": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/21d2a8bbe630496d88c03fa9179b17cb?lk3s=343af0a2&x-expires=2109574800&x-signature=RF00y1C2WawqR23p84b8OqwtrJ0%3D&from=876277922",
    "蕉绿": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/ac2d04da5bf54c8bb12628510d8718ba?lk3s=343af0a2&x-expires=2109574800&x-signature=J5WNoDyzz37Lg6gGr%2Bbx9x9DfRg%3D&from=876277922",
    "扎心": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/e6121879b6de4bd08d35a312574f6563?lk3s=343af0a2&x-expires=2109574800&x-signature=MQcOO4l79Q5CCHLAIRNxW%2B82JcI%3D&from=876277922",
    "胡瓜": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/5f3bb76347cd49e4935300b507353f68?lk3s=343af0a2&x-expires=2109574800&x-signature=qei%2Bll3uxvNIo97TQ6RM6Kpoft0%3D&from=876277922",
    "打call": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/31a1efcf7c97414fae43d1d08058b0ee?lk3s=343af0a2&x-expires=2109574800&x-signature=aPZLGtmNd8uju4BcSCaDdKPEsTY%3D&from=876277922",
    "栓Q": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/a948fa11ae344a1d91276235ab6bf70b?lk3s=343af0a2&x-expires=2109574800&x-signature=aW6CPx7ZvIYGxl3RCUtuslChcwI%3D&from=876277922",
    "雪花": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/5144febc02ad42c082b83980d9159e13?lk3s=343af0a2&x-expires=2109574800&x-signature=2auAEW45fYXslAkuWvMErtkKSVw%3D&from=876277922",
    "圣诞树": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/9d3184f19a0042f2886922fd6d1b6823?lk3s=343af0a2&x-expires=2109574800&x-signature=9yUA3Y9nMXeE3b0x%2BDqCIV4hJ2I%3D&from=876277922",
    "平安果": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/0855a7b63f1f437db4eaa3519d5dd4d5?lk3s=343af0a2&x-expires=2109574800&x-signature=KOQstMSDbpOgZdVLvZ74f041R40%3D&from=876277922",
    "圣诞帽": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/71d0ea5435d443519eafc2d72eee07c7?lk3s=343af0a2&x-expires=2109574800&x-signature=pQTzNo5S4QL8MqOgSaJXbtQql20%3D&from=876277922",
    "气球": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/2eb779c7734345979bd3f866989a167f?lk3s=343af0a2&x-expires=2109574800&x-signature=imQ9ajEdvdJyJf5TPg%2BeFHm%2Bugg%3D&from=876277922",
    "烟花": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/e679017985b54d19b23668fc3437a1a1?lk3s=343af0a2&x-expires=2109574800&x-signature=SOkvVG%2FSy33VCTObzXNb8y0z6Dk%3D&from=876277922",
    "福": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/c5dd439d89754e4aa6c553a244aacc4b?lk3s=343af0a2&x-expires=2109574800&x-signature=P67jm%2BDq%2BVnl0hlEwQa%2FqUahoPw%3D&from=876277922",
    "candy": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/cce110c8f9f74a898a21ab413fb6cc63?lk3s=343af0a2&x-expires=2109574800&x-signature=9zLxosn3JQ067SJPLqSGzZe9vcE%3D&from=876277922",
    "糖葫芦": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/f99e62388e6c4553974f1fe44f602456?lk3s=343af0a2&x-expires=2109574800&x-signature=WXf1frFKKFISZRT4tsAVjs4vIFo%3D&from=876277922",
    "鞭炮": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/237a828fd0964b2b9510c15de33383ad?lk3s=343af0a2&x-expires=2109574800&x-signature=5Cn5zmjVQn6CrnrWhPEhhroWSLk%3D&from=876277922",
    "元宝": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/6c0ebb50021a4b9e84cb5908be4eb5ef?lk3s=343af0a2&x-expires=2109574800&x-signature=Cx1HocLHQIbR8ALvuGq2TiLN%2FyE%3D&from=876277922",
    "灯笼": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/a7a43e8805fc425990fed26d8be5b7b6?lk3s=343af0a2&x-expires=2109574800&x-signature=VEtXB7KwVMIlwc5QD9x1jLc45dY%3D&from=876277922",
    "锦鲤": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/f88e3e8d639b438aaa084549086fbb46?lk3s=343af0a2&x-expires=2109574800&x-signature=2k4%2BpQGLw%2FOmID6KT6Xr7P2vito%3D&from=876277922",
    "巧克力": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/c6db9180292c47779624a865d80f67e7?lk3s=343af0a2&x-expires=2109574800&x-signature=BL2jJYN7H5aIfPNIuldZCArgcVc%3D&from=876277922",
    "戒指": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/f8eb6c5b5d6640cc82de8ecd4acd33d0?lk3s=343af0a2&x-expires=2109574800&x-signature=hm1ZDo92D9z92TNlg3rB437m70g%3D&from=876277922",
    "棒棒糖": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/38fd079e306a40e4953bdf4a5d8a16db?lk3s=343af0a2&x-expires=2109574800&x-signature=R22xmb%2Brjn3p4epJBOD5cmuIoiI%3D&from=876277922",
    "纸飞机": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/c0e6de9ee9d646d0a0d01831f3870787?lk3s=343af0a2&x-expires=2109574800&x-signature=sQ1XO3wWOSjwZgNiv%2BVBSAP%2FKQw%3D&from=876277922",
    "粽子": "https://p3-pc-sign.douyinpic.com/obj/tos-cn-i-tsj2vxp0zn/ce5e59e1376d440b98bb738c90e1a6e1?lk3s=343af0a2&x-expires=2109574800&x-signature=%2Br8dPsktdTRmzQdth3Lc3A9ZDq4%3D&from=876277922",
});

/** 从一段文本里提取出现的表情占位符 → 图片 URL 映射（仅返回实际用到的，避免冗余）。 */
function extractEmojiMap(text) {
    const out = {};
    if (!text || !text.includes("[")) return out;
    const re = /\[[^\[\]\n]{1,12}\]/g;
    let m;
    while ((m = re.exec(text)) !== null) {
        const name = m[0].slice(1, -1);
        const url = DOUYIN_EMOJI_MAP[name];
        if (url) out[m[0]] = url;
    }
    return out;
}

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

async function handleComment(request, env) {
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

return handleComment;
})();


/* ============================================================
 * 统一路由：/index2.html 说明页；/api/parse 解析；/api/proxy 媒体代理；/api/user 用户主页；/api/comment 评论/回复；/api/health 探活；其余 404。
 * 说明页 HTML 由 build.py 从 index2.html 内联到 EDGE_INDEX_HTML，零外部依赖。
 * 同一入口同时兼容：
 *   - Cloudflare Workers   : export default { fetch }
 *   - EdgeOne Workers      : export default { fetch }
 *   - Cloudflare Pages     : onRequest(context)
 *   - EdgeOne Pages        : onRequest(context)
 * ============================================================ */
const EDGE_INDEX_HTML = "<!DOCTYPE html>\n<html lang=\"zh-CN\">\n<head>\n<meta charset=\"UTF-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n<title>短视频解析 · 双平台边缘版</title>\n<style>\n  :root {\n    --bg: #0b0f14;\n    --panel: #121820;\n    --panel-2: #171f2a;\n    --line: #232d3a;\n    --ink: #e6edf3;\n    --muted: #8b98a9;\n    --accent: #35d0a5;\n    --accent-dim: #1e8f73;\n    --radius: 14px;\n    --mono: \"SF Mono\", \"JetBrains Mono\", \"Cascadia Code\", Menlo, Consolas, monospace;\n    --sans: \"Inter\", \"PingFang SC\", \"Microsoft YaHei\", system-ui, sans-serif;\n  }\n\n  * { box-sizing: border-box; }\n  html, body { margin: 0; padding: 0; }\n\n  body {\n    background: var(--bg);\n    color: var(--ink);\n    font-family: var(--sans);\n    line-height: 1.6;\n    -webkit-font-smoothing: antialiased;\n    min-height: 100vh;\n  }\n\n  body::before {\n    content: \"\";\n    position: fixed;\n    inset: 0;\n    pointer-events: none;\n    background:\n      radial-gradient(620px 320px at 82% -8%, rgba(53, 208, 165, .09), transparent 70%),\n      radial-gradient(520px 260px at 8% 105%, rgba(53, 130, 208, .07), transparent 70%);\n    z-index: 0;\n  }\n\n  .wrap {\n    position: relative;\n    z-index: 1;\n    max-width: 860px;\n    margin: 0 auto;\n    padding: 56px 22px 80px;\n  }\n\n  header { margin-bottom: 36px; }\n\n  .brand {\n    display: flex;\n    align-items: center;\n    gap: 12px;\n    font-size: 15px;\n    font-weight: 600;\n    letter-spacing: .02em;\n  }\n\n  .brand .dot {\n    width: 10px;\n    height: 10px;\n    border-radius: 50%;\n    background: var(--accent);\n    box-shadow: 0 0 0 5px rgba(53, 208, 165, .12);\n  }\n\n  h1 {\n    font-size: clamp(28px, 5vw, 40px);\n    line-height: 1.2;\n    margin: 22px 0 12px;\n    font-weight: 650;\n    letter-spacing: -.02em;\n  }\n\n  .lede {\n    color: var(--muted);\n    font-size: 16px;\n    margin: 0;\n    max-width: 640px;\n  }\n\n  h2 {\n    font-size: 19px;\n    font-weight: 650;\n    margin: 44px 0 16px;\n    letter-spacing: -.01em;\n  }\n\n  .features {\n    display: grid;\n    grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));\n    gap: 14px;\n  }\n\n  .card {\n    background: var(--panel);\n    border: 1px solid var(--line);\n    border-radius: var(--radius);\n    padding: 20px;\n  }\n\n  .card h3 {\n    margin: 0 0 8px;\n    font-size: 15px;\n    font-weight: 600;\n  }\n\n  .card p {\n    margin: 0;\n    font-size: 13px;\n    color: var(--muted);\n  }\n\n  .panel {\n    background: var(--panel);\n    border: 1px solid var(--line);\n    border-radius: var(--radius);\n    padding: 20px 22px;\n    margin-top: 14px;\n  }\n\n  .panel-head {\n    display: flex;\n    align-items: baseline;\n    gap: 12px;\n    margin-bottom: 10px;\n  }\n\n  .endpoint {\n    font-family: var(--mono);\n    font-size: 14px;\n    color: var(--accent);\n    font-weight: 600;\n  }\n\n  .tag {\n    font-size: 11px;\n    color: var(--muted);\n    background: var(--panel-2);\n    border: 1px solid var(--line);\n    border-radius: 6px;\n    padding: 2px 8px;\n  }\n\n  .panel p {\n    margin: 0 0 12px;\n    font-size: 14px;\n    color: #c3ccd8;\n  }\n\n  pre {\n    background: var(--panel-2);\n    border: 1px solid var(--line);\n    border-radius: 9px;\n    padding: 14px;\n    margin: 0;\n    overflow: auto;\n    font-family: var(--mono);\n    font-size: 12px;\n    line-height: 1.6;\n    color: #aab6c5;\n  }\n\n  pre .muted { color: #667384; }\n\n  pre code {\n    background: none;\n    border: 0;\n    padding: 0;\n    color: inherit;\n    font-size: inherit;\n  }\n\n  .tok-com { color: #5f6f80; }\n  .tok-str { color: #9ece6a; }\n  .tok-num { color: #e0a458; }\n  .tok-kw  { color: #c792ea; }\n\n  .lang-tag {\n    display: inline-block;\n    font-family: var(--mono);\n    font-size: 11px;\n    color: var(--muted);\n    text-transform: uppercase;\n    letter-spacing: .06em;\n    margin: 16px 0 8px;\n  }\n\n  .deploy-grid {\n    display: grid;\n    grid-template-columns: 1fr 1fr;\n    gap: 14px;\n  }\n\n  .deploy-grid .card .name {\n    font-size: 13px;\n    font-weight: 600;\n    margin: 0 0 12px;\n    color: var(--ink);\n  }\n\n  .steps {\n    margin: 0;\n    padding-left: 18px;\n    font-size: 13px;\n    color: #c3ccd8;\n  }\n  .steps li { margin-bottom: 8px; }\n\n  code {\n    font-family: var(--mono);\n    font-size: .92em;\n    color: var(--accent);\n    background: var(--panel-2);\n    border: 1px solid var(--line);\n    border-radius: 5px;\n    padding: 1px 6px;\n  }\n\n  footer {\n    margin-top: 48px;\n    padding-top: 20px;\n    border-top: 1px solid var(--line);\n    font-size: 12px;\n    color: #586475;\n    text-align: center;\n  }\n\n  footer a { color: var(--accent); text-decoration: none; }\n  footer a:hover { text-decoration: underline; }\n\n  @media (max-width: 620px) {\n    .wrap { padding: 36px 16px 60px; }\n    .deploy-grid { grid-template-columns: 1fr; }\n    .panel { padding: 18px; }\n  }\n</style>\n</head>\n<body>\n<div class=\"wrap\">\n  <header>\n    <div class=\"brand\"><span class=\"dot\"></span> SHORT / VIDEOS</div>\n    <h1>短视频解析 · 双平台边缘版</h1>\n    <p class=\"lede\">把短视频解析与媒体代理能力收敛到一份平台无关的边缘代码，同一套入口即可部署在 Cloudflare 与 EdgeOne，国内外都能运行。</p>\n  </header>\n\n  <h2>它做什么</h2>\n  <div class=\"features\">\n    <div class=\"card\">\n      <h3>游客 Cookie 解析</h3>\n      <p>用内置的抖音游客 Cookie 本地签名请求详情接口，无需账号登录。粘贴分享链接取回无水印直链与完整元数据，视频、图集、实况统一输出。</p>\n    </div>\n    <div class=\"card\">\n      <h3>防盗链代理</h3>\n      <p>流式转发解析出的媒体直链，注入对应平台的 Referer，解决 403 防盗链，边下边播不落盘。</p>\n    </div>\n    <div class=\"card\">\n      <h3>双平台通用</h3>\n      <p>一份 <code>edge-core/</code> 核心生成全部入口，同时兼容 Workers 与 Pages 两种运行时。</p>\n    </div>\n    <div class=\"card\">\n      <h3>统一路由</h3>\n      <p>解析与代理共用 <code>/api/parse</code>、<code>/api/proxy</code> 两个端点，切换平台无需改代码。</p>\n    </div>\n    <div class=\"card\">\n      <h3>多平台接入</h3>\n      <p>一个接口自动识别抖音、微博、B站、快手、小红书、豆包、即梦、今日头条、最右、皮皮虾、皮皮搞笑、豆包对话页与网易云的分享链接，统一输出同一套媒体 JSON。</p>\n    </div>\n    <div class=\"card\">\n      <h3>用户主页解析</h3>\n      <p><code>/api/user</code> 用登录态抓取指定抖音用户的作品列表，每条输出同一套媒体 JSON。属敏感接口，须按部署平台配置 <code>CF_USER_API_KEY</code> / <code>EO_USER_API_KEY</code> / <code>EO_CN_USER_API_KEY</code> 并用 <code>X-API-Key</code> 头鉴权；登录 Cookie 走 secret 注入。</p>\n    </div>\n  </div>\n\n  <h2>接口一览</h2>\n\n  <div class=\"panel\">\n    <div class=\"panel-head\">\n      <span class=\"endpoint\">/api/parse</span>\n      <span class=\"tag\">解析</span>\n    </div>\n    <p>支持 GET <code>?url=</code> 与 POST（JSON / 表单 / 纯文本），返回统一的 JSON 结构，含标题、作者、封面、直链、画质、时长与备选链接。</p>\n    <pre><span class=\"tok-com\"># 调用示例</span>\n<span class=\"tok-kw\">curl</span> -s <span class=\"tok-str\">\"https://你的域名/api/parse?url=抖音分享链接\"</span></pre>\n  </div>\n\n  <div class=\"panel\">\n    <div class=\"panel-head\">\n      <span class=\"endpoint\">/api/proxy</span>\n      <span class=\"tag\">媒体代理</span>\n    </div>\n    <p>接收媒体直链（明文或 Base64），按 <code>type</code> 注入 Referer 流式转发。<code>mediatype</code> 不传时自动探测视频或图片。</p>\n    <pre><span class=\"tok-com\"># 调用示例</span>\n<span class=\"tok-kw\">curl</span> -L -o video.mp4 \\\n  <span class=\"tok-str\">\"https://你的域名/api/proxy?proxyurl=$(echo -n '视频直链' | base64)&amp;type=douyin&amp;download=false\"</span></pre>\n  </div>\n\n  <div class=\"panel\">\n    <div class=\"panel-head\">\n      <span class=\"endpoint\">/api/user</span>\n      <span class=\"tag\">用户主页</span>\n    </div>\n    <p>用登录态抓取抖音用户主页作品列表。支持 GET <code>?url=</code>/<code>?id=</code>/<code>?count=</code> 与 POST。<code>data</code> 含 <code>sec_uid</code>、<code>total</code>、<code>has_more</code> 与 <code>list</code>（作品数组在 <code>data.list</code>，每条与解析接口同结构，<code>count</code> 取 1–200）。须按部署平台配置 <code>CF_USER_API_KEY</code> / <code>EO_USER_API_KEY</code> / <code>EO_CN_USER_API_KEY</code> 并用 <code>X-API-Key</code> 头鉴权（该平台未配置时返回 503「接口未启用」，key 错误返回 401）；另需 <code>DOUYIN_LOGIN_COOKIE</code> secret 或单次请求用 <code>X-Douyin-Cookie</code> 头注入，否则返回 401「需要登录」。</p>\n    <pre><span class=\"tok-com\"># 调用示例（须带 X-API-Key）</span>\n<span class=\"tok-kw\">curl</span> -s -H <span class=\"tok-str\">\"X-API-Key: 你的key\"</span> <span class=\"tok-str\">\"https://你的域名/api/user?url=抖音用户主页&amp;count=18\"</span>\n<span class=\"tok-kw\">curl</span> -s -H <span class=\"tok-str\">\"X-API-Key: 你的key\"</span> <span class=\"tok-str\">\"https://你的域名/api/user?id=sec_uid&amp;count=18\"</span></pre>\n  </div>\n\n  <div class=\"panel\">\n    <div class=\"panel-head\">\n      <span class=\"endpoint\">/api/comment</span>\n      <span class=\"tag\">评论/回复</span>\n    </div>\n    <p>用游客态抓取作品评论列表。传 <code>id</code>（作品 aweme_id）或 <code>url</code>（分享链接），可选 <code>cursor</code>（默认 0）与 <code>count</code>（1–50，默认 20）。带 <code>comment_id</code> 时改抓该条评论的回复列表（count 1–30，默认 10）。<code>data</code> 含 <code>comments</code>、<code>cursor</code>、<code>has_more</code>、<code>total</code>。每条评论的 <code>emojis</code> 是「<code>[微笑]</code> 等占位符 → 表情图 URL」映射，前端据此把文字替换成表情图。公开接口，无需 key。</p>\n    <pre><span class=\"tok-com\"># 评论列表</span>\n<span class=\"tok-kw\">curl</span> -s <span class=\"tok-str\">\"https://你的域名/api/comment?id=作品ID&amp;count=20\"</span>\n<span class=\"tok-com\"># 某条评论的回复</span>\n<span class=\"tok-kw\">curl</span> -s <span class=\"tok-str\">\"https://你的域名/api/comment?id=作品ID&amp;comment_id=评论ID\"</span></pre>\n  </div>\n\n  <div class=\"panel\">\n    <div class=\"panel-head\">\n      <span class=\"endpoint\">/api/health</span>\n      <span class=\"tag\">探活</span>\n    </div>\n    <p>静态健康检查端点，固定返回 200，不访问任何上游平台、不消耗签名或代理资源，适合用作监控探活与可用性检测，频繁访问也不会触发平台风控。返回 <code>{\"code\":200,\"msg\":\"ok\",\"data\":{\"status\":\"ok\"}}</code>。</p>\n    <pre><span class=\"tok-com\"># 调用示例</span>\n<span class=\"tok-kw\">curl</span> -s <span class=\"tok-str\">\"https://你的域名/api/health\"</span></pre>\n  </div>\n\n  <h2>API 接入使用</h2>\n  <div class=\"panel\">\n    <p>接入分两步。先调用 <code>/api/parse</code> 把分享链接解析成无水印直链，再把返回的 <code>data.url</code> 交给 <code>/api/proxy</code> 注入 Referer 播放，即可绕过防盗链。解析结果里的封面、图集与备选画质同样可以走代理。</p>\n\n    <span class=\"lang-tag\">cURL · 解析</span>\n    <pre><span class=\"tok-com\"># GET 方式</span>\n<span class=\"tok-kw\">curl</span> -s <span class=\"tok-str\">\"https://你的域名/api/parse?url=抖音分享链接\"</span>\n\n<span class=\"tok-com\"># POST 方式（JSON）</span>\n<span class=\"tok-kw\">curl</span> -s -X POST <span class=\"tok-str\">\"https://你的域名/api/parse\"</span> \\\n  -H <span class=\"tok-str\">\"Content-Type: application/json\"</span> \\\n  -d <span class=\"tok-str\">'{\"url\":\"抖音分享链接\"}'</span></pre>\n\n    <span class=\"lang-tag\">JavaScript · 解析并播放</span>\n    <pre><span class=\"tok-kw\">const</span> API = <span class=\"tok-str\">\"https://你的域名\"</span>;\n\n<span class=\"tok-com\">// 1. 解析分享链接，取回无水印直链</span>\n<span class=\"tok-kw\">const</span> res = <span class=\"tok-kw\">await</span> <span class=\"tok-kw\">fetch</span>(<span class=\"tok-str\">`${API}/api/parse?url=${encodeURIComponent(shareUrl)}`</span>);\n<span class=\"tok-kw\">const</span> { data } = <span class=\"tok-kw\">await</span> res.json();\n\n<span class=\"tok-com\">// 2. 把直链交给代理播放，绕过 403 防盗链</span>\n<span class=\"tok-kw\">const</span> proxy = <span class=\"tok-str\">`${API}/api/proxy?proxyurl=${btoa(data.url)}&amp;type=douyin&amp;download=false`</span>;\nvideoEl.src = proxy;</pre>\n\n    <span class=\"lang-tag\">cURL · 用户主页</span>\n    <pre><span class=\"tok-com\"># 需配置对应平台的 *_USER_API_KEY（X-API-Key）与 DOUYIN_LOGIN_COOKIE，否则返回 503 / 401</span>\n<span class=\"tok-kw\">curl</span> -s -H <span class=\"tok-str\">\"X-API-Key: 你的key\"</span> <span class=\"tok-str\">\"https://你的域名/api/user?url=抖音用户主页&amp;count=18\"</span>\n\n<span class=\"tok-com\"># 单次请求用请求头注入登录 Cookie</span>\n<span class=\"tok-kw\">curl</span> -s -H <span class=\"tok-str\">\"X-API-Key: 你的key\"</span> <span class=\"tok-str\">\"https://你的域名/api/user?id=sec_uid\"</span> \\\n  -H <span class=\"tok-str\">\"X-Douyin-Cookie: 你的登录Cookie\"</span></pre>\n\n    <span class=\"lang-tag\">JavaScript · 拉取用户作品</span>\n    <pre><span class=\"tok-com\">// data.list 为作品数组，每条与 /api/parse 的 data 同结构</span>\n<span class=\"tok-kw\">const</span> res = <span class=\"tok-kw\">await</span> <span class=\"tok-kw\">fetch</span>(<span class=\"tok-str\">`${API}/api/user?id=${secUid}&amp;count=18`</span>, { headers: { <span class=\"tok-str\">\"X-API-Key\"</span>: API_KEY } });\n<span class=\"tok-kw\">const</span> { code, data } = <span class=\"tok-kw\">await</span> res.json();\n<span class=\"tok-kw\">if</span> (code === 401) <span class=\"tok-kw\">throw new</span> <span class=\"tok-kw\">Error</span>(<span class=\"tok-str\">\"需要登录：配置 DOUYIN_LOGIN_COOKIE\"</span>);\n<span class=\"tok-kw\">for</span> (<span class=\"tok-kw\">const</span> item <span class=\"tok-kw\">of</span> data.list) {\n  <span class=\"tok-com\">// item.url 走代理播放，同 /api/parse</span>\n  <span class=\"tok-kw\">const</span> play = <span class=\"tok-str\">`${API}/api/proxy?proxyurl=${btoa(item.url)}&amp;type=douyin&amp;download=false`</span>;\n}</pre>\n\n    <span class=\"lang-tag\">cURL · 评论与回复</span>\n    <pre><span class=\"tok-com\"># 作品评论列表（游客态，无需 key）</span>\n<span class=\"tok-kw\">curl</span> -s <span class=\"tok-str\">\"https://你的域名/api/comment?id=作品ID&amp;cursor=0&amp;count=20\"</span>\n\n<span class=\"tok-com\"># 某条评论的回复列表</span>\n<span class=\"tok-kw\">curl</span> -s <span class=\"tok-str\">\"https://你的域名/api/comment?id=作品ID&amp;comment_id=评论ID&amp;count=10\"</span></pre>\n\n    <span class=\"lang-tag\">JavaScript · 拉取评论</span>\n    <pre><span class=\"tok-com\">// data.comments 为评论数组，可接着用 comment_id 拉回复</span>\n<span class=\"tok-kw\">const</span> res = <span class=\"tok-kw\">await</span> <span class=\"tok-kw\">fetch</span>(<span class=\"tok-str\">`${API}/api/comment?id=${awemeId}&amp;count=20`</span>);\n<span class=\"tok-kw\">const</span> { data } = <span class=\"tok-kw\">await</span> res.json();\n<span class=\"tok-kw\">for</span> (<span class=\"tok-kw\">const</span> c <span class=\"tok-kw\">of</span> data.comments) {\n  <span class=\"tok-com\">// 把 [微笑] 等占位符换成表情图，Unicode emoji 原样保留</span>\n  <span class=\"tok-kw\">let</span> html = c.text;\n  <span class=\"tok-kw\">for</span> (<span class=\"tok-kw\">const</span> [k, url] <span class=\"tok-kw\">of</span> Object.entries(c.emojis || {})) {\n    html = html.replaceAll(k, <span class=\"tok-str\">`&lt;img src=\"${url}\" alt=\"${k}\"&gt;`</span>);\n  }\n  <span class=\"tok-com\">// c.likes / c.user.nickname / c.reply_total；用 c.id 拉回复</span>\n  <span class=\"tok-kw\">const</span> replies = <span class=\"tok-kw\">await</span> <span class=\"tok-kw\">fetch</span>(<span class=\"tok-str\">`${API}/api/comment?id=${awemeId}&amp;comment_id=${c.id}`</span>);\n}</pre>\n\n    <p>解析接口自动识别抖音、微博、B站、快手、小红书、豆包、即梦、今日头条、最右、皮皮虾、皮皮搞笑、豆包对话页与网易云的分享链接，返回的 <code>data</code> 含 <code>title</code>、<code>author</code>、<code>cover</code>、<code>url</code>、<code>quality</code>、<code>duration</code>、<code>images</code> 与 <code>video_backup</code> 等字段。<code>proxyurl</code> 支持明文或 Base64，<code>type</code> 取对应平台名（<code>douyin</code> / <code>weibo</code> / <code>bilibili</code> / <code>kuaishou</code> / <code>xiaohongshu</code> / <code>doubao</code> / <code>jimeng</code> / <code>toutiao</code> / <code>zuiyou</code> / <code>pixia</code> / <code>pigx</code> / <code>doubao-duihua</code> / <code>wangyiyun</code>）决定注入的 Referer。网易云额外接受 <code>level</code> 与 <code>type</code> 查询参数（如 <code>?id=歌曲ID&amp;level=lossless&amp;type=json</code>）。用户主页接口 <code>/api/user</code> 的 <code>data</code> 为 <code>{sec_uid, total, has_more, list}</code>，作品数组在 <code>list</code>，<code>count</code> 取 1–200。评论接口 <code>/api/comment</code> 的 <code>data</code> 为 <code>{comments, cursor, has_more, total}</code>，传 <code>comment_id</code> 时返回该条评论的回复；每条评论的 <code>emojis</code> 为表情占位符到图片 URL 的映射。</p>\n    <p>服务可用环境变量 <code>ALLOWED_ORIGINS</code> 限制接入域名，多个域名用逗号分隔，支持单域名、子域名与泛域名 <code>*.example.com</code>；留空则放行全部。配置后仅来源命中白名单的请求可接入，其余返回 403。走 GitHub 部署时，给三个平台分别填 <code>CF_ALLOWED_ORIGINS</code>（Cloudflare）、<code>EO_ALLOWED_ORIGINS</code>（EdgeOne 海外）、<code>EO_CN_ALLOWED_ORIGINS</code>（EdgeOne 国内），每个都可填在 Secrets 或 Variables（同名时 Secret 优先），更新部署会自动注入对应平台，无需改代码。</p>\n  </div>\n\n  <h2>部署</h2>\n  <div class=\"deploy-grid\">\n    <div class=\"card\">\n      <p class=\"name\">Cloudflare</p>\n      <ol class=\"steps\">\n        <li>本地调试：<code>npm run dev-cf</code></li>\n        <li>登录：<code>npx wrangler login</code></li>\n        <li>发布 Workers：<code>npx wrangler deploy</code></li>\n        <li>发布 Pages：<code>npx wrangler pages deploy .</code></li>\n      </ol>\n    </div>\n    <div class=\"card\">\n      <p class=\"name\">EdgeOne</p>\n      <ol class=\"steps\">\n        <li>本地调试：<code>npm run dev-eo</code></li>\n        <li>登录：<code>npx edgeone login</code></li>\n        <li>发布：<code>npx edgeone makers deploy</code></li>\n        <li>或在控制台上传 <code>workers/unified.js</code></li>\n      </ol>\n    </div>\n  </div>\n\n  <div class=\"panel\">\n    <p>推送到 <code>main</code> 分支会由 GitHub Actions 自动部署 Cloudflare 与 EdgeOne（含国内版）。所需密钥与变量见 <code>README_EDGE.md</code>。改动解析或代理核心后，先运行 <code>python3 scripts/build.py</code> 同步生成物再提交。</p>\n    <p>Cloudflare 想用自有域名，给仓库填变量 <code>CF_CUSTOM_DOMAIN</code>（Secrets 或 Variables 均可），CI 会把 <code>api.example.com</code> 这类域名自动绑定为 Custom Domain（纯域名，不带 <code>/*</code>）；留空则保留 <code>*.workers.dev</code>。本说明页已内联进 Worker，访问 <code>/index2.html</code> 即可看到本页，API 走同域 <code>/api/*</code>。</p>\n    <p>抖音游客 Cookie 由 GitHub Actions 每周自动刷新：无登录浏览器 mint 新凭证后提交并重部署；失败会保留旧凭证并开 issue 提醒。本地可用 <code>npm run seed</code> 手动刷新。</p>\n  </div>\n\n  <footer>\n    <div>短视频解析 + 媒体代理 · Cloudflare / EdgeOne 通用 · 详见 README_EDGE.md</div>\n    <div style=\"margin-top:8px;\">原作者：<a href=\"https://github.com/jiuhunwl/short_videos\" target=\"_blank\" rel=\"noopener\">https://github.com/jiuhunwl/short_videos</a></div>\n  </footer>\n</div>\n</body>\n</html>\n";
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
