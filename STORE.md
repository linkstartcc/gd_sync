# GD Sync · Chrome Web Store 上架资料包

本文件是提交 Chrome 应用商店时可直接复制粘贴的文案与检查清单，不随扩展打包，仅供上架使用。

---

## 一、商店基本信息

- **扩展名称**：`GD Sync`
- **简短描述**（商店「摘要」，≤132 字符）：
  > 把 GD 音乐台的收藏、历史、歌单等缓存备份到 Google Drive，在任意电脑上恢复。非官方工具。
- **详细描述**（商店「说明」）：

  > GD Sync 是一个非官方的同步工具，用来把 GD 音乐台（music.gdstudio.org）保存在当前浏览器里的音乐数据备份到你自己的 Google Drive，并在另一台电脑上恢复。
  >
  > 解决的问题：GD 音乐台没有账号体系，收藏、播放列表、播放历史、自建歌单等数据只保存在当前浏览器本地，换电脑或清缓存就会丢失。
  >
  > 功能：
  > • 一键「同步到云端」：把本浏览器里 GD 音乐台的数据（localStorage 中以 gdmusic_ 开头的键）打包为一个 JSON 文件，上传到 Google Drive 的固定文件夹 GDSTUDIO_BackUp 中，固定文件名 GDSTUDIO_BackUp.json；
  > • 一键「同步到本地」：下载该备份文件并覆盖写入本浏览器的音乐数据，随后自动刷新音乐台页面；
  > • 固定文件夹与固定文件名，始终只有一份备份，整份覆盖，不保留历史版本；
  > • 打开弹窗会先检测网络是否可访问 Google，不通时给出明确提示，不显示登录入口；
  > • 文件夹里除 GDSTUDIO_BackUp.json 以外的其他文件不会被读取或修改。
  >
  > 权限与隐私：
  > • 只读写你自己的 Google Drive 中本扩展创建的 GDSTUDIO_BackUp 文件夹与 GDSTUDIO_BackUp.json（drive.file 权限范围）；
  > • 只读写 music.gdstudio.org 站点的本地存储；
  > • 不收集、不上传任何数据到开发者服务器，不包含统计、广告或追踪代码。
  >
  > 声明：本扩展为非官方工具，与 GD 音乐台 / GD Studio 及其运营方没有任何隶属或合作关系。

- **类别**：工具（Tools）／生产力（Productivity）
- **语言**：中文（简体）
- **图标**：`icons/icon128.png`
- **截图**：`store/screenshot-1280x800.png`（1280×800）
- **隐私政策**：把 `PRIVACY.html` 部署成公开网页后填该 URL（见下文第四节）

---

## 二、隐私权规范（Privacy practices）填写内容

### 1. 单一用途说明（Single purpose）

中文：
> 把 GD 音乐台（music.gdstudio.org）保存在用户浏览器本地的音乐数据，备份到用户自己的 Google Drive，并在其他电脑上从该备份恢复。所有功能都围绕这同一个同步用途，不包含其他无关功能。

English:
> Backup the music data that GD Music (music.gdstudio.org) stores in the user's browser to the user's own Google Drive, and restore that backup on another computer. All permissions and features serve this single synchronization purpose.

### 2. 权限用途说明（Permission justification）

| 申请项 | 类型 | 用途（中文，后台表单可直接用） | English (if needed) |
|---|---|---|---|
| `identity` | permission | 使用 chrome.identity.getAuthToken 让用户登录自己的 Google 账号并获取访问其 Google Drive 的 OAuth 令牌，以便把备份文件保存到用户自己的云盘。 | Used with chrome.identity.getAuthToken so the user can sign in with their Google account and grant access to their own Google Drive, where the backup file is stored. |
| `identity.email` | permission | 使用 chrome.identity.getProfileUserInfo 读取当前登录的 Google 账号邮箱，仅在扩展弹窗中展示当前连接的账号，不发送给任何人。 | Used with chrome.identity.getProfileUserInfo to display the signed-in Google account email in the extension popup only; it is never transmitted anywhere else. |
| `storage` | permission | 使用 chrome.storage.local 在本地保存“上次同步时间与方向”这类界面状态，不存储云端数据。 | Used to store the last sync time/direction locally (chrome.storage.local) for UI display only. |
| `scripting` | permission | 用户点击「同步到云端／同步到本地」时，通过 chrome.scripting.executeScript 在 music.gdstudio.org 页面中读取或写入该站点的 localStorage（仅 gdmusic_ 开头的键），实现备份与恢复。 | Used to read/write the localStorage entries starting with "gdmusic_" on music.gdstudio.org in page context when the user clicks sync. |
| `https://music.gdstudio.org/*` | host | 读写该站点本地音乐数据（localStorage）并在恢复后刷新页面；同时用于定位该站点已有的标签页。 | Host access to the GD Music site: read/write its localStorage music data and reload the page after restore. |
| `https://www.googleapis.com/*` | host | 用户主动操作时调用 Google Drive API v3：查找或创建固定文件夹 GDSTUDIO_BackUp、查找/上传/下载固定文件 GDSTUDIO_BackUp.json；另用于检测网络连通性。 | Calls to Google Drive API v3 (only for the user-initiated sync): find/create the GDSTUDIO_BackUp folder, upload/download GDSTUDIO_BackUp.json, and a lightweight connectivity probe. |
| `https://oauth2.googleapis.com/*` | host | 用户点击「退出登录」时调用 Google 的令牌撤销接口，撤销本扩展的 OAuth 授权。 | Used to revoke the extension's OAuth token via Google's revoke endpoint when the user signs out. |
| `https://accounts.google.com/*` | host | 打开弹窗时探测 Google 账号服务是否可访问，网络不可达时显示离线提示、不展示登录入口。 | Used to probe whether accounts.google.com is reachable when the popup opens; if unreachable the login entry is not shown. |

### 3. 远程代码（Remote code）声明

> 否。本扩展所有 JavaScript 逻辑都打包在扩展内，不加载任何远程脚本，不使用 eval、new Function，也不使用内联脚本或内联事件处理器（MV3 CSP 合规）。

English:
> No. All JavaScript is bundled inside the extension package. The extension does not load or execute any remote code, does not use eval/new Function, and contains no inline scripts or inline event handlers.

### 4. 数据使用声明（Data usage / 隐私标签）

- **是否收集或使用用户数据**：是（仅用于单一用途，仅本地与用户自己的 Google Drive）
  - 使用的数据类别勾选：`身份验证信息`（仅邮箱地址，用于界面显示）；`网站内容`（仅 music.gdstudio.org 的 localStorage 音乐数据）；`用户生成的内容`（用户自己的 Google Drive 备份文件）
  - 特别注意勾选声明：**不出售用户数据**；**不将数据用于与核心功能无关的目的**；**不将数据用于确定信用度或贷款用途**
- **是否将数据传给第三方**：否（只与 Google Drive API 通信，属于用户主动请求的云存储；不发送给开发者或任何其他方）
- **隐私政策 URL**：见第四节

### 5. 数据流简述（审核沟通备用）

> 用户点击同步 → popup 通过 chrome.scripting 读取/写入 music.gdstudio.org 的 localStorage（仅 gdmusic_ 前缀）→ background 使用用户 OAuth 令牌调用 Google Drive API 读写用户自己云盘中的 GDSTUDIO_BackUp/GDSTUDIO_BackUp.json。开发者没有服务器，全流程不经过任何第三方。

---

## 三、上架前必须完成的配置（按顺序）

1. **注册开发者账号**：https://chrome.google.com/webstore/devconsole ，一次性 5 美元，完成邮箱验证。
2. **打包上传初版**：在项目根目录执行 `node tools\pack.mjs`，自动生成 `build\GD-Sync-<version>.zip`（只含 `manifest.json`、`background.js`、`popup.html`、`popup.css`、`popup.js`、`icons/` 共 8 个文件；zip 根目录就是 `manifest.json`，不带外层文件夹）。也可手动选中这 8 个文件压缩成 zip，详见 `README.md` 第三节「打包」
   （`store/`、`README.md`、`PRIVACY.*`、`STORE.md` 不必打入）
3. **拿到商店 Item ID**：上传后后台会显示 Item ID（32 位字母，即商店版扩展 ID）。
4. **重建 OAuth 客户端**：Google Cloud Console → API 和服务 → 凭据 → 新建「Chrome 扩展程序」类型 OAuth 客户端 ID，**项目 ID 填商店 Item ID**；记下新的 client_id。
5. **替换 client_id**：把 `manifest.json` 里 `oauth2.client_id` 改成第 4 步的新值，并把 `version` 改大（如 `1.0.1`，商店要求新版本号大于已上传版本）→ 执行 `node tools\pack.mjs` 重新打包 → 上传新版本（商店 Item ID 不变）。
6. **OAuth 同意屏幕**：Google Cloud → OAuth 同意屏幕：应用名 `GD Sync`；用户类型外部；发布状态改为 **正式版 / In production**（`drive.file` 属非敏感 scope，无需 Google 审核；若仍是测试状态，除测试用户外的商店用户无法授权）。
7. **隐私政策上线**：把 `PRIVACY.html` 传到 GitHub Pages / Gitee Pages / 任意静态托管，得到公开 https 链接，填入商店「隐私权规范」页（页面里的联系邮箱已填为 linkstartcc@gmail.com，发布前确认一致即可）。
8. **填写商店资料**：名称、摘要、详细描述、类别、语言、图标、截图（`store/screenshot-1280x800.png`）、隐私规范各项声明与权限理由（复制第二节内容）。
9. **提交审核**：通常几个工作日内出结果。

---

## 四、注意事项

- **本地解压版与商店版可以并存**：本地开发时用 `manifest.json` 里的 client_id（对应本地扩展 ID），上架版用对应商店 Item ID 的 client_id；两者不要混用，也不要同时把两个扩展都装上测登录（容易串）。
- **非官方声明**：商店名称用 `GD Sync`，已在摘要与详细描述中注明“非官方工具、与站点无隶属关系”，如审核仍问询，可在回复中说明仅作为个人同步工具、不冒充官方。
- **`tabs` 权限已移除**：当前扩展只依赖 `host_permissions` 定位 music.gdstudio.org 标签页（`chrome.tabs.query({url})`、`create`、`get`、`reload`、`remove` 均无需 `tabs` 权限）。如果上架前你想再保守一点，也可以验证一次同步流程确认标签页逻辑正常。
- **权限变更提示**：后续版本若新增权限，商店审核会多一轮权限说明，尽量保持当前权限集合不变。
