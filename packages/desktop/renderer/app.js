const api = window.desktop;

const address = document.getElementById('address');
const back = document.getElementById('back');
const forward = document.getElementById('forward');
const reload = document.getElementById('reload');
const go = document.getElementById('go');
const error = document.getElementById('error');
const tabList = document.getElementById('tab-list');
const tabNew = document.getElementById('tab-new');
const findBar = document.getElementById('find-bar');
const findInput = document.getElementById('find-input');
const findCount = document.getElementById('find-count');
const findPrev = document.getElementById('find-prev');
const findNext = document.getElementById('find-next');
const findClose = document.getElementById('find-close');
const zoomOut = document.getElementById('zoom-out');
const zoomReset = document.getElementById('zoom-reset');
const zoomIn = document.getElementById('zoom-in');

const modalLayer = document.getElementById('modal-layer');
const modalTitle = document.getElementById('modal-title');
const modalBody = document.getElementById('modal-body');
const modalAllow = document.getElementById('modal-allow');
const modalDeny = document.getElementById('modal-deny');

const navItems = document.querySelectorAll('.nav-item');
const navToggle = document.getElementById('nav-toggle');
const sectionHeader = document.getElementById('section-header');
const sectionTitle = document.getElementById('section-title');
const toggleChat = document.getElementById('toggle-chat');
const toggleCapture = document.getElementById('toggle-capture');

const SECTION_TITLES = {
  home: '首页',
  library: '媒体库',
  downloads: '下载',
  settings: '设置',
};

let current = null;
let tabsState = { tabs: [], activeTabId: null };
let panelState = { chatOpen: true, captureOpen: false };
let sectionState = { activeSection: 'home', navCollapsed: true, sections: [] };
let findDebounce = null;
let pendingPermission = null;
let pendingConfirm = null;

function showShellError(message) {
  const text = message ? String(message) : '';
  error.hidden = text.length === 0;
  error.textContent = text;
}

/* ----------------------------------------------------------------------- */
/* Navigation rail                                                         */
/* ----------------------------------------------------------------------- */

function sectionTitleFor(id) {
  const entry = (sectionState.sections || []).find((item) => item.id === id);
  return entry?.title || SECTION_TITLES[id] || id;
}

function applySectionState(state) {
  if (!state) return;
  sectionState = {
    activeSection: state.activeSection || 'home',
    navCollapsed: state.navCollapsed !== false,
    sections: Array.isArray(state.sections) ? state.sections : [],
  };
  document.body.classList.remove(
    'section-home',
    'section-library',
    'section-downloads',
    'section-settings'
  );
  document.body.classList.add(`section-${sectionState.activeSection}`);
  document.body.classList.toggle('nav-collapsed', sectionState.navCollapsed);
  document.body.classList.toggle('nav-expanded', !sectionState.navCollapsed);

  for (const item of navItems) {
    const active = item.dataset.section === sectionState.activeSection;
    item.classList.toggle('active', active);
    item.setAttribute('aria-selected', active ? 'true' : 'false');
  }

  const isHome = sectionState.activeSection === 'home';
  sectionHeader.hidden = isHome;
  sectionTitle.textContent = isHome ? '' : sectionTitleFor(sectionState.activeSection);
  navToggle.textContent = sectionState.navCollapsed ? '»' : '«';
  navToggle.title = sectionState.navCollapsed ? '展开导航' : '收起导航';
  document.title = `Capture Browser · ${sectionTitleFor(sectionState.activeSection)}`;
}

async function activateSection(section) {
  showShellError('');
  try {
    const result = await api.sectionActivate(section);
    if (!result?.ok) showShellError(result?.error || '切换页面失败');
    else applySectionState(result.section);
  } catch (err) {
    showShellError(String(err));
  }
}

for (const item of navItems) {
  item.addEventListener('click', () => void activateSection(item.dataset.section));
}

navToggle.addEventListener('click', async () => {
  try {
    const result = await api.navSetCollapsed(!sectionState.navCollapsed);
    if (result?.ok) applySectionState(result.section);
  } catch (err) {
    showShellError(String(err));
  }
});

/* ----------------------------------------------------------------------- */
/* Panels (global chat + Home capture)                                     */
/* ----------------------------------------------------------------------- */

function applyPanelState(state) {
  if (!state) return;
  panelState = {
    chatOpen: state.chatOpen !== false,
    captureOpen: state.captureOpen === true,
  };
  document.body.classList.toggle('chat-open', panelState.chatOpen);
  toggleChat.classList.toggle('active', panelState.chatOpen);
  toggleCapture.classList.toggle('active', panelState.captureOpen);
}

async function togglePanel(panel) {
  const open = panel === 'chat' ? !panelState.chatOpen : !panelState.captureOpen;
  try {
    const result = await api.appSetPanelState(panel, open);
    if (!result?.ok) showShellError(result?.error || '切换面板失败');
    else applyPanelState(result.panels);
  } catch (err) {
    showShellError(String(err));
  }
}

toggleChat.addEventListener('click', () => void togglePanel('chat'));
toggleCapture.addEventListener('click', () => void togglePanel('capture'));

/* ----------------------------------------------------------------------- */
/* Browser tabs + address bar                                              */
/* ----------------------------------------------------------------------- */

function renderTabs(state) {
  if (!state || !Array.isArray(state.tabs)) return;
  tabsState = state;
  tabList.textContent = '';

  for (const tab of state.tabs) {
    const item = document.createElement('div');
    item.className = 'tab';
    item.dataset.tabId = tab.id;
    item.setAttribute('role', 'tab');
    item.setAttribute('aria-selected', tab.active ? 'true' : 'false');
    if (tab.active) item.classList.add('active');
    if (tab.loading) item.classList.add('loading');
    if (tab.error) item.classList.add('error');
    if (tab.owner === 'agent') item.classList.add('tab-ai');
    item.title = tab.url || tab.title;

    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent =
      tab.owner === 'agent' ? `◆ ${tab.title || '新标签页'}` : tab.title || '新标签页';
    item.appendChild(title);

    if (tab.closable) {
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'tab-close';
      close.textContent = '×';
      close.title = '关闭标签页';
      close.addEventListener('click', (event) => {
        event.stopPropagation();
        void closeBrowserTab(tab.id);
      });
      item.appendChild(close);
    }

    item.addEventListener('click', () => {
      if (!tab.active) void activateBrowserTab(tab.id);
    });
    item.addEventListener('auxclick', (event) => {
      if (event.button === 1 && tab.closable) {
        event.preventDefault();
        void closeBrowserTab(tab.id);
      }
    });
    tabList.appendChild(item);
  }
}

async function refreshShellState() {
  try {
    render(await api.getState());
  } catch (err) {
    showShellError(String(err));
  }
}

async function createBrowserTab() {
  showShellError('');
  try {
    const result = await api.tabCreate();
    if (!result?.ok) {
      showShellError(result?.error || '新建标签页失败');
      return;
    }
    renderTabs(result.state);
    await refreshShellState();
  } catch (err) {
    showShellError(String(err));
  }
}

async function activateBrowserTab(tabId) {
  showShellError('');
  try {
    const result = await api.tabActivate(tabId);
    if (!result?.ok) {
      showShellError(result?.error || '切换标签页失败');
      return;
    }
    renderTabs(result.state);
    await refreshShellState();
  } catch (err) {
    showShellError(String(err));
  }
}

async function closeBrowserTab(tabId) {
  showShellError('');
  try {
    const result = await api.tabClose(tabId);
    if (!result?.ok) {
      showShellError(result?.error || '关闭标签页失败');
      return;
    }
    renderTabs(result.state);
    await refreshShellState();
  } catch (err) {
    showShellError(String(err));
  }
}

tabNew.addEventListener('click', () => {
  void createBrowserTab();
});

window.addEventListener('keydown', (event) => {
  const modifier = event.metaKey || event.ctrlKey;
  if (!modifier || event.shiftKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === 't') {
    event.preventDefault();
    void createBrowserTab();
  } else if (key === 'w') {
    const active = tabsState.tabs.find((tab) => tab.active);
    if (active?.closable) {
      event.preventDefault();
      void closeBrowserTab(active.id);
    }
  } else if (key >= '1' && key <= '4') {
    const target = ['home', 'library', 'downloads', 'settings'][Number(key) - 1];
    if (target) {
      event.preventDefault();
      void activateSection(target);
    }
  }
});

function syncAddressMode() {
  const activeTab = tabsState.tabs.find((tab) => tab.active);
  if (activeTab) {
    address.placeholder = '输入网址…';
  }
}

function render(state) {
  if (!state) return;
  current = state;

  if (document.activeElement !== address) {
    address.value = state.url || '';
  }

  back.disabled = !state.canGoBack;
  forward.disabled = !state.canGoForward;
  reload.textContent = state.loading ? '■' : '⟳';
  reload.title = state.loading ? '停止' : '刷新';

  error.hidden = !state.error && error.textContent.length === 0;
  if (state.error) error.textContent = state.error;

  syncAddressMode();
}

function renderZoom(zoom) {
  if (!zoom || !Number.isFinite(zoom.percent)) return;
  zoomReset.textContent = `${zoom.percent}%`;
}

zoomOut.addEventListener('click', () => {
  api
    .zoomSet(-0.5)
    .then((result) => renderZoom(result?.zoom))
    .catch((err) => showShellError(String(err)));
});
zoomIn.addEventListener('click', () => {
  api
    .zoomSet(0.5)
    .then((result) => renderZoom(result?.zoom))
    .catch((err) => showShellError(String(err)));
});
zoomReset.addEventListener('click', () => {
  api
    .zoomReset()
    .then((result) => renderZoom(result?.zoom))
    .catch((err) => showShellError(String(err)));
});

function submitAddress() {
  const value = address.value.trim();
  if (!value) return;
  api.navigate(value);
}

go.addEventListener('click', submitAddress);
address.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') submitAddress();
});

/* ----------------------------------------------------------------------- */
/* Find bar                                                                */
/* ----------------------------------------------------------------------- */

function openFindBar() {
  findBar.hidden = false;
  findInput.focus();
  findInput.select();
}

function closeFindBar() {
  clearTimeout(findDebounce);
  findBar.hidden = true;
  findInput.value = '';
  findCount.textContent = '';
  if (api.findStop) void api.findStop().catch(() => undefined);
}

function runFind(start) {
  const query = findInput.value;
  if (!query) {
    findCount.textContent = '';
    if (api.findStop) void api.findStop().catch(() => undefined);
    return;
  }
  const action = start ? api.findStart : api.findNext;
  if (!action) return;
  action(query)
    .then((result) => {
      if (!result?.ok) showShellError(result?.error || '查找失败');
    })
    .catch((err) => showShellError(String(err)));
}

findInput.addEventListener('input', () => {
  clearTimeout(findDebounce);
  findDebounce = setTimeout(() => runFind(true), 120);
});
findInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    clearTimeout(findDebounce);
    if (event.shiftKey) {
      const query = findInput.value;
      if (query && api.findPrevious) {
        api.findPrevious(query).catch((err) => showShellError(String(err)));
      }
    } else {
      runFind(false);
    }
  } else if (event.key === 'Escape') {
    event.preventDefault();
    closeFindBar();
  }
});
findNext.addEventListener('click', () => {
  runFind(false);
});
findPrev.addEventListener('click', () => {
  const query = findInput.value;
  if (!query || !api.findPrevious) return;
  api.findPrevious(query).catch((err) => showShellError(String(err)));
});
findClose.addEventListener('click', closeFindBar);
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !pendingPermission && !findBar.hidden) {
    event.preventDefault();
    closeFindBar();
  }
});

/* ----------------------------------------------------------------------- */
/* Permission + confirmation modals                                        */
/* ----------------------------------------------------------------------- */

const PERMISSION_LABELS = {
  media: '使用摄像头/麦克风',
  geolocation: '获取位置',
  notifications: '发送通知',
  'clipboard-read': '读取剪贴板',
  'clipboard-sanitized-write': '写入剪贴板',
  fullscreen: '进入全屏',
  'display-capture': '录制屏幕',
  'media-key-system': '使用媒体按键',
  pointerLock: '锁定鼠标指针',
  midi: '访问 MIDI 设备',
  openExternal: '打开外部应用',
};

function showPermissionRequest(request) {
  if (!request || !request.id) return;
  pendingPermission = request;
  pendingConfirm = null;
  modalAllow.textContent = '允许';
  modalDeny.textContent = '拒绝';
  modalTitle.textContent = '权限请求';
  const label = PERMISSION_LABELS[request.permission] || request.permission;
  const lines = [`来源：${request.origin || '未知来源'}`, `权限：${label}`];
  if (request.requestingUrl && request.requestingUrl !== request.origin) {
    lines.push(`页面：${request.requestingUrl}`);
  }
  modalBody.textContent = lines.join('\n');
  modalLayer.hidden = false;
  modalAllow.focus();
}

function showConfirmRequest(request) {
  if (!request || !request.id) return;
  pendingConfirm = request;
  pendingPermission = null;
  modalTitle.textContent = request.title || '确认';
  modalBody.textContent = request.message || '';
  modalAllow.textContent = request.confirmLabel || '允许';
  modalDeny.textContent = request.denyLabel || '拒绝';
  modalLayer.hidden = false;
  modalDeny.focus();
}

async function respondConfirm(allowed) {
  const request = pendingConfirm;
  if (!request) return;
  pendingConfirm = null;
  modalLayer.hidden = true;
  try {
    const result = await api.confirmRespond(request.id, allowed);
    if (!result?.ok) showShellError(result?.error || '确认响应失败');
  } catch (err) {
    showShellError(String(err));
  }
}

async function respondPermission(allowed) {
  const request = pendingPermission;
  if (!request) return;
  pendingPermission = null;
  modalLayer.hidden = true;
  try {
    const result = await api.permissionRespond(request.id, allowed);
    if (!result?.ok) showShellError(result?.error || '权限响应失败');
  } catch (err) {
    showShellError(String(err));
  }
}

modalAllow.addEventListener('click', () => {
  if (pendingConfirm) void respondConfirm(true);
  else void respondPermission(true);
});
modalDeny.addEventListener('click', () => {
  if (pendingConfirm) void respondConfirm(false);
  else void respondPermission(false);
});
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (pendingConfirm) {
    event.preventDefault();
    void respondConfirm(false);
  } else if (pendingPermission) {
    event.preventDefault();
    void respondPermission(false);
  }
});

/* ----------------------------------------------------------------------- */
/* Wiring                                                                  */
/* ----------------------------------------------------------------------- */

back.addEventListener('click', () => api.back());
forward.addEventListener('click', () => api.forward());
reload.addEventListener('click', () => {
  if (current && current.loading) {
    api.stop();
  } else {
    api.reload();
  }
});

api.onState(render);
api
  .getState()
  .then(render)
  .catch(() => undefined);
if (api.onTabs) api.onTabs(renderTabs);
if (api.onPanels) api.onPanels(applyPanelState);
if (api.onSection) api.onSection(applySectionState);
if (api.tabsGetState) {
  api
    .tabsGetState()
    .then(renderTabs)
    .catch(() => undefined);
}
if (api.sectionGetState) {
  api
    .sectionGetState()
    .then(applySectionState)
    .catch(() => undefined);
}
if (api.onPermissionRequest) api.onPermissionRequest(showPermissionRequest);
if (api.onConfirmRequest) api.onConfirmRequest(showConfirmRequest);
if (api.onConfirmResolved) {
  api.onConfirmResolved((result) => {
    if (pendingConfirm?.id === result.id) {
      pendingConfirm = null;
      modalLayer.hidden = true;
    }
  });
}
if (api.onPermissionResolved) {
  api.onPermissionResolved((result) => {
    if (pendingPermission?.id === result.id) {
      pendingPermission = null;
      modalLayer.hidden = true;
    }
  });
}
if (api.onFindResult) {
  api.onFindResult((result) => {
    if (findBar.hidden) return;
    findCount.textContent = result.matches
      ? `${result.activeMatchOrdinal}/${result.matches}`
      : '0/0';
  });
}
if (api.onFocusFind) api.onFocusFind(openFindBar);
if (api.appGetPreferences) {
  api
    .appGetPreferences()
    .then((preferences) => {
      applyPanelState(preferences);
    })
    .catch(() => undefined);
}
if (api.onZoom) api.onZoom(renderZoom);
if (api.zoomGet) {
  api
    .zoomGet()
    .then((result) => renderZoom(result?.zoom))
    .catch(() => undefined);
}
api.onFocusAddressBar(() => {
  address.focus();
  address.select();
});
