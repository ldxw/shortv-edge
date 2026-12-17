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
