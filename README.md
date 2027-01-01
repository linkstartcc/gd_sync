# GD sync · Chrome 扩展（非官方 GD 音乐台同步工具）

把 `music.gdstudio.org` 保存在浏览器 `localStorage` 里、以 `gdmusic_` 开头的全部数据（收藏、播放列表、历史、歌单等）备份到 Google Drive 的固定文件夹 `GDSTUDIO_BackUp` 下的固定文件 `GDSTUDIO_BackUp.json`，并在任意电脑上整份覆盖恢复。

---

## 一、一次性配置（约 5 分钟）

### 1. 加载扩展，拿到扩展 ID

1. Chrome 地址栏打开 `chrome://extensions`
2. 打开右上角「开发者模式」
3. 点「加载已解压的扩展程序」，选择本目录 `D:/CodeProject/WebStorm/gd_linkstart`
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
3. 应用名称填 `GD 音乐台同步`，用户支持邮箱、开发者联系邮箱都填自己的 Gmail，保存并继续
4. 「范围」这一步不用添加，直接保存并继续
5. 「测试用户」这一步点「添加用户」，填你自己的 Gmail，保存
6. （可选但推荐）创建完成后回到 OAuth 同意屏幕页，把「发布状态」改成 **正式版 / In production**：
   - 不发布的话，测试状态下 refresh token 约 **7 天** 就会过期，过期后重新点一次登录即可
   - 发布后令牌长期有效；未验证应用授权时会出现「Google 尚未验证此应用」，点「高级 → 继续前往 GD 音乐台同步（不安全）」即可，个人自用无影响

### 4. 创建 OAuth 客户端 ID

1. 左侧「API 和服务 → 凭据 → 创建凭据 → OAuth 客户端 ID」
2. 应用类型选 **Chrome 扩展程序**
3. 「项目 ID / 扩展程序 ID」填第 1 步记下的**扩展 ID**
4. 创建后复制生成的 **客户端 ID**（形如 `1234567890-xxxxxxxx.apps.googleusercontent.com`）

### 5. 把客户端 ID 填进扩展

1. 用编辑器打开项目根目录的 `manifest.json`
2. 把 `"client_id": "YOUR_CLIENT_ID.apps.googleusercontent.com"` 里的占位符换成第 4 步的客户端 ID（保留引号）
3. 回到 `chrome://extensions`，在扩展卡片上点「重新加载」图标

---

## 二、日常使用

0. 点开扩展会先检测能否访问 Google（`www.googleapis.com` + `accounts.google.com`，4 秒超时）：通则显示登录页；不通则显示离线说明页（不出现登录按钮），可点顶栏右侧状态胶囊里的刷新图标或页面上的「重新检测」重试
1. 点 Chrome 工具栏的扩展图标 → 点「使用 Google 账号登录」→ 在 Google 窗口里允许授权
2. 自动进入主界面：
   - 自动查找 Drive 里的 `GDSTUDIO_BackUp` 文件夹，**没有就自动创建**
   - 自动查找文件夹里的 `GDSTUDIO_BackUp.json`，**没有就显示"还没有"**（此时「同步到本地」禁用，只能先上传）
3. **同步到云端**：读取 `music.gdstudio.org` 的本地数据 → 覆盖上传为 `GDSTUDIO_BackUp.json`
   - 本机没有打开音乐台页面也没关系，扩展会在后台临时开一个标签页读取后关掉
4. **同步到本地**：下载 `GDSTUDIO_BackUp.json` → 覆盖写入本机 `music.gdstudio.org` 的本地数据 → 自动刷新音乐台页面
   - 没有打开音乐台页面时会自动打开一个并刷新
5. 两个按钮都会先弹覆盖确认；整份覆盖，不保留旧版本/历史版本
6. 文件夹里的其他文件不会被读取、修改或删除；只认 `GDSTUDIO_BackUp.json` 这一个文件名

---

## 三、实现说明

| 文件 | 作用 |
|---|---|
| `manifest.json` | MV3 清单：权限（identity / identity.email / storage / scripting / tabs）、OAuth client_id 与 scope |
| `background.js` | service worker：Google 登录、Drive 文件夹查找/自动创建、`GDSTUDIO_BackUp.json` 查找/上传/下载 |
| `popup.html` + `popup.css` + `popup.js` | 弹窗界面与流程；通过 `chrome.scripting` 读写 `music.gdstudio.org` 的 `localStorage` |
| `icons/` | 16 / 48 / 128 图标 |

- **备份内容**：只抓 `localStorage` 中以 `gdmusic_` 开头的键，值为原始字符串，冻结成一个 JSON 对象（如 `{"gdmusic_fav": "[...]", ...}`）。
- **恢复逻辑**：先删除本机所有 `gdmusic_` 开头的键，再写入备份里的键值对——保证整份覆盖、不残留旧键。
- **scope**：默认 `https://www.googleapis.com/auth/drive.file`（只允许访问本扩展创建的文件），Google 推荐、无需应用验证；跨电脑同步和自动创建文件夹都能正常工作。
  - 限制：如果你在 Drive 网页里**手动**新建 `GDSTUDIO_BackUp` 文件夹，扩展看不到它（但扩展自己建的会一直认）。
  - 想让它能认手动建的文件夹：把 `manifest.json` 里 `oauth2.scopes` 改为 `["https://www.googleapis.com/auth/drive"]`，然后在扩展里退出登录再重新授权。该范围较宽，测试模式下同样 7 天过期。
- **网络检测**：顶栏右侧常驻状态胶囊显示 检测中 / 网络正常 / 无法连接 Google；检测在弹窗打开时执行一次，不做轮询，需要时手动点刷新图标重新检测；网络不通时只显示离线页。
- **出错时**：弹窗会给出中文原因并可重试；登录失效会引导重新登录。

---

## 四、常见问题

- **点登录报 `bad client id` / `invalid_client`**：manifest 里的 client_id 没换，或 OAuth 客户端类型不是「Chrome 扩展程序」，或填的扩展 ID 和当前加载的不一致。
- **授权后立刻报 403 / 找不到文件夹**：确认 Google Drive API 已启用、OAuth 同意屏幕里已把自己的 Gmail 加为测试用户。
- **测试模式隔一周要重新登录**：按上面第 3 步把发布状态改成「正式版」。
- **提示没有读取到本地音乐数据**：先手动确认 `https://music.gdstudio.org` 能正常打开、页面里有你的收藏数据。
- **同步到本地没反应/被拒**：确认 `music.gdstudio.org` 是正常加载完的，弹出过“已刷新”提示仍无效可以重新点一次。
