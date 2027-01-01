# GD Sync · Chrome 扩展（非官方 GD 音乐台同步工具）

把 `music.gdstudio.org` 保存在浏览器 `localStorage` 里、以 `gdmusic_` 开头的全部数据（收藏、播放列表、历史、歌单等）备份到 Google Drive 的固定文件夹 `GDSTUDIO_BackUp` 下的固定文件 `GDSTUDIO_BackUp.json`，并在任意电脑上整份覆盖恢复。

站点（OAuth 品牌验证用）：首页 https://gd.linkstartcc.cloud/ ，隐私政策 https://gd.linkstartcc.cloud/privacy （`/privacy.html` 会 307 跳到 `/privacy`，填链接用 `/privacy`）。

> 接手开发 / 换 AI 继续做：先看 **[HANDOFF.md](HANDOFF.md)**（项目现状、各扩展 ID 与 OAuth client_id 对照、踩坑、待办）。

---

## 一、一次性配置（约 5 分钟）

### 1. 加载扩展，拿到扩展 ID

1. Chrome 地址栏打开 `chrome://extensions`
2. 打开右上角「开发者模式」
3. 点「加载已解压的扩展程序」，选择项目根目录 `D:/CodeProject/WebStorm/gd_sync`（本目录）
4. 加载后卡片上会显示 **ID**（一串小写字母），复制下来
   - 此时扩展已经装上，但还没配 Google 授权，点开会提示未配置/授权失败，属于正常
   - **以后不要把扩展目录搬走或改名**，否则 ID 会变，需要重新配 OAuth 客户端

### 2. 在 Google Cloud 建项目并启用 Drive API

1. 打开 https://console.cloud.google.com ，用你的 Google 账号登录
2. 顶部「选择项目 → 新建项目」，名字随便（如 `gd-sync`），创建后切换到该项目
3. 左侧「API 和服务 → 库」，搜索 **Google Drive API**，点进去点「启用」

### 3. 配置 OAuth 同意屏幕

1. 左侧「API 和服务 → OAuth 同意屏幕」
2. 用户类型选 **外部（External）**，点「创建」
3. 应用名称填 `GD Sync`，用户支持邮箱、开发者联系邮箱都填自己的 Gmail，保存并继续
4. 「范围」这一步不用添加，直接保存并继续
5. 「测试用户」这一步点「添加用户」，填你自己的 Gmail，保存
6. （可选但推荐）创建完成后回到 OAuth 同意屏幕页，把「发布状态」改成 **正式版 / In production**：
   - 不发布的话，测试状态下 refresh token 约 **7 天** 就会过期，过期后重新点一次登录即可
   - 发布后令牌长期有效；未验证应用授权时会出现「Google 尚未验证此应用」，点「高级 → 继续前往 GD Sync（不安全）」即可，个人自用无影响

### 4. 创建 OAuth 客户端 ID

1. 左侧「API 和服务 → 凭据 → 创建凭据 → OAuth 客户端 ID」
2. 应用类型选 **Chrome 扩展程序**
3. 「项目 ID / 扩展程序 ID」填第 1 步记下的**扩展 ID**
4. 创建后复制生成的 **客户端 ID**（形如 `1234567890-xxxxxxxx.apps.googleusercontent.com`）

### 5. 把客户端 ID 填进扩展

1. 用编辑器打开项目根目录的 `manifest.json`
2. `manifest.json` 里的 `oauth2.client_id` 填第 4 步的客户端 ID（当前仓库里已填好商店版 client_id；若看到占位符 `YOUR_CLIENT_ID...` 才需要替换）
3. 回到 `chrome://extensions`，在扩展卡片上点「重新加载」图标

---

## 二、日常使用

0. 点开扩展会先检测能否访问 Google（`www.googleapis.com` + `accounts.google.com`，4 秒超时）：通则显示登录页；不通则显示离线说明页（不出现登录按钮），可点顶栏右侧状态胶囊里的刷新图标或页面上的「重新检测」重试
1. 点 Chrome 工具栏的扩展图标 → 点「使用 Google 账号登录」→ 在 Google 窗口里允许授权
2. 自动进入主界面：
   - 打开弹窗/登录时**只查找不创建**：查找 Drive 里的 `GDSTUDIO_BackUp` 文件夹与其中的 `GDSTUDIO_BackUp.json`，没有就显示"还没有"（此时「同步到本地」禁用）
   - 文件夹和备份文件**只在你点击「同步到云端」时按需创建**（不存在才建），避免一登录就产生空文件夹/同名重复文件夹
   - 注意：`drive.file` 权限范围下扩展只能看到**它自己这个 OAuth 客户端创建**的文件/文件夹；你在 Drive 网页手动建的 `GDSTUDIO_BackUp` 它看不到，也不会去用
3. **同步到云端**：读取 `music.gdstudio.org` 的本地数据 → 覆盖上传为 `GDSTUDIO_BackUp.json`
   - 本机没有打开音乐台页面也没关系，扩展会在后台临时开一个标签页读取后关掉
4. **同步到本地**：下载 `GDSTUDIO_BackUp.json` → 覆盖写入本机 `music.gdstudio.org` 的本地数据 → 自动刷新音乐台页面
   - 没有打开音乐台页面时会自动打开一个并刷新
5. 两个按钮都会先弹覆盖确认；整份覆盖，不保留旧版本/历史版本
6. 文件夹里的其他文件不会被读取、修改或删除；只认 `GDSTUDIO_BackUp.json` 这一个文件名

---

## 三、打包（上传到 Chrome 应用商店用）

打包只包含扩展运行必需的 8 个文件：`manifest.json`、`background.js`、`popup.html`、`popup.css`、`popup.js`、`icons/icon16.png`、`icons/icon48.png`、`icons/icon128.png`。`README.md`、`STORE.md`、`PRIVACY.*`、`store/`、`build/`、`tools/`、`.idea/`、`.git/` 都不打进包里。

### 方式一：Node 脚本（推荐，零依赖，Node ≥ 16）

在项目根目录执行：

```bash
cd D:/CodeProject/WebStorm/gd_sync
node tools\pack.mjs
```

- 脚本会自动读取 `manifest.json` 里的 `version`，生成 `build\GD-Sync-<version>.zip`（例如当前 `build\GD-Sync-1.0.3.zip`）
- 终端会打印 zip 内容，以及 zip 内 `manifest.json` 的 `name`、`version`、`client_id`，方便上传前核对
- 只使用 Node 内置模块（`zlib.deflateRawSync` + 自行实现 ZIP 结构与 CRC32），不需要 `npm install`
- **发新版前先把 `manifest.json` 的 `"version"` 改大**（当前是 `1.0.3`，下次改 `1.0.4`）再执行；Chrome 应用商店要求新上传的版本号必须大于上一次上传的版本

### 方式二：手动压缩

选中 `manifest.json`、`background.js`、`popup.html`、`popup.css`、`popup.js` 和 `icons` 文件夹 → 右键「发送到 → 压缩(zipped)文件夹」。注意：

- **zip 根目录必须直接是 `manifest.json`**，不能多套一层 `gd_sync` 文件夹
- 不要把 `.git`、`.idea`、`build`、`store`、`site`、`tools`、`README.md`、`STORE.md`、`PRIVACY.*` 打进去
- 文件名建议同样用 `GD-Sync-<version>.zip` 放到 `build\` 下，方便区分版本

打包完成后的商店上传流程见 `STORE.md` 第三节。

---

## 四、实现说明

| 文件 | 作用 |
|---|---|
| `manifest.json` | MV3 清单：权限（identity / identity.email / storage / scripting）、host 权限、OAuth client_id 与 scope |
| `background.js` | service worker：Google 登录、Drive 文件夹查找/自动创建、`GDSTUDIO_BackUp.json` 查找/上传/下载 |
| `popup.html` + `popup.css` + `popup.js` | 弹窗界面与流程；通过 `chrome.scripting` 读写 `music.gdstudio.org` 的 `localStorage` |
| `icons/` | 16 / 48 / 128 图标 |
| `tools/pack.mjs` | 零依赖 Node 打包脚本：生成可上传商店的 zip |
| `STORE.md` / `PRIVACY.md` / `PRIVACY.html` / `store/` / `site/` | 上架资料：商店文案与权限说明、隐私政策、商店截图、OAuth 品牌验证用站点页面（`site/index.html`、`site/privacy.html`） |
| `HANDOFF.md` | 开发交接文档：现状进度、ID 对照、代码要点、踩坑、测试清单、待办 |

- **备份内容**：只抓 `localStorage` 中以 `gdmusic_` 开头的键，值为原始字符串，冻结成一个 JSON 对象（如 `{"gdmusic_fav": "[...]", ...}`）。
- **恢复逻辑**：先删除本机所有 `gdmusic_` 开头的键，再写入备份里的键值对——保证整份覆盖、不残留旧键。
- **scope**：默认 `https://www.googleapis.com/auth/drive.file`（只允许访问本扩展创建的文件），Google 推荐、无需应用验证；跨电脑同步和自动创建文件夹都能正常工作。
  - 限制：如果你在 Drive 网页里**手动**新建 `GDSTUDIO_BackUp` 文件夹，扩展看不到它（但扩展自己建的会一直认）。
  - 想让它能认手动建的文件夹：把 `manifest.json` 里 `oauth2.scopes` 改为 `["https://www.googleapis.com/auth/drive"]`，然后在扩展里退出登录再重新授权。该范围较宽，测试模式下同样 7 天过期。
- **网络检测**：顶栏右侧常驻状态胶囊显示 检测中 / 网络正常 / 无法连接 Google；检测在弹窗打开时执行一次，不做轮询，需要时手动点刷新图标重新检测；网络不通时只显示离线页。
- **出错时**：弹窗会给出中文原因并可重试；登录失效会引导重新登录。

---

## 五、常见问题

- **点登录报 `bad client id` / `invalid_client`**：manifest 里的 client_id 没换，或 OAuth 客户端类型不是「Chrome 扩展程序」，或填的扩展 ID 和当前加载的不一致。
- **授权后立刻报 403 / 找不到文件夹**：确认 Google Drive API 已启用、OAuth 同意屏幕里已把自己的 Gmail 加为测试用户。
- **测试模式隔一周要重新登录**：按上面第 3 步把发布状态改成「正式版」。
- **提示没有读取到本地音乐数据**：先手动确认 `https://music.gdstudio.org` 能正常打开、页面里有你的收藏数据。
- **同步到本地没反应/被拒**：确认 `music.gdstudio.org` 是正常加载完的，弹出过“已刷新”提示仍无效可以重新点一次。
