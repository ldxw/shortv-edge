// 用真实浏览器无登录访问抖音，生成游客 Cookie 罐并写回 edge-core/seeds.js。
// 配合 .github/workflows/refresh-seeds.yml 定时刷新：mint → commit seeds.js → 重跑 build.py → 三平台部署。
// 用法：PLAYWRIGHT_CHROMIUM_PATH=/usr/bin/chromium node scripts/mint-seeds.mjs
import { chromium } from 'playwright';
import fs from 'node:fs/promises';

const COUNT = Number(process.env.SEED_COUNT || 3);
const OUT = new URL('../edge-core/seeds.js', import.meta.url);
// 复用 seeds.js 里现有的真实 UA（磁盘值），避免脚本内写死指纹导致与签名端不一致。
const seedsSource = await fs.readFile(OUT, 'utf8');
const uaMatch = seedsSource.match(/"ua"\s*:\s*"([^"]+)"/);
const UA = uaMatch ? uaMatch[1] : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36';

const DEVICE = {
  ua: UA,
  screen: [1920, 1080, 1920, 1040],
  window: [1920, 1040, 1920, 953],
  hardware_concurrency: 16,
  device_memory: 16,
  platform: 'Win32',
  browser: 'Chrome',
  browser_version: '150.0.0.0',
};

function jwtWebId(token) {
  try {
    const part = String(token || '').split('.')[1];
    if (!part) return '';
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const raw = Buffer.from(b64 + '='.repeat((4 - b64.length % 4) % 4), 'base64').toString('utf8');
    return raw.match(/"id"\s*:\s*"?([0-9]{8,})"?/)?.[1] || '';
  } catch { return ''; }
}

async function mintOne(browser, index) {
  const context = await browser.newContext({
    userAgent: UA,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  const notes = [];
  try {
    await page.goto('https://www.douyin.com/discover', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(3500);
    let cookies = await context.cookies('https://www.douyin.com');
    let map = Object.fromEntries(cookies.map((c) => [c.name, c.value]));
    if (!map.UIFID_TEMP) {
      await page.goto('https://www.douyin.com/', { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
      await page.waitForTimeout(3000);
      cookies = await context.cookies('https://www.douyin.com');
      map = Object.fromEntries(cookies.map((c) => [c.name, c.value]));
    }
    const webid = jwtWebId(map.web_sign_token) || map.webid || '';
    const seed = {
      id: `seed${index}`,
      ttwid: map.ttwid || '',
      uifid: map.UIFID_TEMP || '',
      svwebid: map.s_v_web_id || 'verify_',
      webid: String(webid || ''),
      created: Math.floor(Date.now() / 1000),
    };
    if (!/^1%7C/.test(seed.ttwid) || seed.ttwid.length < 80) notes.push('ttwid missing');
    if (!/^[0-9a-f]{120,}$/i.test(seed.uifid)) notes.push('UIFID_TEMP missing');
    if (!/^\d{8,}$/.test(seed.webid)) notes.push('webid missing');
    if (notes.length) {
      console.warn(`seed${index}: ${notes.join(', ')}; cookies=${Object.keys(map).join(',')}`);
      return null;
    }
    return seed;
  } finally {
    await context.close();
  }
}

const launchOptions = { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] };
if (process.env.PLAYWRIGHT_CHROMIUM_PATH) launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const browser = await chromium.launch(launchOptions);
const seeds = [];
try {
  for (let i = 0; i < COUNT; i++) {
    const seed = await mintOne(browser, seeds.length);
    if (seed) seeds.push(seed);
    if (seeds.length >= COUNT) break;
  }
} finally {
  await browser.close();
}

if (!seeds.length) {
  console.error('No seeds minted. Douyin may be showing a challenge; try again later or run with a headed browser.');
  process.exit(1);
}

const header = `/**
 * 抖音游客 Cookie 罐（平台无关，由 build.py 内联进解析入口）。
 *
 * 每个 seed 来自一次干净浏览器无登录访问（见 scripts/mint-seeds.mjs），
 * 是匿名会话凭证而非账号密码。ttwid / UIFID_TEMP 有效期约一年。
 *
 * 本文件由 scripts/mint-seeds.mjs 覆写，并由 .github/workflows/refresh-seeds.yml
 * 定时（每周）自动刷新、提交并重新部署三个平台。请勿手工改动字段结构。
 */
`;
const content = `${header}const SEEDS = ${JSON.stringify(seeds, null, 2)};\n\n`
  + `/** 与游客 Cookie 配套的浏览器指纹，签名参数与 a_bogus 全部据此生成。 */\n`
  + `const DEVICE = ${JSON.stringify(DEVICE, null, 2)};\n`;
await fs.writeFile(OUT, content, 'utf8');
console.log(`Wrote ${seeds.length} seed(s) to edge-core/seeds.js`);
for (const s of seeds) console.log(`${s.id}: webid=${s.webid} ttwid=${s.ttwid.length} uifid=${s.uifid.length}`);
