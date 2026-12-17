# 短视频解析 · 双平台通用版

把原项目的解析与媒体代理能力改造成 **Cloudflare + EdgeOne 国内外都能运行** 的边缘版本，并新增一个通过 API 接入的说明页（`/index2.html`）。

## 部署形态一览

同一份核心逻辑（`edge-core/`），四种入口任选其一：

说明页 `index2.html` 会被 `build.py` 内联进 `workers/unified.js`，Workers 形态访问 `/index2.html`（或别名 `/index2`）即可看到说明页；根路径 `/` 保持 404 JSON 兜底，不再显示说明页。Pages 形态把 `index2.html` 作为静态文件直接返回。

| 平台 | 入口文件 | 部署方式 | 路由 |
|------|----------|----------|------|
| Cloudflare Workers | `workers/unified.js` | `wrangler deploy` 或控制台粘贴 | `/index2.html`（说明页）、`/api/parse`、`/api/proxy`、`/api/user`、`/api/comment`、`/api/health` |
| EdgeOne Workers | `workers/unified.js` | 控制台上传 JS | `/index2.html`（说明页）、`/api/parse`、`/api/proxy`、`/api/user`、`/api/comment`、`/api/health` |
| Cloudflare Pages | `functions/api/*.js` + `index2.html` | 连接仓库或 `wrangler pages deploy` | `/index2.html`（说明页）、`/api/parse`、`/api/proxy`、`/api/user`、`/api/comment`、`/api/health` |
| EdgeOne Pages | `functions/api/*.js` + `index2.html` | 连接仓库，自动识别 `functions/` | `/index2.html`（说明页）、`/api/parse`、`/api/proxy`、`/api/user`、`/api/comment`、`/api/health` |

所有入口同时导出：

- `export default { fetch(request, env, ctx) }` —— Workers 运行时
- `export async function onRequest(context)` —— Pages Functions 运行时

因此同一个文件在两个厂商、两种产品形态下都能跑，国内外可用。

## 目录结构

```
index2.html                说明页：通过 API 接入解析 + 代理（Workers 形态内联进 unified.js 的 /index2.html）
workers/unified.js         单文件 Worker（解析 + 代理双路由，零外部依赖）
functions/api/parse.js     Pages 路由：解析（核心已内联）
functions/api/proxy.js     Pages 路由：媒体代理（核心已内联）
functions/api/user.js      Pages 路由：用户主页（核心已内联，需登录 Cookie）
functions/api/comment.js   Pages 路由：评论/回复（核心已内联，游客态）
functions/api/health.js    Pages 路由：探活（静态，不访问上游）
edge-core/parser.js        解析核心 + 多平台分派（平台无关）
edge-core/proxy.js         代理核心源（平台无关）
edge-core/user.js          用户主页入口 handleUser（需登录 Cookie）
edge-core/comment.js       评论/回复入口 handleComment（游客态签名，无需 key）
edge-core/douyin-emoji.js  抖音表情码 → 图片 URL 表（评论文本占位符替换）
edge-core/platforms/douyin-home.js  抖音用户主页 feed 抓取（复用登录态签名）
edge-core/seeds.js         抖音游客 Cookie 罐 + 浏览器指纹（自动刷新覆写）
edge-core/douyin-sign.js   a_bogus / secsdk / msToken 签名库
edge-core/platforms/       各平台解析模块（微博/B站/快手/小红书/豆包/即梦/头条/最右/皮皮虾/皮皮搞笑/豆包对话/网易云）
scripts/mint-seeds.mjs     用 Playwright 无登录访问抖音生成游客 Cookie
scripts/mint-login.mjs     持久化 profile 扫码登录抖音，导出登录 Cookie
scripts/build.py           从 edge-core/ 内联生成四个入口
wrangler.toml              Cloudflare Workers 部署配置
```

`workers/unified.js` 与 `functions/api/*.js` 由 `edge-core/` 内联生成，避免 Pages 对相对导入的解析差异。此外 `index2.html` 会被内联进 `workers/unified.js` 的 `/index2.html` 路由，Workers 形态访问该路径即可看到说明页，根路径 `/` 仍是 404 JSON 兜底。改动核心或说明页后重跑 `python3 scripts/build.py` 重新生成。

## 抖音游客 Cookie

抖音详情接口改用 `www.douyin.com` 的签名接口，依赖一组游客 Cookie（非账号密码，匿名会话凭证）配合本地签名：

- `edge-core/seeds.js` 保存 3 个游客 seed（`ttwid` / `UIFID_TEMP` / `s_v_web_id` / `webid`）和一套浏览器指纹。解析时按顺序挑最优 seed，请求失败自动切换下一个。
- 每次详情请求在本地生成 `a_bogus`、`x-secsdk-web-signature`、`msToken`，无需外部签名服务，平台无关。
- 游客 Cookie 有效期约一年，通过 `.github/workflows/refresh-seeds.yml` 每周自动刷新。

手动刷新（需本机有 Chromium，或用 `PLAYWRIGHT_CHROMIUM_PATH` 指定）：

```bash
npm install
npx playwright install --with-deps chromium
SEED_COUNT=3 npm run seed    # 覆写 edge-core/seeds.js
python3 scripts/build.py      # 重新内联生成四个入口
```

刷新工作流用无登录浏览器访问抖音拿新 Cookie，成功后 commit `seeds.js` 与生成物，并重新部署三平台；拿不到新 Cookie 时保留现有 seeds，并自动开/更新一个 issue 提醒。

## 支持的平台

`/api/parse` 按分享链接的域名自动分派到对应解析器，统一输出 3.0 版媒体 JSON（`code/msg/data` + 16 个基础字段）：

| 平台 | 支持的链接 | 解析方式 |
|------|-----------|----------|
| 抖音 | `douyin.com`、`iesdouyin.com` | www 游客 Cookie + 本地签名详情接口，视频/图集/实况、原画 |
| 微博 | `weibo.com/tv`（`show?fid=` / `show/{id}`）、`video.weibo.com`、`t.cn` 短链、`m.weibo.cn`、`数字:数字` 纯 mid | 官方 component 接口取多码率直链，免登录；fid 也支持放在 `#` 后 |
| B站 | `bilibili.com/video/BV…`、`b23.tv` 短链 | view + playurl 接口，支持分 P，免登录 |
| 快手 | `kuaishou.com`（短链 + `/short-video`、`/long-video`、`/photo`） | 抓页面 `INIT_STATE`/`APOLLO_STATE`，视频/图集/单图 |
| 小红书 | `xiaohongshu.com`、`xhslink.com` | 抓页面 `__INITIAL_STATE__`，视频/图文/实况，图片去水印 |
| 豆包 | `doubao.com` 分享链接（`share_id` + `video_id`） | 官方分享接口 + 游客 ttwid |
| 即梦 | `jimeng.jianying.com`（`item_id` 或纯数字 ID） | 官方 `get_item_info`，多码率备选 |
| 今日头条 | `toutiao.com/video/{id}`、`ixigua.com` | 抓页面 `RENDER_DATA`，免登录 |
| 最右 | `xiaochuankeji.cn`、`zuiyou.com`（带 `pid`） | 官方 `detail_h5` 接口，免登录 |
| 皮皮虾 | `pipix.com`（短链跳转 + `/item/`） | 官方 `cell_h5_comment` 接口，免登录，图文/视频 |
| 皮皮搞笑 | `pipigx.com`、`ippzone.com`（带 `pid` + `mid`） | 官方 `fetch_content` 接口，免登录 |
| 豆包对话页 | `doubao.com/chat/`、`/thread/` | 抓 `script[data-fn-args]`，提取无水印原图/视频 |
| 网易云 | `music.163.com`、`163cn.tv`（带 `id`） | eapi 本地 AES 签名取播放直链，需 `level`/`type` 参数 |

其中抖音以外的平台免登录；B站受登录态影响可能无法取到高码率，网易云高音质取决于 Cookie 权益。网易云是音频解析，额外参数 `level`（`standard`/`exhigh`/`lossless`/`hires`/`sky`/`jyeffect`/`jymaster`，默认 `exhigh`）与 `type`（`json`/`text`/`down`，默认 `json`）从链接 query 读取，例如 `https://music.163.com/song?id=123&level=lossless&type=json`。解析出的直链配合 `/api/proxy` 使用时，`type` 传对应平台名即可注入正确 Referer。

## 用户主页解析（需登录）

`/api/user` 抓取指定抖音用户的主页作品列表，需登录态 Cookie（feed 接口 `/aweme/v1/web/aweme/post/` 无登录态取不到数据）。与 `/api/parse` 的单条契约不同，`data` 是作品数组，每条走同一套 16 字段契约。此接口可借登录 Cookie 抓取任意用户主页，属敏感接口，必须按部署平台配置对应的 key 变量并用 `X-API-Key` 请求头鉴权，未配置时接口禁用。

- **服务端 key 校验**：三个部署平台各填一个独立变量 `CF_USER_API_KEY`（Cloudflare）、`EO_USER_API_KEY`（EdgeOne 海外）、`EO_CN_USER_API_KEY`（EdgeOne 国内），每个都可填在 Secrets 或 Variables（同名时 Secret 优先），CI 部署时分别注入对应平台。请求须带 `X-API-Key: 你的key` 且匹配才放行；该平台未填 key 变量时接口返回 503「接口未启用」，key 缺失或错误返回 401。`OPTIONS` 预检不受 key 校验影响。三者相互独立，只配其中一个也能正常用，未填的平台接口禁用。
- 复用 `douyin-sign.js` 的本地签名（`a_bogus`/`msToken`/secsdk），只把游客凭证换成登录 Cookie，无需外部签名服务。
- 登录 Cookie 在 GitHub 仓库填一个变量 `DOUYIN_LOGIN_COOKIE`（Secret 或 Variable 都行），CI 部署时自动注入三个平台；也可单次请求用头 `X-Douyin-Cookie` 注入（便于测试，不落库）。两者都没有时返回 401「需要登录」，前端据此提示用户。
- 支持 GET（`?url=` / `?id=` / `?count=`）与 POST（JSON / 表单 / 纯文本）。

**配置方式（推荐，GitHub 里填一次）**

1. 先在任意浏览器登录抖音，拿到登录 Cookie 串。可以本地跑扫码脚本（持久化 profile，登录态跨运行复用）：

```bash
npm install
npx playwright install --with-deps chromium
PLAYWRIGHT_CHROMIUM_PATH=/usr/bin/chromium npm run login   # 弹出二维码，扫码后写入 .douyin-login-cookie.txt
```

   无图形界面的环境可用 `HEADLESS=1 npm run login`，或直接在外部浏览器登录抖音后从开发者工具复制 `document.cookie`。`.douyin-profile/` 与 `.douyin-login-cookie.txt` 已在 `.gitignore`，不会进仓库。

2. 把 Cookie 串填到 GitHub 仓库 → Settings → Secrets and variables → Actions，新增名为 `DOUYIN_LOGIN_COOKIE` 的 Secret（或 Variable）。值就是整串 Cookie，不要包引号、不要换行。

3. 推送或手动触发 `ci-deploy.yml`。三个部署 job 会在部署前把该变量注入平台：Cloudflare 用 `wrangler secret put`，EdgeOne 海外/国内用 `edgeone makers env set`。未配置时只打印 notice 跳过，`/api/user` 返回「需要登录」。

不打算走 GitHub 的话，也可直接在平台侧配置一次：Cloudflare `npx wrangler secret put DOUYIN_LOGIN_COOKIE < .douyin-login-cookie.txt`，EdgeOne 控制台加同名环境变量。CI 的 `DOUYIN_LOGIN_COOKIE` 未配置时不会覆盖平台侧已有值。

调用（须带 `X-API-Key`）：

```bash
curl -s -H "X-API-Key: 你的key" "https://你的域名/api/user?url=抖音用户主页链接&count=18"
curl -s -H "X-API-Key: 你的key" "https://你的域名/api/user?id=sec_uid&count=18"
```

不打算走 GitHub、直接在平台侧配置时，Cloudflare 用 `npx wrangler secret put USER_API_KEY`、EdgeOne 控制台加同名环境变量即可。CI 的三个 key 变量（`CF_USER_API_KEY` / `EO_USER_API_KEY` / `EO_CN_USER_API_KEY`）未配置时同样不会覆盖平台侧已有的 `USER_API_KEY` 值。

登录 Cookie 无法像游客 Cookie 那样纯自动刷新（需扫码或短信登录），到期后只需更新 GitHub 里的 `DOUYIN_LOGIN_COOKIE` 变量并重新部署即可。

## 接口

### 解析接口 `/api/parse`

支持 GET `?url=` 与 POST（JSON / 表单 / 纯文本）。返回统一 JSON：

```json
{
  "code": 200,
  "msg": "解析成功",
  "data": {
    "type": "video",
    "title": "示例",
    "author": {"name": "作者", "id": "123", "avatar": "https://…"},
    "cover": "https://…",
    "url": "https://…",
    "quality": "1080p",
    "duration": 15,
    "size": 10485760,
    "size_label": "10MB",
    "publish_time": "2025-01-01 00:00:00",
    "images": [],
    "live_photo": [],
    "video_backup": [],
    "music": {},
    "extra": {}
  }
}
```

调用：

```bash
curl -s "https://你的域名/api/parse?url=抖音分享链接"
curl -s -X POST "https://你的域名/api/parse" \
  -H "Content-Type: application/json" \
  -d '{"url":"抖音分享链接"}'
```

### 代理接口 `/api/proxy`

解决解析直链的 403 防盗链，流式转发。

```plaintext
GET /api/proxy?proxyurl={媒体直链}&type={douyin|weibo}&mediatype={video|image}&download={true|false}
```

- `proxyurl` 支持 Base64 编码或明文 http(s) URL
- `type` 决定注入的 Referer，取值 `douyin` / `weibo` / `bilibili` / `kuaishou` / `xiaohongshu` / `doubao` / `jimeng` / `toutiao` / `zuiyou` / `pixia` / `pigx` / `doubao-duihua` / `wangyiyun`，默认 `douyin`
- `mediatype` 不传时自动 HEAD 探测
- `download=false` 内联播放，默认触发下载

调用：

```bash
curl -L -o video.mp4 "https://你的域名/api/proxy?proxyurl=$(echo -n '视频直链' | base64)&type=douyin&download=false"
```

### 评论接口 `/api/comment`

抓取抖音作品的评论列表或某条评论的回复列表。游客态签名接口（复用 `/api/parse` 的 `a_bogus`/`msToken`/secsdk 签名与游客 Cookie），公开数据，**无需登录 Cookie，也不校验 X-API-Key**，与 `/api/parse` 同类。支持 GET `?id=` / `?aweme_id=` / `?url=` 与 POST（JSON / 表单）。

| 参数 | 说明 |
|------|------|
| `id` / `aweme_id` | 作品 aweme_id（纯数字）二选一；也可传 `url` 抖音分享链接，自动跳转提取 ID |
| `cursor` | 分页游标，默认 `0` |
| `count` | 每页条数，评论 1–50 默认 20，回复 1–30 默认 10 |
| `comment_id` | 可选。传入则改抓该条评论的回复列表（走 `comment/list/reply/` 接口） |

返回统一 JSON：

```json
{
  "code": 200,
  "msg": "ok",
  "data": {
    "comments": [
      {
        "id": "评论 cid",
        "text": "评论内容，含 [微笑] 等表情占位符",
        "emojis": {"[微笑]": "https://p3-pc-sign.douyinpic.com/obj/…表情图 URL"},
        "create_time": 1735689600,
        "likes": 12,
        "reply_total": 3,
        "reply_to": "被回复的评论 id",
        "reply_to_reply": "被回复的二级评论 id",
        "is_author": false,
        "ip_label": "北京",
        "sticker": null,
        "images": [],
        "user": {"uid": "", "sec_uid": "", "nickname": "昵称", "avatar": "https://…"}
      }
    ],
    "cursor": 20,
    "has_more": true,
    "total": 138
  }
}
```

调用：

```bash
curl -s "https://你的域名/api/comment?id=作品ID&cursor=0&count=20"
curl -s "https://你的域名/api/comment?url=抖音分享链接"
curl -s "https://你的域名/api/comment?id=作品ID&comment_id=评论ID&count=10"
```

Workers 单文件与 Pages 四种入口均支持；`/api/comments`、`/comment` 为等价别名。字段归一化照搬 douyin-tool 的 `normalizeComment`，含表情贴纸、评论配图与用户信息。

**表情显示**：评论 `text` 里的 `[微笑]`、`[赞]` 等是抖音表情占位符文字。每条评论额外返回 `emojis` 映射（只含该文本实际出现的占位符 → 表情图 URL），表情图取自抖音网页版表情表（`douyin-emoji.js`，214 条带签名长效链接，直连无需 Referer/Cookie）。前端按占位符替换为 `<img>` 即可显示表情图，例如把 `[微笑]` 换成 `<img src="data.emojis['[微笑]']">`；映射里没有的占位符保持原文字。Unicode emoji（😀👍）本就是 `text` 里的字符，前端直接显示即可。

### 探活接口 `/api/health`

静态健康检查端点，固定返回 200，不访问任何上游平台、不消耗签名或代理资源，适合用作监控探活与可用性检测。频繁访问不会触发平台风控。

```plaintext
GET /api/health
```

```json
{
  "code": 200,
  "msg": "ok",
  "data": {"status": "ok", "service": "shortv-edge"}
}
```

Workers 与 Pages 四种入口均支持，`/health` 为等价别名。

## 说明页接入

打开 `/index2.html`（Workers 形态）或仓库根的 `index2.html`（Pages 形态）。顶部填写：

- **解析 API**：同域用 `/api/parse`，跨域填完整地址 `https://解析域名/api/parse`
- **代理 API**：同上，`/api/proxy`
- **X-API-Key**：`/api/user` 服务端鉴权用，填 GitHub 里对应平台的 `CF_USER_API_KEY` / `EO_USER_API_KEY` / `EO_CN_USER_API_KEY` 值；`/api/parse` 与 `/api/proxy` 不校验 key

粘贴分享链接点「解析」即可。结果里的视频、封面、图片、备选画质、音乐都会自动拼上代理地址，绕过防盗链。解析失败时下方「查看原始 JSON」会显示后端返回。

## 部署步骤

统一通过两个 npm 脚本作为部署入口，二者读取同一份 `workers/unified.js`（由 `edge-core/` 生成）：

- `npm run dev-cf` —— Cloudflare 侧入口（等价于 `wrangler dev`，本地开发调试；发布用 `npx wrangler deploy`）
- `npm run dev-eo` —— EdgeOne 侧入口（等价于 `edgeone makers dev`，本地开发调试）

首次使用先安装依赖并登录对应平台 CLI：

```bash
npm install
npx wrangler login        # Cloudflare 侧
npx edgeone login         # EdgeOne 侧
```

### Cloudflare（Workers / Pages）

```bash
npm run dev-cf            # 本地调试，读取 wrangler.toml
npx wrangler deploy       # 发布 Workers，入口 workers/unified.js
npx wrangler pages deploy .   # 发布 Pages（functions/ + index2.html）
```

Pages 方式也可直接在 Cloudflare Dashboard → Pages → 连接 Git 仓库，构建命令留空，输出目录填 `.`。

### EdgeOne（Workers / Pages）

```bash
npm run dev-eo            # 本地调试
```

CLI 发布：

```bash
npx edgeone makers deploy
```

或走控制台：

- Workers：EdgeOne 控制台 → 边缘函数 → 新建，上传 `workers/unified.js` 全文，绑定触发规则（路径匹配 `/api/*`），得到访问域名。
- Pages：EdgeOne Pages → 导入 Git 仓库，框架预设选「其他/静态」，`functions/` 目录会被自动识别为 Serverless 函数，`index2.html` 作为说明页，部署后访问 `/index2.html` 即可使用。

> `dev-cf` / `dev-eo` 均为本地开发入口；两者共用同一套路由 `/api/parse`、`/api/proxy`，无需改代码即可切换平台。发布到生产环境按上面各平台的发布命令或控制台操作执行。

## GitHub 自动部署

`push` 或合并到 `main` 分支会自动走 `.github/workflows/ci-deploy.yml`；`pull_request` 只跑校验、不部署；也可在 Actions 页面手动 `workflow_dispatch` 触发。

工作流分四段：

- `verify`：重跑 `python3 scripts/build.py` 比对生成物是否与 `edge-core/` 同步，并对六个入口做 `node --check` 语法校验。生成物没同步会直接失败，需先本地重跑 build 再提交。
- `deploy-cf`：发布到 Cloudflare Workers（`npm run deploy-cf`，读取 `wrangler.toml`）。
- `deploy-eo`：发布到 EdgeOne 海外版 Makers。
- `deploy-eo-cn`：发布到 EdgeOne 国内版 Makers。

三个部署 job 都依赖 `verify` 通过，且各自检查凭据；凭据缺失时只打印 `::notice::` 并跳过，不会让整个工作流失败。因此只配其中一个平台的密钥也能正常用。

### 游客 Cookie 定时刷新

`.github/workflows/refresh-seeds.yml` 每周一 04:00 UTC（北京时间 12:00）运行一次，也可在 Actions 页面手动 `workflow_dispatch`：

1. 用 Playwright 无登录访问抖音，mint 3 个新游客 seed（最多重试 3 次）。
2. 成功则重跑 `build.py`、commit `seeds.js` 与生成物、推送 `main`，并重新部署三平台。
3. 失败则保留现有 seeds，不部署，自动开或更新一个 issue 提醒。

它复用上面同一组 Secrets / Variables，`concurrency` 与 `ci-deploy.yml` 同为 `production-deploy`，避免两个工作流同时部署打架。

### 绑定 Cloudflare 自定义域名

Cloudflare Workers 默认域名是 `*.workers.dev`。想用自有域名，在仓库填一个变量 `CF_CUSTOM_DOMAIN`（Secret 或 Variable 均可，同名时 Secret 优先），`deploy-cf` 会在部署前自动把它写成 `wrangler.toml` 的 `[[routes]]` 自定义域名并由 `wrangler deploy` 绑定，不用手改配置文件。

- 值可以是裸域名 `api.example.com`，也可以是带协议/端口/路径的 URL（会先归一化到主机名，例如 `https://api.example.com:8443/path` → `api.example.com`）。写入的 `pattern` 是纯主机名（不带 `/*`），并带 `custom_domain = true`，对应 Cloudflare 的 Custom Domain 绑定方式。
- 留空则打印 notice 跳过，保留 `*.workers.dev` 默认域名，不影响其它平台。
- 前提是该域名已添加到当前 Cloudflare 账户的某个 zone，且 DNS 记录指向该 Worker（CNAME 到 `*.workers.dev`），`wrangler` 才有权限绑定；否则部署会报错，按提示把域名加入账户即可。
- 改完变量手动触发一次 `workflow_dispatch` 或 push 到 main 即生效。

说明页 `index2.html` 已内联进 Worker，绑定自定义域名后访问 `/index2.html`（或 `/index2`）就能看到说明页，API 走同一域名的 `/api/*`，无需再单独部署 Pages。根路径 `/` 保持 404 JSON 兜底，不再显示说明页。绑定用 Custom Domain（`pattern` 不带 `/*`，`custom_domain = true`），域名需已在账户的某个 zone 内。

### 需要配置的 Secrets

在仓库 Settings → Secrets and variables → Actions 里添加：

| Secret | 用途 |
|--------|------|
| `CLOUDFLARE_API_TOKEN` | Cloudflare API Token（部署 Workers 必需） |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 账户 ID |
| `CF_CUSTOM_DOMAIN` | 可选。Cloudflare Workers 自定义域名；填了 CI 自动绑定为 Custom Domain，未填则保留 `*.workers.dev` 默认域名。也可填在 Variables 里 |
| `EDGEONE_PAGES_API_TOKEN` | EdgeOne 海外版 API Token |
| `EDGEONE_CN_API_TOKEN` | EdgeOne 国内版 API Token（国内版部署必需） |
| `CF_USER_API_KEY` | 可选但 Cloudflare 的 `/api/user` 必需。该平台的服务端鉴权 key，CI 注入为 `USER_API_KEY`；未填时该平台 `/api/user` 返回 503「接口未启用」。也可填在 Variables 里 |
| `EO_USER_API_KEY` | 可选但 EdgeOne 海外版的 `/api/user` 必需。CI 注入为 `USER_API_KEY`；未填时该平台 `/api/user` 返回 503。也可填在 Variables 里 |
| `EO_CN_USER_API_KEY` | 可选但 EdgeOne 国内版的 `/api/user` 必需。CI 注入为 `USER_API_KEY`；未填时该平台 `/api/user` 返回 503。也可填在 Variables 里 |
| `DOUYIN_LOGIN_COOKIE` | 可选。`/api/user` 用户主页解析所需登录 Cookie；填了 CI 自动注入三平台，未填则该接口返回「需要登录」。也可填在 Variables 里 |
| `CF_ALLOWED_ORIGINS` | 可选。Cloudflare 接入域名白名单；也可填在 Variables 里，详见「接入域名白名单」 |
| `EO_ALLOWED_ORIGINS` | 可选。EdgeOne 海外版白名单；也可填在 Variables 里 |
| `EO_CN_ALLOWED_ORIGINS` | 可选。EdgeOne 国内版白名单；也可填在 Variables 里 |

三个白名单变量各自独立，均可填在 Secrets 或 Variables 里（填 Secret 时同名的 Variable 会被忽略）。留空 = 该平台放行全部。

### 可选 Variables

不填则用括号里的默认值：

| Variable | 默认值 | 用途 |
|----------|--------|------|
| `EDGEONE_AREA` | `overseas` | EdgeOne 海外版区域 |
| `EDGEONE_PROJECT` | `shortv-edge` | 海外版项目名 |
| `EDGEONE_CN_PROJECT` | `shortv-edge-cn` | 国内版项目名 |
| `EDGEONE_LINK_MODE` | `auto` | 项目 link 模式 |
| `CF_CUSTOM_DOMAIN` | 空（用 workers.dev） | Cloudflare 自定义域名，CI 自动绑定为 Workers 路由；也可填在 Secrets 里 |
| `CF_ALLOWED_ORIGINS` | 空（放行全部） | Cloudflare 白名单，CI 注入；也可填在 Secrets 里 |
| `EO_ALLOWED_ORIGINS` | 空（放行全部） | EdgeOne 海外版白名单，CI 注入；也可填在 Secrets 里 |
| `EO_CN_ALLOWED_ORIGINS` | 空（放行全部） | EdgeOne 国内版白名单，CI 注入；也可填在 Secrets 里 |
| `CF_USER_API_KEY` | 空（该平台 `/api/user` 禁用） | Cloudflare 的 `/api/user` 鉴权 key，CI 注入为 `USER_API_KEY`；也可填在 Secrets 里 |
| `EO_USER_API_KEY` | 空（该平台 `/api/user` 禁用） | EdgeOne 海外版的 `/api/user` 鉴权 key，CI 注入为 `USER_API_KEY`；也可填在 Secrets 里 |
| `EO_CN_USER_API_KEY` | 空（该平台 `/api/user` 禁用） | EdgeOne 国内版的 `/api/user` 鉴权 key，CI 注入为 `USER_API_KEY`；也可填在 Secrets 里 |

## 接入域名白名单

两个接口共用环境变量 `ALLOWED_ORIGINS` 做接入校验：只有请求来源（`Origin` 头，其次 `Referer` 头的主机名）命中白名单才放行，否则返回 `403 {"code":403,"msg":"接入域名不在白名单内"}`。CORS 预检请求不参与拦截。

- **留空 = 放行全部**：未配置时保持开放接入，配置后才开始拦截。
- **多个域名**：用英文逗号、分号或换行分隔，每条独立填写。
- **三种写法**：
  - `example.com` —— 精确匹配该主机名
  - `app.example.com` —— 子域名，精确匹配该主机名
  - `*.example.com` —— 泛域名，匹配任意子域（不含 `example.com` 本身）
  - 带协议/端口/路径的写法会先归一化到主机名再比较，可直接填接入方给的 URL

**推荐：在 GitHub 给三个平台各填一个独立变量，部署时分别注入。** 在仓库 Settings → Secrets and variables → Actions 里新增下面三个变量，每个都可填在 Secrets 或 Variables（同名时 Secret 优先），值就是该平台要放的域名列表：

| 变量 | 作用平台 | CI 注入方式 |
|------|----------|-------------|
| `CF_ALLOWED_ORIGINS` | Cloudflare Workers / Pages | 部署前写入临时 `wrangler.toml` 的 `[vars].ALLOWED_ORIGINS`（真实域名不进仓库文件） |
| `EO_ALLOWED_ORIGINS` | EdgeOne 海外版 | `link` 之后执行 `edgeone makers env set ALLOWED_ORIGINS` 注入 production 环境 |
| `EO_CN_ALLOWED_ORIGINS` | EdgeOne 国内版 | 同上，注入国内版项目的 production 环境 |

三者相互独立，可填不同域名列表，只配其中一个也能正常用；留空的平台跳过注入，保持放行全部，不影响其它平台。改完变量后手动触发一次 `workflow_dispatch` 或 push 到 main 即生效，无需改代码、无需重跑 build。

不使用 GitHub 时，也可按部署形态直接在平台侧配同名变量（运行时环境变量名统一是 `ALLOWED_ORIGINS`）：

| 部署形态 | 配置位置 |
|----------|----------|
| Cloudflare Workers | `wrangler.toml` 的 `[vars].ALLOWED_ORIGINS`，或 Cloudflare Dashboard → Workers → 设置 → 变量 |
| Cloudflare Pages | Dashboard → Pages → 项目 → 设置 → 环境变量，新增 `ALLOWED_ORIGINS` |
| EdgeOne Workers | EdgeOne 控制台 → 边缘函数 → 对应函数 → 环境变量，新增 `ALLOWED_ORIGINS` |
| EdgeOne Pages | EdgeOne Pages → 项目 → 设置 → 环境变量，新增 `ALLOWED_ORIGINS` |

> 注意：GitHub 填了某个 `*_ALLOWED_ORIGINS` 变量后，CI 会在每次部署时用它的值覆盖对应平台侧同名的 `ALLOWED_ORIGINS` 变量。若只想在平台侧手动维护，就不要在 GitHub 填该平台的变量（或留空）。

各平台可填不同的域名列表，例如 Cloudflare 放一批、EdgeOne 放另一批：

```
# CF_ALLOWED_ORIGINS
example.com, app.example.com

# EO_ALLOWED_ORIGINS / EO_CN_ALLOWED_ORIGINS
*.other.com
```

## 与 PHP API 的关系

原 `api/` 下的 PHP 接口（多平台解析、聚合入口 `sv.php`、媒体代理 `svproxyurl.php`）保持不变，可继续部署在 PHP 服务器。本边缘版覆盖的是原有 Cloudflare Worker 的两个能力（解析 + 代理），并用统一路由和说明页（`/index2.html`）把它们串起来。

## 生成脚本

`workers/unified.js` 与 `functions/api/{parse,proxy,user,comment,health}.js` 由 `scripts/build.py` 从 `edge-core/` 内联生成（在仓库根目录执行）：

```bash
python3 scripts/build.py
```

改动 `edge-core/` 下任意核心文件（`parser.js`、`proxy.js`、`user.js`、`comment.js`、`douyin-emoji.js`、`access.js`、`seeds.js`、`douyin-sign.js`、`platforms/*.js`）后重跑该命令即可同步所有入口。解析入口额外内联 `seeds.js`、`douyin-sign.js` 与 `platforms/` 全部模块；评论入口额外内联 `douyin-emoji.js`；代理入口保持精简不含签名逻辑。新增平台只需在 `edge-core/platforms/` 加一个模块，并在 `parser.js` 的 `PLATFORM_KEY_PATTERNS` 注册域名即可，无需改 build.py。
