# GD Sync 开发交接文档（HANDOFF）

> 面向后续接手的开发者 / AI 助手。记录项目现状、资源 ID、代码结构、踩过的坑与待办事项。
> 最后更新：2027-01-01 23:35（北京时间）

---

## 1. 项目是什么

**GD Sync** 是一个 **Chrome 扩展（Manifest V3）**，非官方工具，用于把 GD 音乐台（`https://music.gdstudio.org`）保存在浏览器 `localStorage` 里、以 `gdmusic_` 开头的全部数据（收藏、播放列表、历史、歌单等）备份到用户自己的 Google Drive，并在其他电脑上整份覆盖恢复。

### 已确认的产品规则（不要随意改）

- Google Drive 里使用**固定文件夹 `GDSTUDIO_BackUp`**：没有就在「同步到云端」时自动创建，已有就复用；文件夹里的其他文件不读、不改、不删。
- 备份文件固定名 **`GDSTUDIO_BackUp.json`**：只认这个名字；始终只有一份；整份覆盖，不保留历史版本。
- 两个操作：「**同步到云端**」= 本地 → 覆盖云端；「**同步到本地**」= 云端 → 覆盖本地并刷新音乐台页面。两者都先弹覆盖确认。
- 打开弹窗先做**网络检测**（能否访问 Google）：顶栏右侧常驻状态胶囊（检测中… / 网络正常 / 无法连接 Google + 手动重测按钮）；网络不通时只显示离线说明页，不显示登录入口；**不做定时轮询**（只打开时检一次 + 手动重测）。
- 权限最小化：`identity`、`identity.email`、`storage`、`scripting` + 4 个 host（`music.gdstudio.org`、`www.googleapis.com`、`oauth2.googleapis.com`、`accounts.google.com`）；**已移除 `tabs`**（`chrome.tabs.query({url})` 等靠 host 权限即可）。
- MV3 CSP 禁止内联事件：popup 里所有按钮都用 `id` + `addEventListener`，**不要写 `onclick` 属性**。
- 名称用 `GD Sync`（非官方声明写在描述/站点/隐私政策里）。
- 备份内容：`localStorage` 中所有 `gdmusic_` 前缀的键，序列化为一个 JSON 对象（`{"gdmusic_fav": "[...]", ...}`）；恢复时先删本机所有 `gdmusic_*` 再写入备份键值对。

---

## 2. 关键资源与 ID 对照（最容易混，务必看清）

### 目录与仓库

| 项 | 值 |
|---|---|
| 项目根目录 | `D:\CodeProject\WebStorm\gd_sync` |
| GitHub 仓库（公开） | https://github.com/linkstartcc/gd_sync |
| 默认分支 | `main` |
| ⚠️ 仓库对象格式 | **SHA-256**（GitHub 上的这个仓库是 sha256；本地也是 sha256。不要再按 sha1 初始化再推，会报 `receiving end does not support this repository's hash algorithm`） |
| 当前版本 | `manifest.json` → `1.0.4` |

### 域名 / 站点（Cloudflare）

| 项 | 值 |
|---|---|
| 域名 | `linkstartcc.cloud`（注册商：腾讯云；**DNS 已托管 Cloudflare**，NS：`daphne.ns.cloudflare.com`、`toby.ns.cloudflare.com`；后续 DNS 记录都在 Cloudflare 的 DNS 面板操作，腾讯云只管续费） |
| 根域名现状 | **根域名 `linkstartcc.cloud` 和 `www` 上另有网站在跑**（一个登录/注册页）。**不要给根域名绑 Worker、不要动那两条 A 记录**，Cloudflare 代理模式即可 |
| 站点部署 | Cloudflare 静态资源 Worker，项目名 `gd-sync-site`（Workers & Pages → gd-sync-site） |
| 临时地址 | `https://gd-sync-site.linkstartcc.workers.dev` |
| **自定义域（正式）** | `https://gd.linkstartcc.cloud` |
| 首页 URL | `https://gd.linkstartcc.cloud/` |
| **隐私政策 URL** | `https://gd.linkstartcc.cloud/privacy`（直接 200；`/privacy.html` 会 307 跳到 `/privacy`，Google 表单里填 `/privacy`） |
| 站点源码 | `site/index.html`、`site/privacy.html`、`site/screenshot.png`（改完要重新上传到 Worker 才生效） |

### Google Cloud / OAuth（项目 `linkstart`，项目编号 `961015317618`，账号 `linkstartcc@gmail.com`）

| 用途 | client_id | 绑定的扩展 ID |
|---|---|---|
| **商店版**（发布用，已在提交的 `manifest.json` 里） | `961015317618-ggc4u2ad4kndsjqcnp51meqeg4rpgu5n.apps.googleusercontent.com` | Chrome Web Store 的 Item ID（见商店后台） |
| **本地调试新版**（当前工作区 `manifest.json` 里，未提交） | `961015317618-lfa5kfj8cd2ggkb1s6fg3do6iejnql09.apps.googleusercontent.com` | `jhfodfoheagplkigmoobndlfoonbbpho`（从 `D:\CodeProject\WebStorm\gd_sync` 解压加载得到的 ID） |
| 旧本地调试（已废弃） | `618777846293-g7uvli48vg0o5hpanju88jgpsdcs9ier.apps.googleusercontent.com` | `ckjaamiclofpekgbnhefnjibohikdbkd`（旧目录 `gd_linkstart` 的 ID，目录改名后失效） |

- OAuth 类型全是「**Chrome 扩展程序**」，项目 ID 填对应扩展 ID；scope 只有 `https://www.googleapis.com/auth/drive.file`（非敏感，数据访问**无需验证**）。
- OAuth 同意屏幕：应用名 `GD Sync`、用户类型外部、应用首页 `https://gd.linkstartcc.cloud/`、隐私政策 `https://gd.linkstartcc.cloud/privacy`、已获授权网域：`github.com`、`linkstartcc.github.io`、`linkstartcc.cloud`、开发者联系邮箱 `linkstartcc@gmail.com`。
- 同意屏幕发布状态：已点发布，但被**品牌验证**卡住（见第 3 节待办）。

### Search Console 域名所有权

- 资源：`linkstartcc.cloud`（「网域」类型），**已验证**。
- 验证用 TXT 记录（在 Cloudflare DNS）：`google-site-verification=dNSfHT2As4SG-ALEUYqeED1DveYnXAruU2kNDiovpUc` —— **不要删**。

### Chrome Web Store

- 开发者账号已注册（已付 $5），项目已创建并拿到 Item ID（在商店后台）。
- 可见范围：计划/已选 **不公开 Unlisted**（只有拿到链接的人能装，搜索不到）。
- 商店隐私政策 URL 建议统一用 `https://gd.linkstartcc.cloud/privacy`。
- **有审核中的版本**（1.0.3）；本地仓库最新 1.0.4 是 bugfix、**尚未上传**。
- 已上传素材：截图 `store/screenshot-1280x800.png`（1280×800）、图标 `icons/icon128.png`。

---

## 3. 当前进度与待办（截至 2027-01-01 23:35）

### 已完成

- 扩展功能完整：登录、网络检测胶囊/离线页、主界面、覆盖确认、三步进度、结果/失败弹窗；`drive.file` 读写固定文件夹/文件；本地读写在后台标签页进行（`chrome.scripting`）。
- 修复：MV3 CSP 内联事件导致按钮无反应（全部改 `addEventListener`）。
- 修复：登录/打开弹窗时自动创建文件夹导致 Drive 出现同名重复文件夹 —— `getStatus()`/`fetchBackup()` 只查不建，只有 `uploadBackup()` 会 `ensureFolder()`；`findFolder()` 按 `createdTime` 升序取最早的一个。
- 隐私政策补强：Limited Use 承诺、不用于 AI NCII、保留期限等；`PRIVACY.md` / `PRIVACY.html` / `site/privacy.html` 三份保持同步（内容一致，分别用于仓库/商店托管/站点）。
- 上架资料：`STORE.md`（商店文案、权限理由中英、数据使用声明、上架步骤、OAuth 品牌验证进度）、`store/screenshot-1280x800.png` 截图、`site/` 站点页。
- 站点部署：`gd-sync-site` Worker + 自定义域 `gd.linkstartcc.cloud` 已生效；根域名原网站不受影响。
- Search Console 域名 `linkstartcc.cloud` 验证通过（2027-01-01 22:46 左右）。
- Google Auth Platform 品牌页已保存：首页/隐私政策/已授权网域已更新，已在验证中心看到「数据访问：无需验证」。
- 打包脚本 `tools/pack.mjs`（Node 零依赖）；`.gitignore` 已忽略 `.idea/`、`build/`、系统文件等。
- `STORE.md` 中已移除源站 IP（注意 git 历史里仍残留，见待办 8）。

### 待办（按顺序）

1. **等 24 小时后重新提交 OAuth 品牌验证**：域名所有权验证完成于 2027-01-01 22:46，**2027-01-02 22:46 之后**去 Google Cloud → Google Auth Platform → **品牌塑造** → 「查看问题 / 重新验证」。通过后 OAuth 应用为正式版：任何用户可授权、refresh token 不再 7 天过期。
   - 重提前先做待办 2（线上站点要跟最新文案一致）。
2. **重新部署最新 `site/` 到 Cloudflare Worker `gd-sync-site`**：此前部署后又改过 `site/privacy.html`（页脚邮箱、文件夹创建时机措辞）和 `site/screenshot.png`，线上还是旧版。Workers & Pages → gd-sync-site → 用最新 `site` 文件夹重新上传/部署。部署后 curl 确认 `https://gd.linkstartcc.cloud/privacy` 内容是最新。
3. **Chrome 商店**
   - 当前 1.0.3 在审核中。等结果；通过后可上传 **1.0.4**（bugfix）；如想立刻发修复版，看后台是否能取消当前审核再传。
   - 传 1.0.4 前：把 `manifest.json` 的 `client_id` 换回**商店版** `961015317618-ggc4u2ad4kndsjqcnp51meqeg4rpgu5n...`（工作区目前是本地调试 id，提交记录里已是商店版），再 `node tools\pack.mjs` → `build\GD-Sync-1.0.4.zip`。
   - 确认「隐私权规范」各字段（单一用途、各权限理由、host 理由、远程代码=否、数据声明）已保存；隐私政策 URL 改成 `https://gd.linkstartcc.cloud/privacy`；可见范围 Unlisted。
4. **清理 Drive 里的重复文件夹**：把空的 `GDSTUDIO_BackUp` 删掉，只留包含 `GDSTUDIO_BackUp.json` 的那个（若都空可全删，下次「同步到云端」会自动建唯一一个）。
5. **审核通过后**：把 `site/index.html` 里「在 Chrome 应用商店安装」按钮的 `href`（现在指向 `https://chromewebstore.google.com/` 占位）换成商店详情页链接 → 重新部署 `site/`。
6. **本地调试注意**：`manifest.json` 工作区版是本地 client_id（未提交），不要误提交/误打包；目录 `gd_sync` 不要改名（否则解压扩展 ID 变化 → `bad client id`）。
7. **可选**：`site/index.html` 与 `PRIVACY.html` 里若再改文字，记得同步 `site/privacy.html` 三处一致。
8. **可选**：源站 IP 仍存在于 git 历史（早期 commit，例如 `3f5e2c1`）。若很在意公开仓库暴露源站，需要 `git filter-repo` 改写历史并强制推送（会重写所有 hash）；或直接做源站防护（安全组只放 Cloudflare IP 段）。
9. **可选功能**：让手动建的 Drive 文件夹也能被认领 → 需引入 Google Picker 或换 `auth/drive` 全量 scope（受限/需验证，不推荐）；多台电脑都用商店版即可规避。

---

## 4. 目录结构与文件说明

```
gd_sync/
├── manifest.json            # MV3 清单（name GD Sync / version / 权限 / oauth2 client_id / host_permissions）
├── background.js            # service worker：Google 登录、Drive API 查找/创建/上传/下载
├── popup.html / popup.css / popup.js   # 弹窗 UI 与流程（含网络检测、localStorage 读写）
├── icons/                   # icon16/48/128.png
├── tools/pack.mjs           # 零依赖 Node 打包脚本 → build/GD-Sync-<version>.zip
├── site/                    # OAuth 品牌验证用站点（部署到 Cloudflare Worker）
│   ├── index.html           # 首页：GD Sync 名称、用途、截图、隐私链接、联系方式
│   ├── privacy.html         # 隐私政策（线上地址 /privacy）
│   └── screenshot.png       # 首页展示图（同 store 截图）
├── store/                   # 商店截图（1280×800 源 HTML + PNG）
├── PRIVACY.md / PRIVACY.html# 隐私政策（Markdown 版 / 独立 HTML 版）
├── README.md                # 使用说明、本地配置、打包步骤
├── STORE.md                 # 上架资料：商品文案、权限理由、数据声明、步骤、域名/OAuth 验证进度
└── HANDOFF.md               # 本文件：交接上下文、ID 对照、踩坑、待办
```

运行时文件只有 8 个：`manifest.json`、`background.js`、`popup.html`、`popup.css`、`popup.js`、`icons/icon16.png`、`icon48.png`、`icon128.png`。其余（文档、site、store、tools、build）不打包进扩展 zip。

---

## 5. 代码实现要点

### manifest.json（v1.0.4）

- `manifest_version: 3`，`name: "GD Sync"`，`action.default_popup: popup.html`，`background.service_worker: background.js`
- `permissions`: `identity`、`identity.email`、`storage`、`scripting`
- `host_permissions`: `https://music.gdstudio.org/*`、`https://www.googleapis.com/*`、`https://oauth2.googleapis.com/*`、`https://accounts.google.com/*`
- `oauth2`: `client_id`（见第 2 节两个值）、`scopes: ["https://www.googleapis.com/auth/drive.file"]`

### background.js（service worker）

- 登录：`chrome.identity.getAuthToken({interactive})`；`removeCachedToken` / `revokeToken`（退出登录时撤销）。
- `driveFetch(path, options, retried)`：自动带 `Authorization: Bearer`，**20 秒 AbortController 超时**；401 时清缓存重试一次；错误统一抛 `NOT_SIGNED_IN` / `NET_UNREACHABLE` / `NET_TIMEOUT` / `DRIVE_<code>`。
- `findFolder()`：`files.list?q=name='GDSTUDIO_BackUp' and mimeType='application/vnd.google-apps.folder' and trashed=false&orderBy=createdTime`，取第一条（多个同名时用最早创建的）。**不创建**。
- `createFolder()` / `ensureFolder()`：仅 `uploadBackup()` 调用 `ensureFolder()`。
- `findBackupFile(folderId)`：按 name + parent 查 `GDSTUDIO_BackUp.json`（`fields=id,name,size,modifiedTime`）。
- `uploadBackup(content)`：`ensureFolder` → 已有则 `PATCH /upload/drive/v3/files/{id}?uploadType=multipart`，没有则 `POST` 带 `parents:[folderId]`；multipart/related 两个 part（metadata + JSON 内容）。
- `fetchBackup()`：`findFolder`（没有直接 `NO_BACKUP_FILE`）→ `findBackupFile` → `GET files/{id}?alt=media` 返回 `{content, file}`。
- `getStatus()`：**只查不建**，返回 `{signedIn, folder: {id,name}|null, folderCreated:false, file: file|null}`；网络类错误抛 `NET_UNREACHABLE`。
- 消息协议（popup ↔ background）：`{type:'status' | 'login' | 'logout' | 'syncUp', content? : string | 'fetchBackup'}` → 响应 `{ok:true, data}` 或 `{ok:false, error}`。

### popup.js

- 状态：`state = { signedIn, folder, file, lastSync, busy, pendingDir, failedAuth }`；`send()` 用 `chrome.runtime.sendMessage` 封装 Promise。
- 视图（`.view`）：`view-checking`（检测中）→ `view-offline`（网络不可用，无登录入口，`#offlineRetryBtn`）或 `view-provision`（准备云端同步：按 status 的 folder/file 情况 3 步动画）→ `view-login`（登录按钮 `#loginBtn` + 错误框 `#loginError`）/ `view-main`（账号、文件夹、备份文件、两个同步按钮、上次同步）。弹层：`ov-confirm`（覆盖确认）、`ov-progress`（三步进度 + spinner）、`ov-result`（成功/失败）。
- 顶栏右侧状态胶囊 `#netbar`：`setNetBar('checking'|'ok'|'fail')`，内含 `#netRetryBtn` 手动重测；不轮询。
- 网络检测：`detectNetwork()` 并行 `fetch` 两个地址（4 秒超时、`cache:no-store, credentials:omit`）：
  - `https://www.googleapis.com/drive/v3/about?fields=user`
  - `https://accounts.google.com/.well-known/openid-configuration`
  两者都 resolve 即通（status 401 也算通，只要 fetch 成功）。
- `init()`：先显示 checking → `detectNetwork()`；不通 → `view-offline`（`setOfflineHosts` 分别显示两个域名的可访问/无法访问）；通则 `setNetBar('ok')` → `withTimeout(send({type:'status'}), 25000)` → 已登录 `enterMainFromStatus`，否则 `view-login`。
- `handleLogin()`：`send({type:'login'})`；若报 `gesture` 相关错误则在 popup 内直接 `chrome.identity.getAuthToken({interactive:true})` 兜底再取 status。失败：`showLoginError(e)` 在按钮下方红框显示完整报错 + `chrome.runtime.id`，`console.warn('[GD Sync] 登录失败:', msg)`（用 warn 避免扩展页「错误」徽标）。
- 本地数据读写（`chrome.scripting.executeScript`，在 music.gdstudio.org 标签页内执行函数）：
  - `readLocalSnapshot()`：找已有标签页（`tabs.query({url:'https://music.gdstudio.org/*'})`），没有就**后台新开**一个（inactive）读完关掉；读所有 `gdmusic_` 前缀键 → `{k:v}`。
  - `writeLocalSnapshot(payload)`：没有标签页就**后台新开**（不要 `active:true`，否则弹窗被抢焦点关闭导致流程中断）；删除旧 `gdmusic_*` 后写入；随后 `chrome.tabs.reload(tabId)` + 等 700ms。
- `validateBackup(content)`：必须能 JSON.parse 成普通对象、非空、每个 key 以 `gdmusic_` 开头且值均为 string，否则 `BAD_BACKUP`。
- `askSync(dir)` → 覆盖确认文案 → `runSync(dir)`：
  - up：step1 读本地 → step2 `send({type:'syncUp', content})` → step3 `send({type:'status'})` 核对 file/folder（`state.folder`、`state.file` 更新）→ `finishSync`。
  - down：step1 `send({type:'fetchBackup'})` + 校验 → step2 写本地 → step3 reload → `finishSync`。
- `friendly(e)` 错误码转中文（NOT_SIGNED_IN、NO_BACKUP_FILE、NO_LOCAL_DATA、BAD_BACKUP、NET_*、DRIVE_403/404、TAB_TIMEOUT 等）；`isNetworkError` 正则判断网络类。
- `lastSync` 存 `chrome.storage.local`（`{dir:'up'|'down', time:'YYYY-MM-DD HH:mm'}`）。
- **所有事件绑定集中在 `bindEvents()`**（脚本末尾），结果弹窗里动态按钮（`resultDoneBtn`/`resultCancelBtn`/`resultRetryBtn`）生成后再 `addEventListener`。

### popup.html / popup.css

- 视觉：无系统字体依赖，圆角卡片、蓝色主色 `#2563eb`、成功绿 `#16a34a`、危险红 `#dc2626`；弹窗宽 380px。
- 等宽字体用于 `GDSTUDIO_BackUp`、`GDSTUDIO_BackUp.json` 等文件名。
- 若新增按钮：给 `id`，在 `bindEvents()` 里绑定（看注意事项 7.1）。

### 站点 site/

- `index.html`：首页 — 顶栏 GD Sync、Hero（非官方标、安装按钮 `href=https://chromewebstore.google.com/` 是占位待换）、三张界面截图、用途说明、三列卖点、数据使用承诺（Limited Use / AI NCII）、联系方式 `linkstartcc@gmail.com`。
- `privacy.html`：隐私政策（与 `PRIVACY.html` 相同内容 + 顶部「← 返回首页」链接；由 `PRIVACY.html` 复制微调而来，**改一处要同步**）。
- 线上 `https://gd.linkstartcc.cloud/privacy.html` 会 307 到 `/privacy`（Cloudflare Workers 静态资源默认为 `.html` 做 clean URL 跳转）。

### tools/pack.mjs

- 零依赖（Node ≥ 16；内置 `zlib.deflateRawSync` + 自己实现 ZIP 本地头/中央目录/CRC32/DOS 时间）。
- 读取 `manifest.json` 的 `version`，生成 `build/GD-Sync-<version>.zip`；只打 `INCLUDE` 里的 8 个文件；打印 zip 内清单与 zip 内 manifest 的 name/version/client_id。用法：`cd D:\CodeProject\WebStorm\gd_sync && node tools\pack.mjs`。
- 发新版前先把 `manifest.json` 的 `"version"` 改大（商店要求新版本号 > 已上传版本）。

---

## 6. 本地开发 / 调试 / 发布操作

### 本地加载（解压扩展）

1. `chrome://extensions` → 开发者模式 → 加载已解压的扩展程序 → 选 `D:\CodeProject\WebStorm\gd_sync`。
2. 卡片上的扩展 ID 应为 `jhfodfoheagplkigmoobndlfoonbbpho`（**如果改目录名/换路径这个 ID 会变**，对应地要新建 Chrome 扩展程序类型的 OAuth 客户端并把新 client_id 填进本地 manifest，或把目录改回原名）。
3. 本地调试用工作区 `manifest.json` 里的本地 client_id（`961015317618-lfa5kf...`）；**提交/打包商店版前必须换成商店版 `961015317618-ggc4u2ad4kndsjqcnp51meqeg4rpgu5n...`**（`git checkout -- manifest.json` 可还原为提交里的商店版）。
4. 改代码后在 `chrome://extensions` 点刷新；排错看：扩展卡片「Service Worker / 检查视图」控制台（background 报错）、弹窗右键「检查」（popup 控制台）。`chrome://extensions` 的「错误」按钮会累积历史错误，可「全部清除」。

### 本地测试前置

- Chrome 需能访问 Google（代理/VPN）。网络不通时弹窗会显示顶栏红色「无法连接 Google」+ 离线页。错误码 `-118` = ERR_CONNECTION_TIMED_OUT（网络问题，不是代码）。
- 测试账号 `linkstartcc@gmail.com` 在 Google Cloud 项目 `linkstart` 下；若 OAuth 同意屏幕还在测试状态，测试者 Gmail 必须在「测试用户」名单里（最多 100），且 refresh token 约 7 天过期；品牌验证通过后为正式版。
- 本机测试时 `music.gdstudio.org` 最好已登录/有数据；扩展会在没有该站点标签页时后台新开一个来读写 localStorage。

### 打包（发商店）

```bash
cd D:\CodeProject\WebStorm\gd_sync
# 1. 确认 manifest.json：version 已改大、client_id 已换成商店版（提交里的版本即是）
node tools\pack.mjs
# → build\GD-Sync-<version>.zip（8 个文件）
```

手动压缩：选中 `manifest.json`、`background.js`、`popup.html`、`popup.css`、`popup.js`、`icons` → 右键压缩；**zip 根目录必须直接是 `manifest.json`**，不要带 `.git`/`.idea`/`build`/`store`/`site`/`tools`/`README.md`/`STORE.md`/`PRIVACY.*`。

### 重新生成商店截图（1280×800）

```bash
"/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --disable-gpu --hide-scrollbars \
  --force-device-scale-factor=1 --window-size=1280,800 \
  --user-data-dir="C:/Users/elric/AppData/Local/Temp/gd_sync_shot_profile" \
  --screenshot="D:/CodeProject/WebStorm/gd_sync/store/screenshot-1280x800.png" \
  "file:///D:/CodeProject/WebStorm/gd_sync/store/screenshot-1280x800.html"
cp store/screenshot-1280x800.png site/screenshot.png
```

（截图内容在 `store/screenshot-1280x800.html`，改完 HTML 重跑即可。）

### 更新线上站点

Cloudflare 控制台（账号 `linkstartcc@gmail.com`，Default account）→ Workers & Pages → `gd-sync-site` → 用最新 `site` 文件夹重新上传部署（New deployment / 上传文件夹）。自定义域 `gd.linkstartcc.cloud` 会继续生效；部署后验证：
- `https://gd.linkstartcc.cloud/`
- `https://gd.linkstartcc.cloud/privacy`

### git

- 仓库：`https://github.com/linkstartcc/gd_sync.git`，分支 `main`，对象格式 **SHA-256**（GitHub 上此仓库也是 sha256，别用 sha1 仓库推它）。
- `.gitignore`：`.idea/`、`*.iml`、`.DS_Store`、`Thumbs.db`、`build/`。
- 提交里 `manifest.json` 是商店版 client_id；工作区当前是本地调试 client_id（未提交，属于本地测试需要）。
- 用户习惯：本地提交由自己掌握，不随意自动 push；提交信息用中文 Conventional 风格（`feat:`/`fix:`/`chore:`/`docs:`）。

---

## 7. 踩坑记录（务必先读，避免重复踩）

1. **MV3 扩展页 CSP 禁止内联事件**：`popup.html` 里写 `onclick="..."` 会报 `Executing inline event handler violates the following Content Security Policy directive 'script-src 'self''`，点了没反应（在普通浏览器预览里却正常）。解决：全部改 `id` + `addEventListener`；动态生成的按钮也生成后绑定。
2. **Chrome 扩展 OAuth client_id 必须与扩展 ID 绑定**：
   - OAuth 客户端类型必须是「Chrome 扩展程序」，「项目 ID / 扩展程序 ID」填扩展 ID，否则报 `bad client id: ...`（`OAuth2 request failed: Service responded with error: 'bad client id: ...'`）。
   - **解压扩展的 ID 由绝对路径哈希算出**，目录改名/移动（例如 `gd_linkstart` → `gd_sync`）ID 就变（`ckja...` → `jhfod...`），旧 client 立刻 `bad client id`。商店版 ID 来自上传包公钥，与路径无关；两者必须是**两个不同的 OAuth 客户端**。
   - 想和多台电脑共用解压版：在 manifest 加 `"key"`（公钥 base64）固定 ID；但商店包不要塞自己生成的 key。
   - `Connection failed (-118)` = 网络连不上 Google（代理问题），与 client_id 无关；可用 `chrome.identity.getAuthToken({interactive:true}, t => console.log(t, chrome.runtime.lastError))` 验证。
3. **`drive.file` 权限范围的可见性**：应用只能看到**本 OAuth 客户端创建/经用户授权**的文件。你在 Drive 网页手动建的 `GDSTUDIO_BackUp` 对扩展不可见（会被再建一个同名）；不同 OAuth 客户端（本地调试 vs 商店版）也各自只认自己创建的。这不是 bug、不能靠改代码绕过（除非换 `auth/drive` 全量范围或接 Picker，需额外验证，不推荐）。
   - 历史 bug（已修，v1.0.4）：`getStatus()` 原来会 `ensureFolder()`，导致一登录就创建空文件夹/重复文件夹。现在 `getStatus`/`fetchBackup` 只查不建，只有 `uploadBackup` 会 `ensureFolder`；`findFolder` 按 `createdTime` 升序取最早。
   - 用户约定：**不要手动建 `GDSTUDIO_BackUp`**；让扩展点一次「同步到云端」创建唯一文件夹；多台电脑都用商店版（同一个 client）。
4. **网络检测**：popup 打开时测一次（`www.googleapis.com/drive/v3/about?fields=user` + `accounts.google.com/.well-known/openid-configuration`，各 4 秒超时）；不做定时轮询；手动点顶栏胶囊刷新按钮或离线页「重新检测」；`accounts.google.com` 已加入 `host_permissions`（弹窗页 fetch 跨域需要）。后台 `driveFetch` 超时 20 秒。
5. **弹窗生命周期**：下载/上传时若没有 `music.gdstudio.org` 标签页，必须用 `chrome.tabs.create({active:false})` 后台开标签页，**不能用 active:true**（会抢焦点关闭弹窗，异步流程中断）。写 localStorage 后 `chrome.tabs.reload` + 等 700ms 再算完成。
6. **登录流程**：`chrome.identity.getAuthToken` 在 service worker 里调用（消息 `login`）；若某些 Chrome 版本报 user gesture 相关错误，popup 里用 `chrome.identity.getAuthToken({interactive:true})` 兜底。登录失败只用 `console.warn`，不要在 UI 外抛未处理错误（扩展页「错误」的红色徽标会累积历史记录，可「全部清除」）。
7. **Chrome Web Store 上架**：
   - 首次上传 zip（根目录直接 `manifest.json`）→ 拿 **Item ID**（= 商店版扩展 ID）→ 用它建 OAuth 客户端 → 更新 `manifest.json` 的 `client_id` → 重新上传，**新版本号必须大于已上传版本**（1.0.3 → 1.0.4）。
   - 「隐私权规范」必填：单一用途说明、每个 permission 的理由（identity / identity.email / storage / scripting）、host permissions 理由、远程代码=否、数据使用声明勾选、隐私政策 URL。缺任何一项点发布会报“必须提供…理由”。
   - 可见范围：Public / Unlisted（链接可装、搜不到）/ Private（Trusted testers 名单）；**任何可见性都要先过审核**，没有免审灰度；后续每个新版本也要再审。
   - **OAuth 品牌验证 ≠ Chrome 商店审核**，两套独立流程。
8. **Google OAuth 品牌验证**：
   - 首页/隐私政策必须挂在**你自己在 Search Console 验证过的域名**下（`github.com` / `github.io` 不被接受）；域名验证后要**等约 24 小时**再重提。
   - 首页要求：公网、免登录可看、显示应用名 `GD Sync`（须与 OAuth 应用名一致）、说明用途、有隐私政策链接与案例邮箱。
   - 隐私政策要足够充分：具体数据范围、用途、不出售/不广告/不用于 AI 训练/**不用于 AI NCII**、Limited Use 承诺、保留与删除、联系方式。
   - 域名验证走 Search Console「网域」资源 + DNS TXT（Cloudflare Domain Connect 授权可自动写入，或手填 TXT）。
   - Google Cloud 控制台「品牌塑造」是 Angular 自定义组件：改完字段后**必须点「保存」并刷新页面确认真的保存了**（填错容易把值填到别的输入框，如「应用服务条款链接」）。
9. **域名/DNS/Cloudflare**：
   - 域名在腾讯云购买，NS 改为 Cloudflare（`daphne.ns.cloudflare.com` / `toby.ns.cloudflare.com`）需要等 DNS 缓存过期（可长达 24～48h，本地可用 `nslookup -type=NS linkstartcc.cloud 223.5.5.5` 确认）。NS 切换后**所有解析记录都在 Cloudflare DNS 管**，腾讯云的 DNSPod 不再生效；腾讯云页面「自定义 DNS Host」≠ 改 NS。
   - 根域名 `linkstartcc.cloud` 上另有网站在跑：**不要给根域名绑 Worker、不要动根域名 A 记录**；Worker 自定义域用子域名 `gd.linkstartcc.cloud`。Cloudflare 接管 DNS 后原站照常（若原站 SSL 报错调 SSL/TLS 模式）。
   - Workers 静态资源默认把 `/privacy.html` 307 到 `/privacy`；OAuth 表单里直接填 `/privacy` 避免跳转。
10. **GitHub 推送 hash 算法报错**：`fatal: the receiving end does not support this repository's hash algorithm` = 本地与远程仓库对象格式（sha1/sha256）不一致。本项目 GitHub 仓库是 **sha256**，本地必须也是 sha256（由 sha1 转 sha256 可用 `git fast-export --all | git fast-import` 到新 `git init --object-format=sha256` 仓库）。
11. **文档同步**：改隐私政策要同时改 `PRIVACY.md`、`PRIVACY.html`、`site/privacy.html` 三份；改站点要重新部署 Cloudflare Worker 才生效；改 `store/screenshot-1280x800.html` 要重渲染 PNG 并更新 `site/screenshot.png`。

---

## 8. 测试清单（发版前 / 换电脑验证）

本地（解压版，proxy 开启）：
- [ ] 打开弹窗：顶栏胶囊“检测中…”→“网络正常”，进准备页→登录页/主界面（按登录态）
- [ ] 断网/关代理打开：胶囊红“无法连接 Google”，离线页两条域名不可访问，无登录按钮；恢复后点“重新检测”→ 通
- [ ] 登录：Google 授权窗 → 主界面显示账号邮箱与「已连接 Google 云端硬盘」
- [ ] 首次（Drive 无文件夹）：主界面提示“云端还没有文件夹…”，不出现任何新文件夹；点「同步到云端」→ 生成唯一 `GDSTUDIO_BackUp` + `GDSTUDIO_BackUp.json`
- [ ] 登录/重开弹窗不会新建文件夹；Drive 已有一个文件夹时，再点同步不新增
- [ ] 同步到云端：确认弹窗（不保留旧版本提示）→ 三步进度 → “已同步到云端”，主界面显示云端更新时间/大小/已备份
- [ ] 同步到本地：确认弹窗 → 三步 → 自动刷新音乐台页面，收藏/历史/歌单数据恢复；多台（同 client）验证互通
- [ ] 失败态：关代理点同步 → 失败弹窗中文原因 + 重试
- [ ] `chrome://extensions` 无新增错误记录

商店版（审核通过后）：
- [ ] Unlisted 链接可安装、可登录（商店 client_id 生效）、两向同步正常、自动更新后仍正常

---

## 9. 联系 / 账号速查

- Google 账号：`linkstartcc@gmail.com`（Google Cloud 项目 `linkstart`，编号 `961015317618`；Search Console、Google Auth Platform 同账号）
- GitHub：`linkstartcc`（仓库 https://github.com/linkstartcc/gd_sync ）
- 域名：`linkstartcc.cloud`（腾讯云注册，Cloudflare DNS/Worker；根域名另有网站在跑）
- Cloudflare：Default account（账号 `linkstartcc@gmail.com`），Worker `gd-sync-site`
- Chrome Web Store 开发者账号：同上 Gmail（已付 $5）
- 隐私政策联系邮箱：`linkstartcc@gmail.com`
- 敏感信息约定：**不要把源站 IP 写回文档**（本文件与 `STORE.md` 已移除；`site/` 也不要写）；`client_id` 属公开标识可保留；不要把任何 secret/token 写进仓库。
