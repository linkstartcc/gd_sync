/* GD Sync - popup 逻辑
 * 与 background 通信完成 Google 登录 / Drive 读写；通过 chrome.scripting 读写 music.gdstudio.org 的 localStorage。
 */

const FOLDER_NAME = 'GDSTUDIO_BackUp';
const FILE_NAME = 'GDSTUDIO_BackUp.json';
const SITE_URL = 'https://music.gdstudio.org/';
const SITE_PATTERN = 'https://music.gdstudio.org/*';
const LOCAL_PREFIX = 'gdmusic_';

const state = {
  signedIn: false,
  folder: null,
  file: null,
  lastSync: null,
  busy: false,
  pendingDir: null,
  failedAuth: false,
};

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ───────── 与 background 通信 ───────── */

function send(msg) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (res) => {
      const err = chrome.runtime.lastError;
      if (err) return reject(new Error(err.message || 'RUNTIME_ERROR'));
      if (!res) return reject(new Error('NO_RESPONSE'));
      if (!res.ok) return reject(new Error(res.error || 'UNKNOWN'));
      resolve(res.data);
    });
  });
}

/* ───────── 文案与格式化 ───────── */

function isNetworkError(e) {
  const m = (e && e.message) || String(e);
  return /NET_UNREACHABLE|NET_TIMEOUT|Connection failed|ERR_CONNECTION|ERR_NAME|ERR_PROXY|ERR_TIMED_OUT|Failed to fetch|NetworkError|AbortError/i.test(m);
}

function friendly(e) {
  const m = (e && e.message) || String(e);
  if (isNetworkError(e)) return '连接 Google 失败，请检查网络或代理，确认能打开 accounts.google.com 和 www.googleapis.com。';
  if (m.includes('NOT_SIGNED_IN') || m.includes('NO_TOKEN')) return '登录状态已失效，请重新登录 Google 账号。';
  if (m.includes('NO_BACKUP_FILE')) return `云端还没有 ${FILE_NAME}，请先点击「同步到云端」。`;
  if (m.includes('NO_LOCAL_DATA')) return '没有读取到本地音乐数据，请确认 music.gdstudio.org 可以正常打开。';
  if (m.includes('BAD_BACKUP')) return `云端 ${FILE_NAME} 的内容不是有效的 GD 音乐台数据，已停止覆盖。`;
  if (m.includes('TAB_TIMEOUT') || m.includes('TAB_CLOSED')) return '无法打开 music.gdstudio.org 页面，请稍后重试。';
  if (m.includes('DRIVE_403')) return 'Google Drive 权限不足，请退出登录后重新授权。';
  if (m.includes('DRIVE_401')) return '登录状态已失效，请重新登录 Google 账号。';
  if (m.includes('DRIVE_404')) return `云端的 ${FILE_NAME} 不存在或已被删除。`;
  if (m.includes('The user did not approve') || m.includes('user denied') || m.includes('cancelled') || m.includes('canceled')) return '已取消 Google 授权。';
  return '操作失败：' + m;
}

function isAuthError(e) {
  const m = (e && e.message) || String(e);
  return m.includes('NOT_SIGNED_IN') || m.includes('NO_TOKEN') || m.includes('DRIVE_401') || m.includes('DRIVE_403');
}

function fmtTime(iso) {
  if (!iso) return '--';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fmtNow() {
  return fmtTime(new Date().toISOString());
}

function fmtSize(bytes) {
  const n = Number(bytes);
  if (!isFinite(n) || n < 0) return '--';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}

/* ───────── 视图 / 浮层 / toast ───────── */

function showView(id) {
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === id));
  $('logoutBtn').style.display = id === 'view-main' ? '' : 'none';
}

function openOverlay(id) { $(id).classList.add('show'); }
function closeOverlay(id) { $(id).classList.remove('show'); }

let toastTimer = null;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

function showProvision(title, sub) {
  $('provisionTitle').textContent = title;
  $('provisionSub').textContent = sub;
  $('provisionSteps').innerHTML = '';
  showView('view-provision');
}

const CHECK_SVG = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none"><path d="M5 12.5 10 17.5 19 7" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* ───────── 网络检测（顶栏常驻状态胶囊） ───────── */
const RETRY_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
let netChecking = false;

function probeUrl(url) {
  return new Promise((resolve) => {
    const controller = new AbortController();
    const timer = setTimeout(() => { controller.abort(); resolve(false); }, 4000);
    fetch(url, { method: 'GET', cache: 'no-store', credentials: 'omit', signal: controller.signal })
      .then(() => resolve(true))
      .catch(() => resolve(false))
      .finally(() => clearTimeout(timer));
  });
}

async function detectNetwork() {
  const [apisOk, accountsOk] = await Promise.all([
    probeUrl('https://www.googleapis.com/drive/v3/about?fields=user'),
    probeUrl('https://accounts.google.com/.well-known/openid-configuration'),
  ]);
  return { ok: apisOk && accountsOk, apisOk, accountsOk };
}

function setNetBar(status) {
  const bar = $('netbar');
  if (!bar) return;
  bar.className = 'netbar' + (status === 'ok' ? ' ok' : status === 'fail' ? ' fail' : '');
  if (status === 'checking') {
    bar.innerHTML = '<span class="net-spin"></span><span class="net-msg">检测中…</span>';
  } else if (status === 'ok') {
    bar.innerHTML = '<span class="net-dot"></span><span class="net-msg">网络正常</span><button class="net-retry" id="netRetryBtn" title="重新检测" aria-label="重新检测">' + RETRY_ICON + '</button>';
  } else {
    bar.innerHTML = '<span class="net-dot"></span><span class="net-msg">无法连接 Google</span><button class="net-retry" id="netRetryBtn" title="重新检测" aria-label="重新检测">' + RETRY_ICON + '</button>';
  }
  const btn = $('netRetryBtn');
  if (btn) btn.addEventListener('click', runNetCheck);
}

function setOfflineHosts(result) {
  const apply = (id, ok) => {
    const el = $(id);
    if (!el) return;
    el.className = ok ? 'host-ok' : 'host-bad';
    el.textContent = ok ? '可访问' : '无法访问';
  };
  apply('hostAccounts', !!(result && result.accountsOk));
  apply('hostApis', !!(result && result.apisOk));
}

async function runNetCheck() {
  if (netChecking) return;
  netChecking = true;
  setNetBar('checking');
  if (!state.signedIn) showView('view-checking');
  const r = await detectNetwork();
  netChecking = false;
  if (r.ok) {
    setNetBar('ok');
    if (state.signedIn) {
      showView('view-main');
      renderMain();
    } else {
      showView('view-login');
    }
  } else {
    setNetBar('fail');
    setOfflineHosts(r);
    showView('view-offline');
  }
}

/* ───────── 启动与登录 ───────── */

function withTimeout(promise, ms, code) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(code || 'TIMEOUT')), ms)),
  ]);
}

async function init() {
  chrome.storage.local.get('lastSync', (r) => {
    state.lastSync = (r && r.lastSync) || null;
    if ($('view-main').classList.contains('active')) renderMain();
  });

  // 打开弹窗先检测能否访问 Google，网络不通时不显示登录入口
  setNetBar('checking');
  showView('view-checking');
  const net = await detectNetwork();
  if (!net.ok) {
    setNetBar('fail');
    setOfflineHosts(net);
    showView('view-offline');
    return;
  }
  setNetBar('ok');

  showProvision('正在检查登录状态', '请稍候…');
  try {
    const st = await withTimeout(send({ type: 'status' }), 25000, 'NET_TIMEOUT');
    if (st && st.signedIn) {
      await enterMainFromStatus(st);
    } else {
      showView('view-login');
    }
  } catch (e) {
    showView('view-login');
    if (isNetworkError(e)) {
      setNetBar('fail');
      setOfflineHosts({ apisOk: false, accountsOk: false });
      showView('view-offline');
    }
  }
}

function loadProfile() {
  try {
    chrome.identity.getProfileUserInfo({ accountStatus: 'ANY' }, (info) => {
      if (chrome.runtime.lastError) return;
      const email = info && info.email;
      if (email) {
        $('accountMail').textContent = email;
        $('accountAvatar').textContent = email[0].toUpperCase();
      }
    });
  } catch (e) { /* 拿不到就用默认显示 */ }
}

function showLoginError(e) {
  const msg = (e && e.message) || String(e);
  console.warn('[GD Sync] 登录失败:', msg);
  const box = $('loginError');
  box.textContent = '登录失败：' + msg + '（当前扩展 ID：' + chrome.runtime.id + '）';
  box.style.display = '';
}

function clearLoginError() {
  const box = $('loginError');
  if (box) box.style.display = 'none';
}

async function handleLogin() {
  if (state.busy) return;
  clearLoginError();
  state.busy = true;
  $('loginBtn').disabled = true;
  showProvision('正在登录 Google 账号', '请在打开的窗口中完成授权…');
  let st = null;
  try {
    st = await send({ type: 'login' });
  } catch (e) {
    const msg = (e && e.message) || '';
    if (/gesture/i.test(msg)) {
      // 部分 Chrome 版本要求交互式登录在带有用户手势的页面里调用，这里在 popup 内兜底
      try {
        await new Promise((resolve, reject) => {
          chrome.identity.getAuthToken({ interactive: true }, (token) => {
            const err = chrome.runtime.lastError;
            if (err || !token) reject(new Error(err && err.message ? err.message : 'NO_TOKEN'));
            else resolve(token);
          });
        });
        st = await send({ type: 'status' });
      } catch (e2) {
        st = null;
        state.busy = false;
        $('loginBtn').disabled = false;
        showView('view-login');
        showLoginError(e2);
        toast(friendly(e2));
        return;
      }
    } else {
      state.busy = false;
      $('loginBtn').disabled = false;
      showView('view-login');
      showLoginError(e);
      toast(friendly(e));
      return;
    }
  }
  state.busy = false;
  $('loginBtn').disabled = false;
  await enterMainFromStatus(st);
}

async function enterMainFromStatus(st) {
  clearLoginError();
  state.signedIn = true;
  state.folder = st.folder || null;
  state.file = st.file || null;
  loadProfile();
  const labels = [
    '已连接 Google Drive',
    st.folder ? `已找到文件夹 ${FOLDER_NAME}` : `云端还没有文件夹 ${FOLDER_NAME}`,
    st.file
      ? `已读取备份文件 ${FILE_NAME}`
      : (st.folder ? `文件夹里还没有 ${FILE_NAME}` : '首次「同步到云端」时会自动创建文件夹与备份文件'),
  ];
  await animateProvision(labels);
  renderMain();
  showView('view-main');
}

async function animateProvision(labels) {
  $('provisionTitle').textContent = '正在准备云端同步';
  $('provisionSub').textContent = `文件夹固定为 ${FOLDER_NAME}，不存在时会自动创建`;
  const wrap = $('provisionSteps');
  wrap.innerHTML = labels
    .map((s, i) => `<div class="step" id="vstep-${i}"><span class="step-ico">${CHECK_SVG}</span>${s}</div>`)
    .join('');
  showView('view-provision');
  for (let i = 0; i < labels.length; i++) {
    const el = $('vstep-' + i);
    el.classList.add('active');
    await sleep(420);
    el.classList.remove('active');
    el.classList.add('done');
  }
}

async function handleLogout() {
  if (state.busy) return;
  try {
    await send({ type: 'logout' });
  } catch (e) { /* 忽略 */ }
  state.signedIn = false;
  state.folder = null;
  state.file = null;
  state.lastSync = null;
  chrome.storage.local.remove('lastSync');
  $('accountMail').textContent = '已登录的 Google 账号';
  $('accountAvatar').textContent = 'G';
  showView('view-login');
  toast('已退出登录');
}

/* ───────── 主界面渲染 ───────── */

function renderMain() {
  const file = state.file;
  const block = $('cloudFileBlock');
  if (file) {
    block.innerHTML = `
      <div class="file-line">
        <div>
          <div class="file-name">${FILE_NAME}</div>
          <div class="file-meta">云端更新于 ${fmtTime(file.modifiedTime)} · ${fmtSize(file.size)}</div>
        </div>
        <span class="card-label" style="color:var(--success);display:flex;align-items:center;gap:4px"><span class="dot"></span>已备份</span>
      </div>`;
  } else if (state.folder) {
    block.innerHTML = `<div class="empty-cloud">文件夹里还没有 ${FILE_NAME}，点击「同步到云端」会自动创建这个备份文件。</div>`;
  } else {
    block.innerHTML = `<div class="empty-cloud">云端还没有 ${FOLDER_NAME} 文件夹，点击「同步到云端」会自动创建文件夹和备份文件 ${FILE_NAME}。</div>`;
  }

  $('btnDownload').disabled = !file || state.busy;
  $('btnUpload').disabled = state.busy;

  $('lastSync').innerHTML = state.lastSync
    ? `<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M5 12.5 10 17.5 19 7" stroke="#16a34a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>上次同步：${state.lastSync.time} · ${state.lastSync.dir === 'up' ? '本地 → 云端' : '云端 → 本地'}`
    : '尚未同步过';
}

/* ───────── 网站标签页与 localStorage ───────── */

function findSiteTab() {
  return chrome.tabs.query({ url: SITE_PATTERN }).then((tabs) => {
    const list = tabs || [];
    return list.find((t) => t.url && t.url.indexOf('https://music.gdstudio.org') === 0) || list[0] || null;
  });
}

async function waitTabComplete(tabId, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    let t;
    try {
      t = await chrome.tabs.get(tabId);
    } catch (e) {
      throw new Error('TAB_CLOSED');
    }
    if (t && t.status === 'complete') return t;
    await sleep(200);
  }
  throw new Error('TAB_TIMEOUT');
}

async function ensureSiteTab(active) {
  let tab = await findSiteTab();
  if (tab) {
    if (tab.status !== 'complete') tab = await waitTabComplete(tab.id);
    return { tab, created: false };
  }
  const createdTab = await chrome.tabs.create({ url: SITE_URL, active: !!active });
  const ready = await waitTabComplete(createdTab.id);
  return { tab: ready, created: true };
}

async function readLocalSnapshot() {
  const { tab, created } = await ensureSiteTab(false);
  try {
    const [inj] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: (prefix) => {
        const out = {};
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.indexOf(prefix) === 0) out[k] = localStorage.getItem(k);
        }
        return out;
      },
      args: [LOCAL_PREFIX],
    });
    const data = (inj && inj.result) || {};
    if (Object.keys(data).length === 0) throw new Error('NO_LOCAL_DATA');
    return data;
  } finally {
    if (created) chrome.tabs.remove(tab.id).catch(() => {});
  }
}

async function writeLocalSnapshot(payload) {
  const { tab } = await ensureSiteTab(false);
  await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [payload, LOCAL_PREFIX],
    func: (data, prefix) => {
      const old = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.indexOf(prefix) === 0) old.push(k);
      }
      old.forEach((k) => localStorage.removeItem(k));
      Object.keys(data).forEach((k) => localStorage.setItem(k, data[k]));
      return { removed: old.length, written: Object.keys(data).length };
    },
  });
  return tab;
}

function validateBackup(content) {
  let data;
  try {
    data = JSON.parse(content);
  } catch (e) {
    throw new Error('BAD_BACKUP');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('BAD_BACKUP');
  const keys = Object.keys(data);
  if (keys.length === 0) throw new Error('BAD_BACKUP');
  for (const k of keys) {
    if (k.indexOf(LOCAL_PREFIX) !== 0 || typeof data[k] !== 'string') throw new Error('BAD_BACKUP');
  }
  return data;
}

/* ───────── 同步流程 ───────── */

const STEP_LABELS = {
  up: ['读取浏览器本地音乐数据', `上传到 Google Drive（${FILE_NAME}）`, '校验云端备份文件'],
  down: [`下载云端 ${FILE_NAME}`, '写入浏览器本地存储', '刷新 music.gdstudio.org 页面'],
};

function askSync(dir) {
  if (state.busy) return;
  if (dir === 'down' && !state.file) return;
  state.pendingDir = dir;
  const up = dir === 'up';
  $('confirmTitle').textContent = up ? '同步到云端？' : '同步到本地？';
  $('confirmDesc').textContent = up
    ? `将把本地音乐数据上传到 Google Drive，覆盖 ${FOLDER_NAME} 文件夹里的 ${FILE_NAME}。`
    : `将把云端 ${FILE_NAME} 下载并写入本地，覆盖浏览器里当前的全部音乐数据。`;
  $('confirmWarn').textContent = up
    ? `云端现有的 ${FILE_NAME} 会被本地数据覆盖，不保留旧版本，覆盖后无法恢复。`
    : '本地现有数据会被云端备份覆盖，且不保留旧版本；完成后音乐台页面会自动刷新。';
  $('confirmOkBtn').textContent = up ? '覆盖并同步到云端' : '覆盖并同步到本地';
  openOverlay('ov-confirm');
}

function confirmSync() {
  closeOverlay('ov-confirm');
  runSync(state.pendingDir);
}

function buildProgress(dir) {
  $('progTitle').textContent = dir === 'up' ? '正在同步到云端' : '正在同步到本地';
  $('progSub').textContent = '请勿关闭弹窗…';
  $('progSteps').innerHTML = STEP_LABELS[dir]
    .map((s, i) => `<div class="step" id="step-${i}"><span class="step-ico">${CHECK_SVG}</span>${s}</div>`)
    .join('');
}

function setStepActive(dir, i) {
  const el = $('step-' + i);
  if (el) el.classList.add('active');
  $('progSub').textContent = STEP_LABELS[dir][i] + '…';
}

function setStepDone(i) {
  const el = $('step-' + i);
  if (!el) return;
  el.classList.remove('active');
  el.classList.add('done');
}

async function runSync(dir) {
  state.busy = true;
  state.failedAuth = false;
  renderMain();
  buildProgress(dir);
  openOverlay('ov-progress');
  try {
    if (dir === 'up') {
      setStepActive(dir, 0);
      const snapshot = await readLocalSnapshot();
      const content = JSON.stringify(snapshot);
      setStepDone(0);

      setStepActive(dir, 1);
      const res = await send({ type: 'syncUp', content });
      setStepDone(1);

      setStepActive(dir, 2);
      const st = await send({ type: 'status' });
      state.folder = (st && st.folder) || state.folder;
      state.file = (st && st.file) || res.file || state.file;
      setStepDone(2);
    } else {
      setStepActive(dir, 0);
      const backup = await send({ type: 'fetchBackup' });
      const payload = validateBackup(backup.content);
      setStepDone(0);

      setStepActive(dir, 1);
      const tab = await writeLocalSnapshot(payload);
      setStepDone(1);

      setStepActive(dir, 2);
      await chrome.tabs.reload(tab.id);
      await sleep(700);
      setStepDone(2);

      state.file = backup.file || state.file;
    }
    closeOverlay('ov-progress');
    finishSync(dir);
  } catch (e) {
    closeOverlay('ov-progress');
    state.busy = false;
    state.failedAuth = isAuthError(e);
    renderMain();
    showFailure(dir, e);
  }
}

function finishSync(dir) {
  const time = fmtNow();
  state.busy = false;
  state.lastSync = { dir, time };
  chrome.storage.local.set({ lastSync: state.lastSync });
  renderMain();

  $('resultCircle').className = 'circle ok';
  $('resultSvg').innerHTML = '<path d="M5 12.5 10 17.5 19 7" stroke="#16a34a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>';
  $('resultTitle').textContent = dir === 'up' ? '已同步到云端' : '已同步到本地';
  $('resultDesc').textContent = dir === 'up'
    ? `本地音乐数据已上传，覆盖云端 ${FOLDER_NAME}/${FILE_NAME}（${fmtSize(state.file && state.file.size)}）。`
    : `云端 ${FILE_NAME} 已写入浏览器本地存储，music.gdstudio.org 页面已刷新。`;
  $('resultBtns').innerHTML = '<button class="btn btn-primary" id="resultDoneBtn">完成</button>';
  $('resultDoneBtn').addEventListener('click', closeResult);
  openOverlay('ov-result');
}

function showFailure(dir, err) {
  $('resultCircle').className = 'circle err';
  $('resultSvg').innerHTML = '<path d="M12 7.5v6m0 3.5h.01" stroke="#dc2626" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="12" r="9" stroke="#dc2626" stroke-width="1.8"/>';
  $('resultTitle').textContent = dir === 'up' ? '同步到云端失败' : '同步到本地失败';
  $('resultDesc').textContent = friendly(err);
  $('resultBtns').innerHTML = `
    <button class="btn btn-secondary" id="resultCancelBtn">取消</button>
    <button class="btn btn-primary" id="resultRetryBtn">重试</button>`;
  $('resultCancelBtn').addEventListener('click', closeResult);
  $('resultRetryBtn').addEventListener('click', retrySync);
  openOverlay('ov-result');
}

function closeResult() {
  closeOverlay('ov-result');
  if (state.failedAuth) {
    state.failedAuth = false;
    state.signedIn = false;
    state.file = null;
    showView('view-login');
    toast('请重新登录 Google 账号');
  }
}

function retrySync() {
  closeOverlay('ov-result');
  if (state.failedAuth) {
    state.failedAuth = false;
    state.signedIn = false;
    state.file = null;
    showView('view-login');
    toast('请重新登录 Google 账号');
    return;
  }
  runSync(state.pendingDir);
}

/* 事件绑定（MV3 扩展页禁止内联 onclick，统一用 addEventListener） */
function bindEvents() {
  $('logoutBtn').addEventListener('click', handleLogout);
  $('loginBtn').addEventListener('click', handleLogin);
  $('btnUpload').addEventListener('click', () => askSync('up'));
  $('btnDownload').addEventListener('click', () => askSync('down'));
  $('confirmCancelBtn').addEventListener('click', () => closeOverlay('ov-confirm'));
  $('confirmOkBtn').addEventListener('click', confirmSync);
  $('offlineRetryBtn').addEventListener('click', runNetCheck);
}

/* 启动 */
bindEvents();
init();
