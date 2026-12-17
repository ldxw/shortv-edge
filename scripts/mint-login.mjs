// 用持久化浏览器 profile 扫码登录抖音，导出登录 Cookie 供 /api/user 使用。
// 首次运行：有头浏览器弹出二维码，扫码登录；profile 保存到 .douyin-profile/ 复用登录态。
// 用法：
//   PLAYWRIGHT_CHROMIUM_PATH=/usr/bin/chromium node scripts/mint-login.mjs
//   HEADLESS=1 node scripts/mint-login.mjs          # 无头，打印登录链接（需自行扫码）
//   OUT=/path/to/cookie.txt node scripts/mint-login.mjs
import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROFILE = process.env.PROFILE_DIR || path.join(ROOT, '.douyin-profile');
const OUT = process.env.OUT || path.join(ROOT, '.douyin-login-cookie.txt');
const HEADLESS = process.env.HEADLESS === '1';

const seedsSource = await fs.readFile(path.join(ROOT, 'edge-core', 'seeds.js'), 'utf8');
const uaMatch = seedsSource.match(/"ua"\s*:\s*"([^"]+)"/);
const UA = uaMatch ? uaMatch[1] : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36';

await fs.mkdir(PROFILE, { recursive: true });

const launchOptions = {
  headless: HEADLESS,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
};
if (process.env.PLAYWRIGHT_CHROMIUM_PATH) launchOptions.executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

// launchPersistentContext 直接用目录做持久化 profile，登录态跨运行保留。
const context = await chromium.launchPersistentContext(PROFILE, {
  ...launchOptions,
  userAgent: UA,
  locale: 'zh-CN',
  timezoneId: 'Asia/Shanghai',
  viewport: { width: 1440, height: 900 },
});

const page = context.pages()[0] || (await context.newPage());

function isLoggedIn(map) {
  // 抖音登录态核心字段：sessionid 或 sid_tt 存在且非空。
  return Boolean((map.sessionid && map.sessionid.length > 10) || (map.sid_tt && map.sid_tt.length > 10));
}

async function readCookieMap() {
  const cookies = await context.cookies('https://www.douyin.com');
  return Object.fromEntries(cookies.map((c) => [c.name, c.value]));
}

async function cookieString() {
  const cookies = await context.cookies('https://www.douyin.com');
  return cookies.map((c) => `${c.name}=${c.value}`).join('; ');
}

try {
  await page.goto('https://www.douyin.com/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  let map = await readCookieMap();

  if (!isLoggedIn(map)) {
    console.log('未检测到登录态。请在浏览器中扫码登录抖音（若使用 HEADLESS=1，请在外部浏览器完成登录后把 cookie 写入 OUT 文件）。');
    // 最多等 180 秒扫码，期间每 2 秒检测一次 cookie
    const deadline = Date.now() + 180000;
    while (Date.now() < deadline) {
      await page.waitForTimeout(2000);
      map = await readCookieMap();
      if (isLoggedIn(map)) break;
    }
  }

  map = await readCookieMap();
  if (!isLoggedIn(map)) {
    const hasSession = Boolean(map.sessionid);
    const hasSidTt = Boolean(map.sid_tt);
    console.error(`登录态获取失败：sessionid=${hasSession} sid_tt=${hasSidTt}；cookies=${Object.keys(map).join(',')}`);
    process.exitCode = 1;
  } else {
    const raw = await cookieString();
    await fs.writeFile(OUT, raw, 'utf8');
    console.log(`登录态已保存到 ${OUT}`);
    console.log(`关键字段：sessionid=${map.sessionid ? map.sessionid.length : 0} sid_tt=${map.sid_tt ? map.sid_tt.length : 0} ttwid=${map.ttwid ? map.ttwid.length : 0}`);
    console.log('部署方式：npx wrangler secret put DOUYIN_LOGIN_COOKIE < ' + OUT);
    console.log('或单次请求用头 X-Douyin-Cookie 传入该文件内容。');
  }
} finally {
  await context.close();
}
