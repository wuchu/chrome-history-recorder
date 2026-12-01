const api = window.desktop;
const status = document.getElementById('status');
const error = document.getElementById('error');
const sessionStatus = document.getElementById('session-status');
const profileShared = document.getElementById('profile-shared');
const profileIsolated = document.getElementById('profile-isolated');
const clearSiteData = document.getElementById('clear-site-data');
const launchAtLogin = document.getElementById('launch-at-login');
const backendStatus = document.getElementById('backend-status');
const backendRestart = document.getElementById('backend-restart');

function showError(message) {
  error.hidden = !message;
  error.textContent = message || '';
}

function renderSession(info) {
  if (!info) return;
  profileShared.classList.toggle('active', info.profile === 'shared');
  profileIsolated.classList.toggle('active', info.profile === 'isolated');
  sessionStatus.textContent = `${info.profile === 'shared' ? '共享登录' : '独立会话'} · ${info.agentPartition}`;
}

function renderBackend(state) {
  if (!state) {
    backendStatus.textContent = '后端不可用';
    return;
  }
  const labels = {
    stopped: '已停止',
    starting: '启动中',
    running: '运行中',
    unavailable: '不可用',
    restarting: '重启中',
  };
  backendStatus.textContent = [
    labels[state.status] || state.status,
    state.workspacePath,
    state.error,
  ]
    .filter(Boolean)
    .join(' · ');
}

async function setProfile(profile) {
  showError('');
  const result = await api.sessionSetProfile(profile);
  if (!result?.ok) showError(result?.error || '切换会话失败');
  else renderSession(result.info);
}

profileShared.onclick = () => void setProfile('shared');
profileIsolated.onclick = () => void setProfile('isolated');
clearSiteData.onclick = () => {
  api
    .clearSiteData()
    .then((result) => {
      if (!result?.ok) showError(result?.error || '清除失败');
    })
    .catch((err) => showError(String(err)));
};
launchAtLogin.onchange = () => {
  api
    .appSetLaunchAtLogin(launchAtLogin.checked)
    .then((result) => {
      if (!result?.ok) {
        launchAtLogin.checked = !launchAtLogin.checked;
        showError(result?.error || '更新登录启动失败');
      }
    })
    .catch((err) => showError(String(err)));
};
backendRestart.onclick = () =>
  void api.backendRestart().then((result) => renderBackend(result?.state));

api
  .sessionGetInfo()
  .then(renderSession)
  .catch(() => undefined);
api
  .backendGetState()
  .then(renderBackend)
  .catch(() => undefined);
api
  .appGetPreferences()
  .then((prefs) => {
    launchAtLogin.checked = prefs?.launchAtLogin === true;
  })
  .catch(() => undefined);
api.onBackendState(renderBackend);
