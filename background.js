/* GD Sync - background service worker
 * 负责：Google 登录（chrome.identity）、Google Drive 文件夹与备份文件的查找/创建/上传/下载。
 */

const FOLDER_NAME = 'GDSTUDIO_BackUp';
const FILE_NAME = 'GDSTUDIO_BackUp.json';
const API = 'https://www.googleapis.com';

/* ───────── 授权 ───────── */

function getAuthToken(interactive) {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive: !!interactive }, (token) => {
      const err = chrome.runtime.lastError;
      if (err || !token) {
        reject(new Error(err && err.message ? err.message : 'NO_TOKEN'));
      } else {
        resolve(token);
      }
    });
  });
}

function removeCachedToken(token) {
  return new Promise((resolve) => chrome.identity.removeCachedAuthToken({ token }, () => resolve()));
}

async function revokeToken(token) {
  try {
    await fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(token), { method: 'POST' });
  } catch (e) {
    /* 撤销失败不影响本地退出 */
  }
}

/* ───────── Drive 请求封装（401 时自动清缓存并重试一次） ───────── */

function isNetworkMessage(m) {
  return /Connection failed|ERR_|network|timed out|ENOTFOUND|ECONN/i.test(m || '');
}

async function driveFetch(path, options = {}, retried = false) {
  let token;
  try {
    token = await getAuthToken(false);
  } catch (e) {
    if (isNetworkMessage((e && e.message) || '')) throw new Error('NET_UNREACHABLE');
    throw new Error('NOT_SIGNED_IN');
  }
  const headers = Object.assign({ Authorization: 'Bearer ' + token }, options.headers || {});
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let res;
  try {
    res = await fetch(API + path, {
      method: options.method || 'GET',
      headers,
      body: options.body,
      signal: controller.signal,
    });
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('NET_TIMEOUT');
    throw new Error('NET_UNREACHABLE');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401 && !retried) {
    await removeCachedToken(token);
    return driveFetch(path, options, true);
  }
  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.text()).slice(0, 300);
    } catch (e) { /* ignore */ }
    throw new Error('DRIVE_' + res.status + (detail ? ': ' + detail : ''));
  }
  return res;
}

function escapeQ(s) {
  return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/* ───────── 文件夹与备份文件 ───────── */

async function findFolder() {
  const q = `name='${escapeQ(FOLDER_NAME)}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const res = await driveFetch(
    `/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,createdTime)&orderBy=createdTime&pageSize=10&spaces=drive`
  );
  const data = await res.json();
  // 若有多个同名可见文件夹（历史遗留），固定取最早创建的那个，避免每次随机命中
  return (data.files || [])[0] || null;
}

async function createFolder() {
  const res = await driveFetch('/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
  });
  return res.json();
}

async function ensureFolder() {
  const found = await findFolder();
  if (found) return { folder: found, created: false };
  const created = await createFolder();
  return { folder: created, created: true };
}

async function findBackupFile(folderId) {
  const q = `name='${escapeQ(FILE_NAME)}' and '${folderId}' in parents and trashed=false`;
  const res = await driveFetch(
    `/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,size,modifiedTime)&pageSize=10&spaces=drive`
  );
  const data = await res.json();
  return (data.files || [])[0] || null;
}

/* ───────── 上传 / 下载 ───────── */

function buildMultipart(metadata, content) {
  const boundary = 'gdstudio_boundary_' + Date.now().toString(36) + Math.random().toString(36).slice(2);
  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) + '\r\n' +
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    content + '\r\n' +
    `--${boundary}--`;
  return { body, contentType: 'multipart/related; boundary=' + boundary };
}

async function uploadBackup(content) {
  const { folder } = await ensureFolder();
  const existing = await findBackupFile(folder.id);
  const metadata = existing ? {} : { name: FILE_NAME, parents: [folder.id] };
  const { body, contentType } = buildMultipart(metadata, content);
  const url = existing
    ? `/upload/drive/v3/files/${existing.id}?uploadType=multipart&fields=id,name,size,modifiedTime`
    : `/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime`;
  const res = await driveFetch(url, {
    method: existing ? 'PATCH' : 'POST',
    headers: { 'Content-Type': contentType },
    body,
  });
  return res.json();
}

async function fetchBackup() {
  // 只读取，不创建：云端没有文件夹或没有备份文件时直接报错，由界面提示先「同步到云端」
  const folder = await findFolder();
  if (!folder) throw new Error('NO_BACKUP_FILE');
  const file = await findBackupFile(folder.id);
  if (!file) throw new Error('NO_BACKUP_FILE');
  const res = await driveFetch(`/drive/v3/files/${file.id}?alt=media`);
  const content = await res.text();
  return { content, file };
}

/* ───────── 状态与登录 ───────── */

async function getStatus() {
  try {
    await getAuthToken(false);
  } catch (e) {
    if (isNetworkMessage((e && e.message) || '')) throw new Error('NET_UNREACHABLE');
    return { signedIn: false };
  }
  // 只查找、不创建：打开弹窗/登录时不再自动建文件夹，避免产生空文件夹或同名重复文件夹；
  // 文件夹与备份文件只会在用户点「同步到云端」时按需创建。
  const folder = await findFolder();
  const file = folder ? await findBackupFile(folder.id) : null;
  return {
    signedIn: true,
    folder: folder ? { id: folder.id, name: folder.name } : null,
    folderCreated: false,
    file: file || null,
  };
}

async function login() {
  await getAuthToken(true);
  return await getStatus();
}

async function logout() {
  try {
    const token = await getAuthToken(false);
    await removeCachedToken(token);
    await revokeToken(token);
  } catch (e) { /* 未登录时直接忽略 */ }
  return { signedIn: false };
}

/* ───────── 消息分发 ───────── */

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const run = async () => {
    switch (msg && msg.type) {
      case 'status':
        return await getStatus();
      case 'login':
        return await login();
      case 'logout':
        return await logout();
      case 'syncUp': {
        if (typeof msg.content !== 'string') throw new Error('BAD_CONTENT');
        const file = await uploadBackup(msg.content);
        return { file };
      }
      case 'fetchBackup':
        return await fetchBackup();
      default:
        throw new Error('UNKNOWN_MESSAGE');
    }
  };
  run()
    .then((data) => sendResponse({ ok: true, data }))
    .catch((e) => sendResponse({ ok: false, error: (e && e.message) || String(e) }));
  return true; // 异步响应
});
