import {
  app,
  BaseWindow,
  WebContentsView,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  net,
  nativeImage,
  protocol,
  session,
  shell,
  Tray,
} from 'electron';
import type {
  ContextMenuParams,
  DownloadItem,
  IpcMainInvokeEvent,
  MenuItemConstructorOptions,
  NativeImage,
  Session,
  WebContents,
} from 'electron';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { computeCaptureOverlay, computeLayout, type SectionId } from './window/layout';
import {
  EVENTS,
  IPC,
  isVideoMode,
  normalizeNavigationUrl,
  sanitizeCandidates,
  type AgentProviderStatus,
  type AppPreferences,
  type BrowserTabState,
  type ConfirmRequestState,
  type CopilotAction,
  type CopilotState,
  type DownloadItemState,
  type PanelState,
  type DownloadsState,
  type IpcResult,
  type NavigationState,
  type PermissionRequestState,
  type SectionActionResult,
  type SectionState,
  type SessionInfo,
  type TabActionResult,
  type TabsState,
  type ZoomState,
  type WindowChromeState,
} from './ipc/contract';
import { BrowserTabModel } from './browser/tab-model';
import { NAV_SECTION_IDS, SECTION_DEFINITIONS, isSectionId } from './browser/app-routes';
import {
  parseBrowserSession,
  serializeBrowserSession,
  type BrowserSessionState,
} from './browser/session-store';
import { registerMediaProtocol, resolveMediaPath } from './media-protocol';
import { setupAutoUpdates, stopAutoUpdates } from './updates';
import {
  agentPartitionFor,
  createIsolatedId,
  isAgentProfile,
  SHARED_PARTITION,
  type AgentProfile,
} from './session/profiles';
import { CaptureService } from './capture/capture-service';
import { FileCaptureSink, VfsCaptureSink } from './capture/sink';
import { FfmpegMuxer } from './capture/mux';
import { BackendManager } from './backend';
import { AgentRunStore } from './agent/run-store';
import { AgentRunManager } from './agent/run-manager';
import { isTerminalRunStatus } from './agent/types';
import { ChatStore } from './copilot/chat-store';
import { PiChatService } from './copilot/chat-service';
import { loadElectronDatabaseConstructor } from './agent/native';
import { PiAgentHost } from './agent/pi/host';
import { createElectronPiWorkerTransport } from './agent/pi/electron-transport';
import { buildCaptureAgentPrompt } from './agent/pi/prompt';
import { DEFAULT_PI_TOOLS } from './agent/pi/tools';
import {
  AgentProviderConfigStore,
  DEFAULT_PI_AGENT_MODEL,
  type AgentProviderSettings,
  type ResolvedAgentProvider,
} from './agent/providers/config';
import { readProviderSecret } from './agent/providers/keychain';
import { isOllamaModelAvailable } from './agent/providers/ollama';
import { RuleBasedAgentDriver } from './agent/rule-driver';
import { FallbackAgentDriver } from './agent/fallback-driver';
import { SignInMonitor } from './agent/sign-in';
import { AgentDockIndicator, type DockAdapter } from './agent/dock-indicator';
import { isTransientNavigationError } from './agent/errors';
import { PageFailureTracker, retryWithBackoff } from './agent/retry';
import { AgentPolicy, AgentPolicyStore, DEFAULT_AGENT_POLICY_SETTINGS } from './agent/policy';
import { createBrowserTools } from './agent/tools/browser-tools';
import { createTabTools, type TabToolInfo } from './agent/tools/tab-tools';
import { createWebContentsBrowserPage } from './agent/tools/web-contents-page';
import { createMediaTools } from './agent/tools/media-tools';
import { createWebContentsMediaPage } from './agent/tools/web-contents-media-page';
import { createWebContentsSignInPage } from './agent/tools/web-contents-signin-page';
import type { MediaCandidate } from './capture/types';
import { redactText } from './diagnostics/redact';
import { applyBrowserIdentity, USER_AGENT, userAgentDataScript } from './browser-identity';
import {
  contentWebPreferences,
  hardenChromeView,
  hardenContentView,
  hardenWebSession,
} from './security';
import { installApplicationMenu } from './menu';

const APP_ROOT = path.join(__dirname, '..');
const UI_DIR = path.join(APP_ROOT, 'renderer', 'ui');
const UI_PAGES_DIR = path.join(UI_DIR, 'pages');
const RENDERER_PAGE = 'index.html';
const CAPTURE_PANEL_PAGE = 'capture.html';
const START_PAGE = 'static/start.html';
const ERROR_PAGE = 'static/error.html';
const BACKEND_WS_PORT = backendPort('CAPTURE_BACKEND_WS_PORT', 18765);
const BACKEND_HTTP_PORT = backendPort('CAPTURE_BACKEND_HTTP_PORT', 18766);
const CUSTOM_TITLEBAR = process.platform === 'darwin';

/**
 * Unpackaged runs may move the backend ports so acceptance checks can start an
 * isolated backend without colliding with a developer instance. Packaged
 * builds always use the fixed ports.
 */
function backendPort(envKey: string, fallback: number): number {
  if (app.isPackaged) return fallback;
  const value = Number.parseInt(process.env[envKey] ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Development UI server. Only honoured in an unpackaged run with an explicit
 * environment switch so packaged builds can never depend on a dev server.
 */
function uiDevServerUrl(): string | null {
  if (app.isPackaged) return null;
  const raw = process.env.CAPTURE_UI_DEV_SERVER?.trim();
  return raw ? raw.replace(/\/+$/, '') : null;
}

/** Session restore must not resurrect a dev-server page in a normal run. */
function isUiDevUrl(url: string): boolean {
  return /^(?:https?|ws):\/\/(?:127\.0\.0\.1|localhost):5173(?:\/|$)/.test(url);
}

function uiPageFile(relative: string): string {
  return path.join(UI_PAGES_DIR, relative);
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"]/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char
  );
}

async function loadDevErrorPage(
  contents: WebContents,
  target: string,
  error: unknown
): Promise<void> {
  const html = `<!doctype html><meta charset="utf-8"><title>UI dev server unavailable</title>
<body style="font:14px/1.6 -apple-system,BlinkMacSystemFont,sans-serif;background:#111;color:#e8e8e8;padding:32px">
<h1 style="font-size:20px">UI dev server unavailable</h1>
<p style="color:#9aa0a6">Could not load <code>${escapeHtml(target)}</code>.</p>
<pre style="white-space:pre-wrap;color:#ff7b72">${escapeHtml(String(error))}</pre>
<p style="color:#9aa0a6">Start it with <code>pnpm dev:desktop:ui</code> or unset <code>CAPTURE_UI_DEV_SERVER</code>.</p>
</body>`;
  await contents
    .loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    .catch(() => undefined);
}

function uiPageUrl(relative: string): string {
  const dev = uiDevServerUrl();
  if (dev) return `${dev}/pages/${relative}`;
  return pathToFileURL(uiPageFile(relative)).href;
}

async function loadUiPage(contents: WebContents, relative: string): Promise<void> {
  const dev = uiDevServerUrl();
  if (!dev) {
    await contents.loadFile(uiPageFile(relative));
    return;
  }
  const target = `${dev}/pages/${relative}`;
  try {
    await contents.loadURL(target);
  } catch (error) {
    await loadDevErrorPage(contents, target, error);
    throw error;
  }
}

async function loadErrorPage(contents: WebContents, url: string, error: string): Promise<void> {
  const dev = uiDevServerUrl();
  if (dev) {
    const target = new URL(`${dev}/pages/${ERROR_PAGE}`);
    target.searchParams.set('url', url);
    target.searchParams.set('error', error);
    await contents.loadURL(target.href);
    return;
  }
  await contents.loadFile(uiPageFile(ERROR_PAGE), { query: { url, error } });
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
      corsEnabled: true,
    },
  },
]);

app.userAgentFallback = USER_AGENT;
app.commandLine.appendSwitch('lang', 'zh-CN');

let win: BaseWindow | null = null;
let chromeView: WebContentsView | null = null;
let captureView: WebContentsView | null = null;
let captureViewAttached = false;
let lastPageTabId: string | null = null;
let agentRunTargetTabId: string | null = null;
let ipcRegistered = false;
let captureService: CaptureService | null = null;
let captureTabId: string | null = null;
let backendManager: BackendManager | null = null;
let agentProfile: AgentProfile = 'shared';
let agentPartition = SHARED_PARTITION;
let quitting = false;
let agentRunStore: AgentRunStore | null = null;
let agentRunManager: AgentRunManager | null = null;
let chatService: PiChatService | null = null;
let chatStore: ChatStore | null = null;
let agentHost: PiAgentHost | null = null;
let signInMonitor: SignInMonitor | null = null;
let agentProviderStatus: AgentProviderStatus | null = null;
let agentProviderSettings: AgentProviderSettings | null = null;
let ollamaCheckTimer: NodeJS.Timeout | null = null;
let ollamaChecking = false;
let agentUsingFallback = false;
let dockIndicator: AgentDockIndicator | null = null;
let activeSection: SectionId = 'home';
let navCollapsed = true;
let appPreferences: AppPreferences = {
  launchAtLogin: false,
  chatOpen: true,
  captureOpen: false,
  activeSection: 'home',
  navCollapsed: true,
};
let panelState: PanelState = { chatOpen: true, captureOpen: false };
let tray: Tray | null = null;

interface TabRuntime {
  id: string;
  owner: 'user' | 'agent';
  partition: string;
  view: WebContentsView;
  error: string | null;
  loadingErrorPage: boolean;
  lastFailedUrl: string;
  lastUrl: string;
  recovering: boolean;
}

interface SectionViewRuntime {
  id: SectionId;
  view: WebContentsView;
  loaded: boolean;
}

const sectionRuntime = new Map<SectionId, SectionViewRuntime>();

const tabModel = new BrowserTabModel();
const tabRuntime = new Map<string, TabRuntime>();
let sessionReady = false;
let sessionSaveTimer: NodeJS.Timeout | null = null;

let state: NavigationState = {
  url: '',
  title: 'Capture Browser',
  loading: false,
  canGoBack: false,
  canGoForward: false,
  error: null,
  view: 'page',
};

function tabById(id: string): TabRuntime | null {
  return tabRuntime.get(id) ?? null;
}

function activeTab(): TabRuntime | null {
  const id = tabModel.activeId;
  return id ? tabById(id) : null;
}

function activeContent(): WebContentsView | null {
  return activeTab()?.view ?? null;
}

function isActiveTab(tab: TabRuntime): boolean {
  return tabModel.activeId === tab.id;
}

function pageTabs(): TabRuntime[] {
  return tabModel
    .list()
    .map((record) => tabById(record.id))
    .filter((tab): tab is TabRuntime => Boolean(tab));
}

function activePageTab(): TabRuntime | null {
  const current = activeTab();
  if (current) return current;
  const last = lastPageTabId ? tabById(lastPageTabId) : null;
  if (last) return last;
  const first = tabModel.firstPageId();
  return first ? tabById(first) : null;
}

function resolveToolTab(tabId?: string | null): TabRuntime | null {
  if (tabId) return tabById(tabId);
  return activePageTab();
}

function tabToolInfo(tab: TabRuntime): TabToolInfo {
  return {
    id: tab.id,
    title: tab.view.webContents.getTitle() || (tab.lastUrl ? '新标签页' : '空白页'),
    url: tab.loadingErrorPage ? tab.lastFailedUrl : tab.view.webContents.getURL(),
    active: isActiveTab(tab),
    owner: tab.owner,
    loading: tab.view.webContents.isLoading(),
    error: tab.error,
    closable: tabModel.canClose(tab.id),
  };
}

function displayUrl(contents: { getURL(): string }): string {
  const url = contents.getURL();
  return url.startsWith('file://') ? '' : url;
}

function publishState(patch: Partial<NavigationState>): void {
  state = { ...state, ...patch };
  chromeView?.webContents.send(EVENTS.state, state);
  publishTabs();
}

function tabState(): TabsState {
  const activeId = tabModel.activeId;
  const tabs: BrowserTabState[] = [];
  for (const record of tabModel.list()) {
    const runtime = tabById(record.id);
    if (!runtime) continue;
    const contents = runtime.view.webContents;
    tabs.push({
      id: record.id,
      title: contents.getTitle() || '新标签页',
      url: runtime.loadingErrorPage ? runtime.lastFailedUrl : displayUrl(contents),
      loading: contents.isLoading(),
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
      error: runtime.error,
      active: record.id === activeId,
      closable: tabModel.canClose(record.id),
      owner: runtime.owner,
    });
  }
  return { tabs, activeTabId: activeId };
}

function sectionState(): SectionState {
  return {
    activeSection,
    navCollapsed,
    sections: NAV_SECTION_IDS.map((id) => ({ id, title: SECTION_DEFINITIONS[id].title })),
  };
}

function publishSection(): SectionState {
  const next = sectionState();
  chromeView?.webContents.send(EVENTS.section, next);
  return next;
}

function publishTabs(): TabsState {
  const tabs = tabState();
  chromeView?.webContents.send(EVENTS.tabs, tabs);
  if (chatStore) broadcastCopilot();
  if (sessionReady) scheduleBrowserSessionSave();
  return tabs;
}

function browserSessionPath(): string {
  return path.join(app.getPath('userData'), 'browser-session.json');
}

function loadBrowserSession(): BrowserSessionState | null {
  try {
    const raw = fs.readFileSync(browserSessionPath(), 'utf8');
    return parseBrowserSession(JSON.parse(raw));
  } catch {
    return null;
  }
}

function pageUrlForSession(tab: TabRuntime): string | null {
  const url = tab.loadingErrorPage
    ? tab.lastFailedUrl
    : tab.lastUrl || tab.view.webContents.getURL();
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function saveBrowserSessionNow(): void {
  if (!sessionReady) return;
  try {
    const entries = pageTabs()
      .filter((tab) => tab.owner === 'user')
      .map((tab) => ({ id: tab.id, url: pageUrlForSession(tab) }))
      .filter((entry): entry is { id: string; url: string } => Boolean(entry.url));
    const active = activeTab();
    const activePageId = active?.owner === 'user' ? active.id : lastPageTabId;
    const activeIndex = Math.max(
      0,
      entries.findIndex((entry) => entry.id === activePageId)
    );
    const session = serializeBrowserSession(
      entries.map((entry) => entry.url),
      activeIndex
    );
    if (session.pages.length === 0) return;
    const target = browserSessionPath();
    const temporary = `${target}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(session), 'utf8');
    fs.renameSync(temporary, target);
  } catch (error) {
    console.warn('[tabs] failed to save session:', redactText(String(error)));
  }
}

function scheduleBrowserSessionSave(): void {
  if (!sessionReady) return;
  if (sessionSaveTimer) clearTimeout(sessionSaveTimer);
  sessionSaveTimer = setTimeout(() => {
    sessionSaveTimer = null;
    saveBrowserSessionNow();
  }, 300);
}

function broadcastToUi(channel: string, payload: unknown): void {
  chromeView?.webContents.send(channel, payload);
  if (captureView && !captureView.webContents.isDestroyed()) {
    captureView.webContents.send(channel, payload);
  }
  for (const runtime of sectionRuntime.values()) {
    if (!runtime.view.webContents.isDestroyed()) {
      runtime.view.webContents.send(channel, payload);
    }
  }
}

function windowChromeState(): WindowChromeState {
  return {
    fullscreen: win?.isFullScreen() ?? false,
    customTitlebar: CUSTOM_TITLEBAR,
  };
}

function broadcastWindowChrome(): void {
  if (!chromeView || chromeView.webContents.isDestroyed()) return;
  chromeView.webContents.send(EVENTS.windowChrome, windowChromeState());
}

function copilotState(): CopilotState {
  const tabs = tabState();
  const snapshot = chatStore?.snapshot() ?? {
    thread: { id: 'main', title: 'Copilot', createdAt: 0, updatedAt: 0 },
    messages: [],
    turns: [],
    activeTurnId: null,
  };
  const target = activePageTab();
  return {
    available: Boolean(chatService),
    ...snapshot,
    provider: agentProviderStatus,
    activeTab: tabs.tabs.find((tab) => tab.active) ?? null,
    agentTargetTab: target ? (tabs.tabs.find((tab) => tab.id === target.id) ?? null) : null,
    tabs: tabs.tabs,
    queuedCount: 0,
  };
}

function broadcastCopilot(): void {
  if (!chatStore) return;
  broadcastToUi(EVENTS.copilot, copilotState());
}

function setAgentProviderStatus(status: AgentProviderStatus): void {
  agentProviderStatus = status;
  broadcastToUi(EVENTS.agentProvider, status);
  broadcastCopilot();
}

function preferencesPath(): string {
  return path.join(app.getPath('userData'), 'app-preferences.json');
}

function loadAppPreferences(): AppPreferences {
  try {
    const raw = JSON.parse(fs.readFileSync(preferencesPath(), 'utf8')) as Record<string, unknown>;
    return {
      launchAtLogin: raw.launchAtLogin === true,
      chatOpen: raw.chatOpen !== false,
      captureOpen: raw.captureOpen === true,
      activeSection: isSectionId(raw.activeSection) ? raw.activeSection : 'home',
      navCollapsed: raw.navCollapsed !== false,
    };
  } catch {
    return {
      launchAtLogin: false,
      chatOpen: true,
      captureOpen: false,
      activeSection: 'home',
      navCollapsed: true,
    };
  }
}

function persistAppPreferences(): void {
  try {
    fs.writeFileSync(preferencesPath(), JSON.stringify(appPreferences), 'utf8');
  } catch (error) {
    console.warn('[app] failed to save preferences:', redactText(String(error)));
  }
}

function applyLoginItem(): boolean {
  try {
    const current = app.getLoginItemSettings().openAtLogin;
    if (current === appPreferences.launchAtLogin) return true;
    app.setLoginItemSettings({ openAtLogin: appPreferences.launchAtLogin });
    return app.getLoginItemSettings().openAtLogin === appPreferences.launchAtLogin;
  } catch (error) {
    console.warn('[app] failed to apply login item:', redactText(String(error)));
    return false;
  }
}

function broadcastPanels(): void {
  broadcastToUi(EVENTS.panels, panelState);
}

function setPanelOpen(panel: 'chat' | 'capture', open: boolean): PanelState {
  panelState =
    panel === 'chat' ? { ...panelState, chatOpen: open } : { ...panelState, captureOpen: open };
  appPreferences = {
    ...appPreferences,
    chatOpen: panelState.chatOpen,
    captureOpen: panelState.captureOpen,
  };
  persistAppPreferences();
  layout();
  broadcastPanels();
  return panelState;
}

function setLaunchAtLogin(enabled: boolean): AppPreferences {
  const previous = appPreferences;
  appPreferences = { ...appPreferences, launchAtLogin: enabled };
  if (!applyLoginItem()) {
    appPreferences = previous;
    throw new Error('login-item-not-permitted');
  }
  persistAppPreferences();
  updateTrayMenu();
  return appPreferences;
}

function showMainWindow(): void {
  if (!win) return;
  win.show();
  win.focus();
}

function trayIcon(): NativeImage {
  const size = 16;
  const buffer = Buffer.alloc(size * size * 4);
  const center = (size - 1) / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const distance = Math.hypot(x - center, y - center);
      if (distance > 6.5) continue;
      const offset = (y * size + x) * 4;
      buffer[offset] = 255;
      buffer[offset + 1] = 255;
      buffer[offset + 2] = 255;
      buffer[offset + 3] = 255;
    }
  }
  const image = nativeImage.createFromBitmap(buffer, { width: size, height: size });
  image.setTemplateImage(true);
  return image;
}

function updateTrayMenu(): void {
  if (!tray) return;
  const active = agentRunManager?.getActiveRun() ?? null;
  const statusLabels: Record<string, string> = {
    queued: '准备中',
    running: '运行中',
    paused: '已暂停',
    waiting_for_user: '等待接管',
    interrupted: '已中断',
  };
  const statusLabel = active ? statusLabels[active.status] || active.status : '未运行';
  const items: MenuItemConstructorOptions[] = [
    { label: '显示 Capture Browser', click: showMainWindow },
    {
      label: '新建标签页',
      click: () => {
        void createPageTab(null).then(showMainWindow);
      },
    },
    { type: 'separator' },
    { label: `Agent：${statusLabel}`, enabled: false },
  ];
  if (active && active.status === 'running') {
    items.push({
      label: '暂停 Agent',
      click: () => {
        void agentRunManager?.pause(active.id).catch(() => undefined);
      },
    });
  }
  if (
    active &&
    (active.status === 'paused' ||
      active.status === 'waiting_for_user' ||
      active.status === 'interrupted')
  ) {
    items.push({
      label: '恢复 Agent',
      click: () => {
        void agentRunManager?.resume(active.id).catch(() => undefined);
      },
    });
  }
  if (active) {
    items.push({
      label: '停止 Agent',
      click: () => {
        void agentRunManager?.stop(active.id).catch(() => undefined);
      },
    });
  }
  items.push({ type: 'separator' }, { label: '退出', role: 'quit' });
  tray.setContextMenu(Menu.buildFromTemplate(items));
  tray.setToolTip(`Capture Browser · Agent ${statusLabel}`);
}

function setupTray(): void {
  if (tray) return;
  try {
    tray = new Tray(trayIcon());
    tray.on('click', showMainWindow);
    updateTrayMenu();
  } catch (error) {
    console.warn('[app] tray unavailable:', redactText(String(error)));
    tray = null;
  }
}

async function checkOllamaProvider(): Promise<AgentProviderStatus | null> {
  const settings = agentProviderSettings;
  if (!settings || settings.activeProvider !== 'ollama' || ollamaChecking) {
    return agentProviderStatus;
  }
  ollamaChecking = true;
  try {
    const available = await isOllamaModelAvailable({
      baseUrl: settings.ollama.baseUrl,
      modelId: settings.ollama.modelId,
    });
    const active = agentHost && !agentUsingFallback ? 'ollama' : 'rule';
    const status: AgentProviderStatus = available
      ? {
          activeProvider: active,
          modelId: settings.ollama.modelId,
          baseUrl: settings.ollama.baseUrl,
          ollamaAvailable: true,
          degraded: !agentHost,
          reason: agentHost ? null : 'Ollama 已可用，重启应用以启用 AI',
          checkedAt: Date.now(),
        }
      : {
          activeProvider: active,
          modelId: settings.ollama.modelId,
          baseUrl: settings.ollama.baseUrl,
          ollamaAvailable: false,
          degraded: true,
          reason: 'Ollama 模型不可用',
          checkedAt: Date.now(),
        };
    setAgentProviderStatus(status);
    return status;
  } finally {
    ollamaChecking = false;
  }
}

function createDockAdapter(): DockAdapter {
  const dock = process.platform === 'darwin' ? app.dock : undefined;
  if (!dock) {
    return {
      setBadge: () => undefined,
      bounce: () => 0,
      cancelBounce: () => undefined,
    };
  }
  return {
    setBadge: (text) => dock.setBadge(text),
    bounce: (type) => dock.bounce(type),
    cancelBounce: (id) => dock.cancelBounce(id),
  };
}

const downloadStates = new Map<string, DownloadItemState>();
const downloadItems = new Map<string, DownloadItem>();
const downloadSessions = new WeakSet<Session>();
let downloadCounter = 0;

function downloadsState(): DownloadsState {
  return {
    items: [...downloadStates.values()].sort((a, b) => b.startedAt - a.startedAt),
  };
}

function broadcastDownloads(): void {
  broadcastToUi(EVENTS.downloads, downloadsState());
}

function sanitizeDownloadFilename(raw: string): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim();
  return cleaned || 'download';
}

function uniqueDownloadPath(directory: string, filename: string): string {
  const extension = path.extname(filename);
  const base = filename.slice(0, filename.length - extension.length) || 'download';
  let candidate = path.join(directory, filename);
  let index = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(directory, `${base} (${index})${extension}`);
    index += 1;
  }
  return candidate;
}

function updateDownload(id: string, patch: Partial<DownloadItemState>): void {
  const currentItem = downloadStates.get(id);
  if (!currentItem) return;
  downloadStates.set(id, { ...currentItem, ...patch });
  broadcastDownloads();
}

function beginDownload(item: DownloadItem): void {
  const id = `download-${++downloadCounter}`;
  const filename = sanitizeDownloadFilename(item.getFilename() || 'download');
  const directory = app.getPath('downloads');
  fs.mkdirSync(directory, { recursive: true });
  const savePath = uniqueDownloadPath(directory, filename);
  item.setSavePath(savePath);

  downloadStates.set(id, {
    id,
    filename,
    url: item.getURL(),
    mimeType: item.getMimeType() || 'application/octet-stream',
    status: 'progressing',
    receivedBytes: 0,
    totalBytes: item.getTotalBytes(),
    savePath,
    startedAt: Date.now(),
    completedAt: null,
    error: null,
  });
  downloadItems.set(id, item);
  broadcastDownloads();

  item.on('updated', (_event, state) => {
    updateDownload(id, {
      status: state === 'interrupted' ? 'interrupted' : 'progressing',
      receivedBytes: item.getReceivedBytes(),
      totalBytes: item.getTotalBytes(),
      savePath: item.getSavePath() || savePath,
    });
  });

  item.once('done', (_event, state) => {
    updateDownload(id, {
      status: state,
      receivedBytes: item.getReceivedBytes(),
      totalBytes: item.getTotalBytes(),
      savePath: item.getSavePath() || savePath,
      completedAt: Date.now(),
      error: state === 'interrupted' ? 'download-interrupted' : null,
    });
    downloadItems.delete(id);
  });
}

function installDownloadHandler(target: Session): void {
  if (downloadSessions.has(target)) return;
  downloadSessions.add(target);
  target.on('will-download', (_event, item) => beginDownload(item));
}

function downloadById(id: string): DownloadItemState | null {
  return downloadStates.get(id) ?? null;
}

interface PendingPermission {
  callback: (allowed: boolean) => void;
  key: string;
  timer: NodeJS.Timeout;
}

interface PendingConfirmation {
  resolve: (allowed: boolean) => void;
  timer: NodeJS.Timeout;
}

const pendingPermissions = new Map<string, PendingPermission>();
const pendingConfirmations = new Map<string, PendingConfirmation>();
let confirmationCounter = 0;
const permissionDecisions = new Map<string, boolean>();
const permissionSessions = new WeakSet<Session>();
let permissionCounter = 0;

function permissionOrigin(rawUrl: string): string {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return rawUrl;
  }
}

function bringChromeToFront(): void {
  if (!win || !chromeView) return;
  try {
    win.contentView.removeChildView(chromeView);
  } catch {
    // Chrome view was not attached.
  }
  win.contentView.addChildView(chromeView);
}

function resolvePermission(id: string, allowed: boolean): boolean {
  const pending = pendingPermissions.get(id);
  if (!pending) return false;
  clearTimeout(pending.timer);
  pendingPermissions.delete(id);
  permissionDecisions.set(pending.key, allowed);
  pending.callback(allowed);
  chromeView?.webContents.send(EVENTS.permissionResolved, { id, allowed });
  if (pendingPermissions.size === 0) attachActiveContent(false);
  return true;
}

function requestConfirmation(
  title: string,
  message: string,
  confirmLabel = '允许',
  denyLabel = '拒绝'
): Promise<boolean> {
  if (!chromeView || !win) return Promise.resolve(false);
  return new Promise((resolve) => {
    const id = `confirm-${++confirmationCounter}`;
    const timer = setTimeout(() => resolveConfirmation(id, false), 30_000);
    pendingConfirmations.set(id, { resolve, timer });
    const request: ConfirmRequestState = { id, title, message, confirmLabel, denyLabel };
    bringChromeToFront();
    chromeView?.webContents.send(EVENTS.confirmRequest, request);
  });
}

function resolveConfirmation(id: string, allowed: boolean): boolean {
  const pending = pendingConfirmations.get(id);
  if (!pending) return false;
  clearTimeout(pending.timer);
  pendingConfirmations.delete(id);
  pending.resolve(allowed);
  chromeView?.webContents.send(EVENTS.confirmResolved, { id, allowed });
  if (pendingPermissions.size === 0 && pendingConfirmations.size === 0) {
    attachActiveContent(false);
  }
  return true;
}

function installPermissionHandler(target: Session): void {
  if (permissionSessions.has(target)) return;
  permissionSessions.add(target);

  target.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requestingUrl =
      typeof details?.requestingUrl === 'string' && details.requestingUrl
        ? details.requestingUrl
        : webContents.getURL();
    const origin = permissionOrigin(requestingUrl);
    const key = `${origin}|${permission}`;
    const decision = permissionDecisions.get(key);
    if (decision !== undefined) {
      callback(decision);
      return;
    }
    if (!chromeView || !win) {
      callback(false);
      return;
    }

    const id = `permission-${++permissionCounter}`;
    const timer = setTimeout(() => resolvePermission(id, false), 30_000);
    pendingPermissions.set(id, { callback, key, timer });
    const request: PermissionRequestState = {
      id,
      permission,
      origin,
      requestingUrl,
    };
    bringChromeToFront();
    chromeView.webContents.send(EVENTS.permissionRequest, request);
  });

  target.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    return permissionDecisions.get(`${permissionOrigin(requestingOrigin)}|${permission}`) ?? false;
  });
}

function refreshNavigationState(): void {
  const tab = activeTab();
  if (!tab || tab.loadingErrorPage) return;
  const contents = tab.view.webContents;
  publishState({
    url: displayUrl(contents),
    title: contents.getTitle() || state.title,
    loading: contents.isLoading(),
    canGoBack: contents.navigationHistory.canGoBack(),
    canGoForward: contents.navigationHistory.canGoForward(),
    error: tab.error,
    view: 'page',
  });
}

function publishActiveTabState(tab: TabRuntime): void {
  if (tab.loadingErrorPage) {
    publishState({
      view: 'page',
      url: tab.lastFailedUrl,
      error: tab.error,
      loading: false,
    });
    return;
  }
  const contents = tab.view.webContents;
  publishState({
    view: 'page',
    url: displayUrl(contents),
    title: contents.getTitle() || state.title,
    loading: contents.isLoading(),
    canGoBack: contents.navigationHistory.canGoBack(),
    canGoForward: contents.navigationHistory.canGoForward(),
    error: tab.error,
  });
}

function raiseChildView(view: WebContentsView): void {
  if (!win) return;
  try {
    win.contentView.removeChildView(view);
  } catch {
    // View was not attached.
  }
  win.contentView.addChildView(view);
}

function ensureCaptureView(): WebContentsView | null {
  if (!win) return null;
  if (captureView && !captureView.webContents.isDestroyed()) return captureView;
  const view = new WebContentsView({
    webPreferences: {
      partition: 'persist:ui',
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: false,
    },
  });
  hardenChromeView(view);
  captureView = view;
  captureViewAttached = false;
  void loadUiPage(view.webContents, CAPTURE_PANEL_PAGE).catch((error) => {
    console.warn('[capture-panel] failed to load:', redactText(String(error)));
  });
  return view;
}

function layoutCaptureOverlay(size: { width: number; height: number }): void {
  if (!win) return;
  const rect = computeCaptureOverlay(size, {
    section: activeSection,
    navCollapsed,
    chatOpen: panelState.chatOpen,
    captureOpen: panelState.captureOpen,
  });
  if (!rect) {
    if (captureView && captureViewAttached) {
      try {
        win.contentView.removeChildView(captureView);
      } catch {
        // View was not attached.
      }
      captureViewAttached = false;
    }
    return;
  }
  const view = ensureCaptureView();
  if (!view) return;
  view.setBounds(rect);
  if (!captureViewAttached) {
    win.contentView.addChildView(view);
    captureViewAttached = true;
  }
}

function raiseCaptureOverlay(): void {
  if (!win || !captureView || !captureViewAttached) return;
  raiseChildView(captureView);
}

function layout(): void {
  if (!win || !chromeView) return;
  const [width, height] = win.getContentSize();
  const size = { width, height };
  const homeLayout = computeLayout(size, {
    section: 'home',
    navCollapsed,
    chatOpen: panelState.chatOpen,
    captureOpen: panelState.captureOpen,
  });
  chromeView.setBounds(homeLayout.chrome);
  for (const runtime of tabRuntime.values()) {
    runtime.view.setBounds(homeLayout.content);
  }
  if (activeSection !== 'home') {
    const sectionLayout = computeLayout(size, {
      section: activeSection,
      navCollapsed,
      chatOpen: panelState.chatOpen,
      captureOpen: panelState.captureOpen,
    });
    const runtime = sectionRuntime.get(activeSection);
    runtime?.view.setBounds(sectionLayout.content);
  }
  layoutCaptureOverlay(size);
}

function detachAllContentViews(): void {
  if (!win) return;
  for (const runtime of tabRuntime.values()) {
    try {
      win.contentView.removeChildView(runtime.view);
    } catch {
      // View was not attached.
    }
  }
  for (const runtime of sectionRuntime.values()) {
    try {
      win.contentView.removeChildView(runtime.view);
    } catch {
      // View was not attached.
    }
  }
}

function attachActiveContent(focus = true): void {
  if (!win) return;
  detachAllContentViews();
  if (activeSection === 'home') {
    const tab = activeTab();
    if (tab) win.contentView.addChildView(tab.view);
    layout();
    raiseCaptureOverlay();
    if (focus) tab?.view.webContents.focus();
    return;
  }
  const runtime = sectionRuntime.get(activeSection);
  if (runtime) win.contentView.addChildView(runtime.view);
  layout();
  if (focus) runtime?.view.webContents.focus();
}

function activateTab(id: string, focus = true): boolean {
  const tab = tabById(id);
  if (!tab || !tabModel.activate(id)) return false;
  if (tab.owner === 'user') lastPageTabId = id;
  if (captureService?.isActive() && captureTabId !== null && captureTabId !== tab.id) {
    void captureService.stop();
  }
  if (activeSection !== 'home') {
    activeSection = 'home';
    appPreferences = { ...appPreferences, activeSection };
    persistAppPreferences();
    publishSection();
  }
  attachActiveContent(focus);
  publishActiveTabState(tab);
  broadcastZoom();
  return true;
}

function attachContent(): void {
  const target =
    (lastPageTabId ? tabById(lastPageTabId) : null) ??
    pageTabs().find((tab) => tab.owner === 'user') ??
    activePageTab();
  if (target) activateTab(target.id, false);
}

async function showError(tab: TabRuntime, url: string, error: string): Promise<void> {
  tab.loadingErrorPage = true;
  tab.lastFailedUrl = url;
  tab.error = error;
  if (isActiveTab(tab)) {
    publishState({ view: 'page', url, error, loading: false });
  } else {
    publishTabs();
  }
  try {
    await loadErrorPage(tab.view.webContents, url, error);
  } catch {
    // The error page is best-effort; the failed URL stays in the state.
  }
}

async function navigateTab(tab: TabRuntime, raw: string): Promise<IpcResult> {
  const url = normalizeNavigationUrl(raw);
  if (!url) return { ok: false, error: 'invalid-url' };

  tab.loadingErrorPage = false;
  tab.error = null;
  tab.lastUrl = url;
  if (isActiveTab(tab)) {
    publishState({ view: 'page', url, loading: true, error: null });
  } else {
    publishTabs();
  }
  try {
    await tab.view.webContents.loadURL(url);
    return { ok: true };
  } catch (error) {
    // A failed navigation is often aborted when the error page replaces it.
    // Keep the original error instead of reporting the abort.
    if (tab.loadingErrorPage) return { ok: false, error: 'navigation-failed' };
    const message = String(error);
    tab.error = message;
    if (isActiveTab(tab)) {
      publishState({ error: message, loading: false });
    } else {
      publishTabs();
    }
    return { ok: false, error: message };
  }
}

async function navigate(raw: string): Promise<IpcResult> {
  const tab = activeTab();
  if (!tab) return { ok: false, error: 'no-active-view' };
  if (activeSection !== 'home') {
    const created = await createPageTab(raw, 'user');
    return created.ok ? { ok: true } : { ok: false, error: created.error };
  }
  return navigateTab(tab, raw);
}

function back(): void {
  const tab = activeTab();
  if (!tab) return;
  tab.loadingErrorPage = false;
  const contents = tab.view.webContents;
  if (contents.navigationHistory.canGoBack()) {
    contents.navigationHistory.goBack();
  }
}

function forward(): void {
  const tab = activeTab();
  if (!tab) return;
  tab.loadingErrorPage = false;
  const contents = tab.view.webContents;
  if (contents.navigationHistory.canGoForward()) {
    contents.navigationHistory.goForward();
  }
}

function reload(): void {
  const tab = activeTab();
  if (!tab) return;
  if (tab.loadingErrorPage) {
    const target = tab.lastFailedUrl;
    tab.loadingErrorPage = false;
    if (target) {
      void navigateTab(tab, target);
      return;
    }
  }
  tab.view.webContents.reload();
}

function stop(): void {
  activeContent()?.webContents.stop();
}

function toggleDevTools(): void {
  const contents = activeContent()?.webContents;
  if (!contents) return;
  if (contents.isDevToolsOpened()) {
    contents.closeDevTools();
  } else {
    contents.openDevTools({ mode: 'detach' });
  }
}

function zoomStateOf(contents: WebContents): ZoomState {
  const level = contents.getZoomLevel();
  return { level, percent: Math.round(Math.pow(1.2, level) * 100) };
}

function broadcastZoom(): void {
  const contents = activeContent()?.webContents;
  if (!contents) return;
  chromeView?.webContents.send(EVENTS.zoom, zoomStateOf(contents));
}

function applyZoom(delta: number | null): ZoomState | null {
  const contents = activeContent()?.webContents;
  if (!contents) return null;
  const level =
    delta === null
      ? 0
      : Math.max(-5, Math.min(5, Math.round((contents.getZoomLevel() + delta) * 100) / 100));
  contents.setZoomLevel(level);
  const zoom = zoomStateOf(contents);
  chromeView?.webContents.send(EVENTS.zoom, zoom);
  return zoom;
}

function zoomIn(): void {
  applyZoom(0.5);
}

function zoomOut(): void {
  applyZoom(-0.5);
}

function zoomReset(): void {
  applyZoom(null);
}

function showPageContextMenu(tab: TabRuntime, params: ContextMenuParams): void {
  const contents = tab.view.webContents;
  const template: MenuItemConstructorOptions[] = [];

  if (params.linkURL) {
    template.push(
      {
        label: '在新位置打开链接',
        click: () => void navigateTab(tab, params.linkURL),
      },
      {
        label: '复制链接',
        click: () => clipboard.writeText(params.linkURL),
      },
      { type: 'separator' }
    );
  }

  if (params.srcURL) {
    template.push({
      label: params.mediaType === 'image' ? '保存图片' : '保存媒体',
      click: () => contents.downloadURL(params.srcURL),
    });
  }

  if (params.isEditable) {
    template.push(
      { label: '剪切', click: () => contents.cut() },
      { label: '复制', click: () => contents.copy() },
      { label: '粘贴', click: () => contents.paste() },
      { label: '全选', click: () => contents.selectAll() }
    );
  } else if (params.selectionText) {
    template.push({ label: '复制', click: () => contents.copy() });
  }
  if (template.length > 0) template.push({ type: 'separator' });

  template.push(
    {
      label: '后退',
      enabled: contents.navigationHistory.canGoBack(),
      click: () => contents.navigationHistory.goBack(),
    },
    {
      label: '前进',
      enabled: contents.navigationHistory.canGoForward(),
      click: () => contents.navigationHistory.goForward(),
    },
    { label: '刷新', click: () => contents.reload() },
    { type: 'separator' },
    {
      label: '检查元素',
      click: () => {
        if (!contents.isDevToolsOpened()) contents.openDevTools({ mode: 'detach' });
        contents.inspectElement(params.x, params.y);
      },
    },
    {
      label: '开发者工具',
      click: () => {
        if (contents.isDevToolsOpened()) contents.closeDevTools();
        else contents.openDevTools({ mode: 'detach' });
      },
    }
  );

  Menu.buildFromTemplate(template).popup({ window: win ?? undefined });
}

function focusAddressBar(): void {
  chromeView?.webContents.focus();
  chromeView?.webContents.send(EVENTS.focusAddressBar);
}

function wireShortcuts(view: WebContentsView): void {
  view.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;

    const modifier = process.platform === 'darwin' ? input.meta : input.control;
    if (!modifier) return;

    const key = input.key.toLowerCase();
    if (key === 'l' && !input.shift) {
      event.preventDefault();
      focusAddressBar();
    } else if (key === 'r' && !input.shift) {
      event.preventDefault();
      reload();
    } else if (key === '[') {
      event.preventDefault();
      back();
    } else if (key === ']') {
      event.preventDefault();
      forward();
    } else if (key === 'i' && input.shift) {
      event.preventDefault();
      toggleDevTools();
    } else if (key === 'f' && !input.shift) {
      event.preventDefault();
      chromeView?.webContents.focus();
      chromeView?.webContents.send(EVENTS.focusFind);
    } else if (key === '=' || key === '+') {
      event.preventDefault();
      zoomIn();
    } else if (key === '-') {
      event.preventDefault();
      zoomOut();
    } else if (key === '0') {
      event.preventDefault();
      zoomReset();
    }
  });
}

function wireContentEvents(tab: TabRuntime): void {
  const contents = tab.view.webContents;

  contents.on('did-start-loading', () => {
    if (tab.loadingErrorPage) {
      publishTabs();
      return;
    }
    tab.error = null;
    if (isActiveTab(tab)) {
      publishState({ view: 'page', loading: true, error: null });
    } else {
      publishTabs();
    }
  });

  contents.on('did-stop-loading', () => {
    if (!isActiveTab(tab)) {
      publishTabs();
      return;
    }
    publishState({ loading: false });
    if (!tab.loadingErrorPage) refreshNavigationState();
  });

  contents.on('did-navigate', (_event, url) => {
    tab.lastUrl = url;
    if (tab.loadingErrorPage) {
      publishTabs();
      return;
    }
    if (isActiveTab(tab)) {
      publishState({ url });
      refreshNavigationState();
    } else {
      publishTabs();
    }
  });

  contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (!isMainFrame || tab.loadingErrorPage) return;
    tab.lastUrl = url;
    if (isActiveTab(tab)) {
      publishState({ url });
      refreshNavigationState();
    } else {
      publishTabs();
    }
  });

  contents.on('page-title-updated', (_event, title) => {
    if (isActiveTab(tab)) publishState({ title });
    else publishTabs();
  });

  contents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3 || tab.loadingErrorPage) return;
    void showError(tab, url, `${code} ${description}`);
  });

  contents.on('dom-ready', () => {
    void contents.executeJavaScript(userAgentDataScript(), false).catch(() => undefined);
    void contents
      .executeJavaScript(
        `(() => {
          if (window.__copilotInputProbe) return;
          window.__copilotInputProbe = true;
          window.addEventListener('pointerdown', () => {
            console.log('__copilot_user_input__');
          }, true);
        })()`,
        false
      )
      .catch(() => undefined);
  });

  contents.on('before-input-event', (_event, input) => {
    if (input.type !== 'keyDown') return;
    if (agentRunTargetTabId !== tab.id) return;
    if (agentRunManager?.getActiveRun()?.status !== 'running') return;
    void agentRunManager.requestTakeover(undefined, 'user-input').catch(() => undefined);
  });

  contents.on('console-message', (_event, _level, message) => {
    if (!message.includes('__copilot_user_input__')) return;
    if (agentRunTargetTabId !== tab.id) return;
    if (agentRunManager?.getActiveRun()?.status !== 'running') return;
    void agentRunManager.requestTakeover(undefined, 'user-input').catch(() => undefined);
  });

  contents.on('found-in-page', (_event, result) => {
    if (!isActiveTab(tab)) return;
    chromeView?.webContents.send(EVENTS.findResult, {
      activeTabId: tab.id,
      requestId: result.requestId,
      matches: result.matches,
      activeMatchOrdinal: result.activeMatchOrdinal,
      finalUpdate: result.finalUpdate,
    });
  });

  contents.on('context-menu', (_event, params) => {
    if (!isActiveTab(tab)) return;
    showPageContextMenu(tab, params);
  });

  contents.on('render-process-gone', (_event, details) => {
    if (tab.view.webContents !== contents) return;
    if (details.reason === 'clean-exit') return;
    console.warn(`[tabs] renderer gone (${details.reason}); recovering ${tab.id}`);
    void recoverTab(tab, details.reason);
  });
}

function configureContentView(tab: TabRuntime): void {
  hardenContentView(tab.view, (url) => void navigateTab(tab, url));
  wireContentEvents(tab);
  wireShortcuts(tab.view);
}

async function recoverTab(tab: TabRuntime, reason: string): Promise<void> {
  if (tab.recovering) return;
  tab.recovering = true;

  const wasActive = isActiveTab(tab);
  const target =
    (tab.loadingErrorPage ? tab.lastFailedUrl : tab.lastUrl) ||
    (() => {
      try {
        return tab.view.webContents.getURL();
      } catch {
        return '';
      }
    })();

  try {
    win?.contentView.removeChildView(tab.view);
  } catch {
    // View was not attached.
  }
  try {
    tab.view.webContents.close();
  } catch {
    // Already destroyed.
  }

  const next = new WebContentsView({
    webPreferences: contentWebPreferences(tab.partition),
  });
  tab.view = next;
  tab.error = `renderer-crashed: ${reason}`;
  tab.loadingErrorPage = false;
  configureContentView(tab);

  if (wasActive) {
    attachActiveContent(true);
    const fallbackTarget = target || uiPageUrl(START_PAGE);
    tab.lastUrl = fallbackTarget;
    publishState({
      view: 'page',
      url: fallbackTarget.startsWith('file:') ? '' : fallbackTarget,
      loading: true,
      error: null,
    });
    if (fallbackTarget) void next.webContents.loadURL(fallbackTarget).catch(() => undefined);
  } else {
    layout();
    publishTabs();
    const fallbackTarget = target || uiPageUrl(START_PAGE);
    tab.lastUrl = fallbackTarget;
    if (fallbackTarget) void next.webContents.loadURL(fallbackTarget).catch(() => undefined);
  }

  setTimeout(() => {
    tab.recovering = false;
  }, 1000);
}

function parseAgentStartInput(
  raw: unknown
): { goal: string; targetUrl: string | null } | { error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'invalid-input' };
  }
  const record = raw as Record<string, unknown>;
  const goal = typeof record.goal === 'string' ? record.goal.trim() : '';
  if (goal.length === 0) return { error: 'goal-required' };
  if (goal.length > 2000) return { error: 'goal-too-long' };

  let targetUrl: string | null = null;
  if (typeof record.targetUrl === 'string' && record.targetUrl.trim()) {
    const rawTarget = record.targetUrl.trim();
    if (rawTarget.length > 2048) return { error: 'target-url-too-long' };
    targetUrl = normalizeNavigationUrl(rawTarget);
    if (!targetUrl) return { error: 'invalid-target-url' };
    const url = new URL(targetUrl);
    if (url.username || url.password) return { error: 'invalid-target-url' };
  } else {
    const page = activePageTab();
    const fallback = page?.view.webContents.getURL() || '';
    targetUrl = fallback ? normalizeNavigationUrl(fallback) : null;
  }

  return { goal, targetUrl };
}

function getSessionInfo(): SessionInfo {
  return {
    view: 'page',
    profile: agentProfile,
    sharedPartition: SHARED_PARTITION,
    agentPartition,
  };
}

async function setAgentProfile(profile: AgentProfile): Promise<void> {
  if (captureService?.isActive()) {
    await captureService.stop();
  }

  const previousPartition = agentPartition;
  for (const tab of pageTabs().filter((entry) => entry.owner === 'agent')) {
    await closeTab(tab.id, 'user');
  }
  agentRunTargetTabId = null;

  if (previousPartition !== SHARED_PARTITION) {
    const oldSession = session.fromPartition(previousPartition);
    await oldSession.clearStorageData().catch(() => undefined);
    await oldSession.clearCache().catch(() => undefined);
  }

  agentProfile = profile;
  agentPartition = agentPartitionFor(profile, createIsolatedId());

  if (profile === 'isolated') {
    hardenWebSession(agentPartition);
    applyBrowserIdentity(session.fromPartition(agentPartition));
    installDownloadHandler(session.fromPartition(agentPartition));
    installPermissionHandler(session.fromPartition(agentPartition));
    registerMediaProtocol(session.fromPartition(agentPartition).protocol, () => {
      return backendManager?.getInfo().workspacePath;
    });
  }

  publishTabs();
}

function ensureAgentRunTab(): TabRuntime | null {
  if (agentProfile !== 'isolated') {
    return activePageTab();
  }
  let tab = pageTabs().find(
    (entry) => entry.owner === 'agent' && entry.partition === agentPartition
  );
  if (!tab) {
    tab = createTabRuntime(agentPartition, true, 'agent');
  }
  activateTab(tab.id, true);
  return tab;
}

function createTabRuntime(
  partition: string,
  closable: boolean,
  owner: 'user' | 'agent' = 'user'
): TabRuntime {
  const id = `tab-${createIsolatedId()}`;
  const view = new WebContentsView({
    webPreferences: contentWebPreferences(partition),
  });
  tabModel.add({ id, closable });
  const runtime: TabRuntime = {
    id,
    owner,
    partition,
    view,
    error: null,
    loadingErrorPage: false,
    lastFailedUrl: '',
    lastUrl: '',
    recovering: false,
  };
  tabRuntime.set(id, runtime);
  configureContentView(runtime);
  return runtime;
}

function sectionUrl(section: SectionId): string {
  return uiPageUrl(SECTION_DEFINITIONS[section].localFile ?? 'downloads.html');
}

function configureSectionView(runtime: SectionViewRuntime): void {
  const contents = runtime.view.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event, url) => {
    if (url.startsWith(`file://${UI_DIR}`)) return;
    const dev = uiDevServerUrl();
    if (dev && url.startsWith(dev)) return;
    event.preventDefault();
  });
  contents.on('did-finish-load', () => {
    runtime.loaded = true;
  });
  wireShortcuts(runtime.view);
}

function ensureSectionView(section: SectionId): SectionViewRuntime | null {
  const existing = sectionRuntime.get(section);
  if (existing && !existing.view.webContents.isDestroyed()) return existing;

  const definition = SECTION_DEFINITIONS[section];
  if (!definition.preload) return null;

  const view = new WebContentsView({
    webPreferences: {
      partition: 'persist:ui',
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: definition.contextIsolation,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: false,
    },
  });
  const runtime: SectionViewRuntime = { id: section, view, loaded: false };
  sectionRuntime.set(section, runtime);
  configureSectionView(runtime);
  const targetUrl = sectionUrl(section);
  void view.webContents.loadURL(targetUrl).catch((error) => {
    if (uiDevServerUrl()) void loadDevErrorPage(view.webContents, targetUrl, error);
  });
  return runtime;
}

function activateSection(section: SectionId, focus = true): SectionActionResult {
  if (!isSectionId(section)) return { ok: false, error: 'invalid-section' };
  if (section !== 'home') ensureSectionView(section);

  activeSection = section;
  appPreferences = { ...appPreferences, activeSection: section };
  persistAppPreferences();
  attachActiveContent(focus);
  if (section === 'home') {
    const tab = activeTab();
    if (tab) publishActiveTabState(tab);
  }
  const next = publishSection();
  return { ok: true, section: next };
}

function setNavCollapsed(collapsed: boolean): SectionActionResult {
  navCollapsed = collapsed;
  appPreferences = { ...appPreferences, navCollapsed: collapsed };
  persistAppPreferences();
  layout();
  const next = publishSection();
  return { ok: true, section: next };
}

async function createPageTab(
  rawUrl: string | null,
  owner: 'user' | 'agent' = 'user'
): Promise<TabActionResult> {
  let target: string | null = null;
  if (rawUrl && rawUrl.trim()) {
    target = normalizeNavigationUrl(rawUrl);
    if (!target) return { ok: false, error: 'invalid-url' };
  }

  const tab = createTabRuntime(SHARED_PARTITION, true, owner);
  activateTab(tab.id, true);

  try {
    if (target) await navigateTab(tab, target);
    else await loadUiPage(tab.view.webContents, START_PAGE);
  } catch (error) {
    await showError(tab, target ?? uiPageUrl(START_PAGE), String(error));
  }
  publishTabs();
  return { ok: true, state: tabState(), info: getSessionInfo() };
}

async function confirmUserTabClose(tab: TabRuntime): Promise<boolean> {
  if (!win) return false;
  const title = tab.view.webContents.getTitle() || tab.lastUrl || tab.id;
  return requestConfirmation(
    'AI 请求关闭用户标签',
    `关闭“${title}”？这个标签由你打开；只有明确允许时 AI 才能关闭它。`,
    '关闭标签',
    '保留标签'
  );
}

async function closeTab(
  tabId: string,
  initiator: 'user' | 'agent' = 'user'
): Promise<TabActionResult> {
  const tab = tabById(tabId);
  if (!tab) return { ok: false, error: 'tab-not-found' };
  if (!tabModel.canClose(tabId)) {
    return {
      ok: false,
      error: 'last-tab',
    };
  }
  if (initiator === 'agent' && tab.owner === 'user') {
    const confirmed = await confirmUserTabClose(tab);
    if (!confirmed) return { ok: false, error: 'user-tab-close-denied' };
  }

  const wasActive = isActiveTab(tab);
  if (captureService?.isActive() && (wasActive || captureTabId === tabId)) {
    await captureService.stop();
    captureTabId = null;
  }

  try {
    win?.contentView.removeChildView(tab.view);
  } catch {
    // View was not attached.
  }
  try {
    tab.view.webContents.close();
  } catch {
    // Ignore close failures.
  }

  tabRuntime.delete(tabId);
  const removal = tabModel.remove(tabId);
  if (lastPageTabId === tabId) lastPageTabId = tabModel.firstPageId();

  if (wasActive && removal?.activeId) {
    attachActiveContent(true);
    const next = activeTab();
    if (next) publishActiveTabState(next);
    else publishTabs();
  } else {
    publishTabs();
  }

  return { ok: true, state: tabState(), info: getSessionInfo() };
}

function registerIpc(): void {
  if (ipcRegistered) return;
  ipcRegistered = true;

  const isTrusted = (event: IpcMainInvokeEvent): boolean => {
    if (event.sender === chromeView?.webContents) return true;
    if (event.sender === captureView?.webContents) return true;
    for (const runtime of sectionRuntime.values()) {
      if (!runtime.view.webContents.isDestroyed()) {
        if (event.sender === runtime.view.webContents) return true;
      }
    }
    return false;
  };

  ipcMain.handle(IPC.navigate, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (typeof raw !== 'string') return { ok: false, error: 'invalid-url' };
    return navigate(raw);
  });

  ipcMain.handle(IPC.back, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    back();
    return { ok: true };
  });

  ipcMain.handle(IPC.forward, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    forward();
    return { ok: true };
  });

  ipcMain.handle(IPC.reload, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    reload();
    return { ok: true };
  });

  ipcMain.handle(IPC.stop, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    stop();
    return { ok: true };
  });

  ipcMain.handle(IPC.getState, (event) => {
    if (!isTrusted(event)) return { ...state, error: 'untrusted' };
    return state;
  });

  ipcMain.handle(IPC.openDevTools, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    toggleDevTools();
    return { ok: true };
  });

  ipcMain.handle(IPC.captureStart, async (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const tab = activeTab();
    if (!tab || activeSection !== 'home' || !captureService) {
      return { ok: false, error: 'no-active-page' };
    }
    try {
      await captureService.start(tab.view.webContents, 'page');
      captureTabId = tab.id;
      return { ok: true, state: captureService.getSnapshot() };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.captureStop, async (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    await captureService?.stop();
    captureTabId = null;
    return { ok: true, state: captureService?.getSnapshot() ?? null };
  });

  ipcMain.handle(IPC.captureSetVideoMode, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!isVideoMode(raw)) return { ok: false, error: 'invalid-mode' };
    captureService?.setVideoMode(raw);
    return { ok: true, mode: raw };
  });

  ipcMain.handle(IPC.captureSetGapFill, (event, enabled: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (typeof enabled !== 'boolean') return { ok: false, error: 'invalid-value' };
    captureService?.setGapFill(enabled);
    return { ok: true, enabled };
  });

  ipcMain.handle(IPC.captureGetState, (event) => {
    if (!isTrusted(event)) return null;
    return captureService?.getSnapshot() ?? null;
  });

  ipcMain.handle(IPC.captureScan, async (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const tab = activeTab();
    if (!tab || activeSection !== 'home' || !captureService) {
      return { ok: false, error: 'no-active-page' };
    }
    try {
      return { ok: true, result: await captureService.scan(tab.view.webContents) };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.captureSaveCandidates, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const candidates = sanitizeCandidates(raw);
    if (!candidates) return { ok: false, error: 'invalid-candidates' };
    const tab = activeTab();
    if (!tab || activeSection !== 'home' || !captureService) {
      return { ok: false, error: 'no-active-page' };
    }
    try {
      const result = await captureService.saveSelected(tab.view.webContents, candidates);
      return { ok: true, result };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.backendGetState, (event) => {
    if (!isTrusted(event)) return null;
    return backendManager?.getState() ?? null;
  });

  ipcMain.handle(IPC.backendGetInfo, (event) => {
    if (!isTrusted(event)) return null;
    return backendManager?.getInfo() ?? null;
  });

  ipcMain.handle(IPC.backendRequest, async (event, method: unknown, params: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (typeof method !== 'string' || method.length === 0) {
      return { ok: false, error: 'invalid-method' };
    }
    const requestParams =
      params && typeof params === 'object' && !Array.isArray(params)
        ? (params as Record<string, unknown>)
        : {};
    const result = await backendManager?.client.request(method, requestParams);
    return result ? { ok: true, result } : { ok: false, error: 'backend-unavailable' };
  });

  ipcMain.handle(IPC.backendRestart, async (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    await backendManager?.restart();
    return { ok: true, state: backendManager?.getState() ?? null };
  });

  ipcMain.handle(IPC.openLibrary, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    return activateSection('library');
  });

  ipcMain.handle(IPC.sectionGetState, (event) => {
    if (!isTrusted(event)) return sectionState();
    return sectionState();
  });

  ipcMain.handle(IPC.sectionActivate, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const section =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).section
        : raw;
    if (!isSectionId(section)) return { ok: false, error: 'invalid-section' };
    return activateSection(section);
  });

  ipcMain.handle(IPC.navSetCollapsed, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (typeof raw !== 'boolean') return { ok: false, error: 'invalid-value' };
    return setNavCollapsed(raw);
  });

  ipcMain.handle(IPC.windowGetChrome, (event) => {
    if (!isTrusted(event)) return { fullscreen: false, customTitlebar: false };
    return windowChromeState();
  });

  ipcMain.handle(IPC.windowToggleZoom, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!win) return { ok: false, error: 'window-unavailable' };
    if (win.isFullScreen()) return { ok: false, error: 'fullscreen' };
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return { ok: true };
  });

  ipcMain.handle(IPC.download, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };

    const request = raw as { url?: unknown; filename?: unknown };
    if (typeof request?.url !== 'string') {
      return { ok: false, error: 'invalid-url' };
    }

    const requestedName =
      typeof request.filename === 'string' && request.filename ? request.filename : '';
    if (request.url.startsWith('media://')) {
      const workspace = backendManager?.getInfo().workspacePath;
      if (!workspace) return { ok: false, error: 'backend-unavailable' };
      const media = resolveMediaPath(workspace, request.url);
      if (!media) return { ok: false, error: 'file-not-found' };
      const options = { defaultPath: requestedName || media.downloadName };
      const result = await dialog.showSaveDialog(options);
      if (result.canceled || !result.filePath) return { ok: false, error: 'canceled' };
      await fs.promises.copyFile(media.filePath, result.filePath);
      return { ok: true, path: result.filePath };
    }

    if (!/^https?:/i.test(request.url)) {
      return { ok: false, error: 'invalid-url' };
    }

    const filename = requestedName || 'download';
    const options = { defaultPath: filename };
    const result = await dialog.showSaveDialog(options);

    if (result.canceled || !result.filePath) return { ok: false, error: 'canceled' };

    const response = await net.fetch(request.url);
    if (!response.ok) {
      return { ok: false, error: `download failed (${response.status})` };
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    await fs.promises.writeFile(result.filePath, buffer);
    return { ok: true, path: result.filePath };
  });

  ipcMain.handle(IPC.tabsGetState, (event) => {
    if (!isTrusted(event)) return { tabs: [], activeTabId: null };
    return tabState();
  });

  ipcMain.handle(IPC.tabCreate, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const record =
      raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const rawUrl = record.url;
    if (rawUrl !== undefined && rawUrl !== null && typeof rawUrl !== 'string') {
      return { ok: false, error: 'invalid-url' };
    }
    return createPageTab(typeof rawUrl === 'string' ? rawUrl : null);
  });

  ipcMain.handle(IPC.tabClose, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const tabId = (raw as Record<string, unknown>).tabId;
    if (typeof tabId !== 'string' || !tabId.trim()) {
      return { ok: false, error: 'invalid-tab-id' };
    }
    return closeTab(tabId.trim());
  });

  ipcMain.handle(IPC.tabActivate, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const tabId = (raw as Record<string, unknown>).tabId;
    if (typeof tabId !== 'string' || !tabId.trim()) {
      return { ok: false, error: 'invalid-tab-id' };
    }
    if (!activateTab(tabId.trim(), true)) {
      return { ok: false, error: 'tab-not-found' };
    }
    return { ok: true, state: tabState(), info: getSessionInfo() };
  });

  ipcMain.handle(IPC.downloadsGetState, (event) => {
    if (!isTrusted(event)) return { items: [] };
    return downloadsState();
  });

  ipcMain.handle(IPC.downloadCancel, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const id =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).id
        : null;
    if (typeof id !== 'string') return { ok: false, error: 'invalid-download-id' };
    const item = downloadItems.get(id);
    if (!item) return { ok: false, error: 'download-not-active' };
    item.cancel();
    return { ok: true, state: downloadsState() };
  });

  ipcMain.handle(IPC.downloadOpen, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const id =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).id
        : null;
    if (typeof id !== 'string') return { ok: false, error: 'invalid-download-id' };
    const entry = downloadById(id);
    if (!entry) return { ok: false, error: 'download-not-found' };
    if (!fs.existsSync(entry.savePath)) return { ok: false, error: 'file-missing' };
    const errorText = await shell.openPath(entry.savePath);
    return errorText ? { ok: false, error: errorText } : { ok: true };
  });

  ipcMain.handle(IPC.downloadShow, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const id =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).id
        : null;
    if (typeof id !== 'string') return { ok: false, error: 'invalid-download-id' };
    const entry = downloadById(id);
    if (!entry) return { ok: false, error: 'download-not-found' };
    if (!fs.existsSync(entry.savePath)) return { ok: false, error: 'file-missing' };
    shell.showItemInFolder(entry.savePath);
    return { ok: true };
  });

  ipcMain.handle(IPC.downloadClear, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    for (const [id, item] of downloadStates) {
      if (item.status !== 'progressing') downloadStates.delete(id);
    }
    broadcastDownloads();
    return { ok: true, state: downloadsState() };
  });

  ipcMain.handle(IPC.permissionRespond, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id : '';
    if (!id || typeof record.allowed !== 'boolean') {
      return { ok: false, error: 'invalid-input' };
    }
    return resolvePermission(id, record.allowed)
      ? { ok: true }
      : { ok: false, error: 'permission-not-found' };
  });

  ipcMain.handle(IPC.confirmRespond, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id : '';
    if (!id || typeof record.allowed !== 'boolean') {
      return { ok: false, error: 'invalid-input' };
    }
    return resolveConfirmation(id, record.allowed)
      ? { ok: true }
      : { ok: false, error: 'confirmation-not-found' };
  });

  const findQuery = (raw: unknown): string | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const query = (raw as Record<string, unknown>).query;
    if (typeof query !== 'string') return null;
    return query.slice(0, 500);
  };

  ipcMain.handle(IPC.findStart, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const query = findQuery(raw);
    if (query === null) return { ok: false, error: 'invalid-query' };
    const tab = activeTab();
    if (!tab) return { ok: false, error: 'no-active-view' };
    if (!query) {
      tab.view.webContents.stopFindInPage('clearSelection');
      return { ok: true };
    }
    tab.view.webContents.findInPage(query, { forward: true, findNext: false });
    return { ok: true };
  });

  ipcMain.handle(IPC.findNext, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const query = findQuery(raw);
    if (!query) return { ok: false, error: 'invalid-query' };
    const tab = activeTab();
    if (!tab) return { ok: false, error: 'no-active-view' };
    tab.view.webContents.findInPage(query, { forward: true, findNext: true });
    return { ok: true };
  });

  ipcMain.handle(IPC.findPrevious, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const query = findQuery(raw);
    if (!query) return { ok: false, error: 'invalid-query' };
    const tab = activeTab();
    if (!tab) return { ok: false, error: 'no-active-view' };
    tab.view.webContents.findInPage(query, { forward: false, findNext: true });
    return { ok: true };
  });

  ipcMain.handle(IPC.findStop, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    activeContent()?.webContents.stopFindInPage('clearSelection');
    return { ok: true };
  });

  ipcMain.handle(IPC.zoomGet, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const contents = activeContent()?.webContents;
    if (!contents) return { ok: false, error: 'no-active-view' };
    return { ok: true, zoom: zoomStateOf(contents) };
  });

  ipcMain.handle(IPC.zoomSet, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const delta = (raw as Record<string, unknown>).delta;
    if (typeof delta !== 'number' || !Number.isFinite(delta) || Math.abs(delta) > 10) {
      return { ok: false, error: 'invalid-delta' };
    }
    const zoom = applyZoom(delta);
    return zoom ? { ok: true, zoom } : { ok: false, error: 'no-active-view' };
  });

  ipcMain.handle(IPC.zoomReset, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const zoom = applyZoom(null);
    return zoom ? { ok: true, zoom } : { ok: false, error: 'no-active-view' };
  });

  ipcMain.handle(IPC.viewSwitch, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (raw === 'agent') return { ok: false, error: 'agent-view-removed' };
    if (raw !== 'page') return { ok: false, error: 'invalid-view' };
    attachContent();
    return { ok: true, info: getSessionInfo() };
  });

  ipcMain.handle(IPC.sessionGetInfo, (event) => {
    if (!isTrusted(event)) return null;
    return getSessionInfo();
  });

  ipcMain.handle(IPC.sessionSetProfile, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!isAgentProfile(raw)) return { ok: false, error: 'invalid-profile' };
    if (agentRunManager?.getBlockingRun()) return { ok: false, error: 'run-active' };
    await setAgentProfile(raw);
    return { ok: true, info: getSessionInfo() };
  });

  ipcMain.handle(IPC.clearSiteData, async (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    try {
      const shared = session.fromPartition(SHARED_PARTITION);
      await shared.clearStorageData();
      await shared.clearCache();
      permissionDecisions.clear();
      for (const tab of pageTabs()) tab.view.webContents.reload();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.appSetPanelState, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    if (record.panel !== 'chat' && record.panel !== 'capture') {
      return { ok: false, error: 'invalid-panel' };
    }
    if (typeof record.open !== 'boolean') return { ok: false, error: 'invalid-value' };
    try {
      return {
        ok: true,
        panels: setPanelOpen(record.panel, record.open),
        preferences: appPreferences,
      };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.appGetPreferences, (event) => {
    if (!isTrusted(event)) return { launchAtLogin: false, chatOpen: true, captureOpen: false };
    return appPreferences;
  });

  ipcMain.handle(IPC.appSetLaunchAtLogin, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const enabled = (raw as Record<string, unknown>).enabled;
    if (typeof enabled !== 'boolean') return { ok: false, error: 'invalid-value' };
    try {
      return { ok: true, preferences: setLaunchAtLogin(enabled) };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.agentCheckProvider, async (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentProviderSettings) {
      return { ok: false, error: 'provider-not-configured' };
    }
    const provider = await checkOllamaProvider();
    return provider ? { ok: true, provider } : { ok: false, error: 'provider-unavailable' };
  });

  ipcMain.handle(IPC.copilotGetState, (event) => {
    if (!isTrusted(event)) {
      return {
        ...copilotState(),
        available: false,
      };
    }
    return copilotState();
  });

  ipcMain.handle(IPC.copilotSend, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!chatService) return { ok: false, error: 'chat-unavailable' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const content = typeof record.content === 'string' ? record.content.trim() : '';
    if (!content) return { ok: false, error: 'message-required' };
    if (content.length > 20_000) return { ok: false, error: 'message-too-long' };
    try {
      await chatService.send(content);
      broadcastCopilot();
      return { ok: true, state: copilotState() };
    } catch (error) {
      return { ok: false, error: String(error), state: copilotState() };
    }
  });

  ipcMain.handle(IPC.copilotControl, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const action = (raw as Record<string, unknown>).action;
    const actions: CopilotAction[] = ['pause', 'resume', 'stop', 'takeover'];
    if (!actions.includes(action as CopilotAction)) {
      return { ok: false, error: 'invalid-action' };
    }
    if (action === 'stop' && chatService?.isBusy()) {
      const cancelled = chatService.cancel();
      broadcastCopilot();
      return cancelled
        ? { ok: true, state: copilotState() }
        : { ok: false, error: 'chat-not-active', state: copilotState() };
    }
    return { ok: false, error: 'execution-disabled', state: copilotState() };
  });

  ipcMain.handle(IPC.agentGetState, (event) => {
    if (!isTrusted(event) || !agentRunManager) {
      return {
        available: false,
        activeRun: null,
        currentRun: null,
        runs: [],
        provider: agentProviderStatus,
      };
    }
    const activeRun = agentRunManager.getActiveRun();
    const runs = agentRunManager.listRuns({ limit: 10 });
    return {
      available: true,
      activeRun,
      currentRun: activeRun ?? runs[0] ?? null,
      runs,
      provider: agentProviderStatus,
    };
  });

  ipcMain.handle(IPC.agentStart, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentRunManager) return { ok: false, error: 'agent-unavailable' };

    const parsed = parseAgentStartInput(raw);
    if ('error' in parsed) return { ok: false, error: parsed.error };

    const targetTab = ensureAgentRunTab();
    if (!targetTab) return { ok: false, error: 'no-page-tab' };
    if (parsed.targetUrl) {
      const navigation = await navigateTab(targetTab, parsed.targetUrl);
      if (!navigation.ok) return { ok: false, error: navigation.error ?? 'navigation-failed' };
    }
    agentRunTargetTabId = targetTab.id;

    try {
      const run = await agentRunManager.start({
        goal: parsed.goal,
        targetUrl: parsed.targetUrl,
        profile: agentProfile,
      });
      return { ok: true, run };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  const handleAgentControl = async (
    event: IpcMainInvokeEvent,
    raw: unknown,
    action: (id?: string) => Promise<unknown>
  ) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentRunManager) return { ok: false, error: 'agent-unavailable' };
    const id = typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
    try {
      return { ok: true, run: await action(id) };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  };

  ipcMain.handle(IPC.agentPause, (event, raw: unknown) =>
    handleAgentControl(event, raw, (id) => agentRunManager!.pause(id))
  );

  ipcMain.handle(IPC.agentResume, (event, raw: unknown) =>
    handleAgentControl(event, raw, (id) => agentRunManager!.resume(id))
  );

  ipcMain.handle(IPC.agentStop, (event, raw: unknown) =>
    handleAgentControl(event, raw, (id) => agentRunManager!.stop(id))
  );

  ipcMain.handle(IPC.agentTakeover, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentRunManager) return { ok: false, error: 'agent-unavailable' };
    const id = typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
    try {
      const run = await agentRunManager.requestTakeover(id);
      const target = agentRunTargetTabId ? tabById(agentRunTargetTabId) : activePageTab();
      if (target) activateTab(target.id, true);
      target?.view.webContents.focus();
      return { ok: true, run };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.agentGetEvents, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentRunManager) return { ok: false, error: 'agent-unavailable' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const runId = typeof record.runId === 'string' ? record.runId.trim() : '';
    if (!runId) return { ok: false, error: 'run-id-required' };
    const limit = typeof record.limit === 'number' ? record.limit : 100;
    try {
      return { ok: true, events: agentRunManager.listEvents(runId, { limit }) };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.agentListRuns, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentRunManager) return { ok: false, error: 'agent-unavailable' };
    const record =
      raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
    const limit = typeof record.limit === 'number' ? record.limit : 50;
    try {
      return {
        ok: true,
        runs: agentRunManager.listRuns({ limit }),
        activeRunId: agentRunManager.getActiveRun()?.id ?? null,
      };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.agentGetRunDetail, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentRunManager) return { ok: false, error: 'agent-unavailable' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const runId = typeof record.runId === 'string' ? record.runId.trim() : '';
    if (!runId) return { ok: false, error: 'run-id-required' };
    try {
      const run = agentRunManager.getRun(runId);
      if (!run) return { ok: false, error: 'run-not-found' };
      return {
        ok: true,
        detail: {
          run,
          steps: agentRunManager.listSteps(runId, { limit: 200 }),
          events: agentRunManager.listEvents(runId, { limit: 200 }),
        },
      };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });
}

async function createWindow(): Promise<void> {
  win = new BaseWindow({
    width: 1280,
    height: 860,
    title: 'Capture Browser',
    backgroundColor: '#181818',
    ...(CUSTOM_TITLEBAR
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 16, y: 16 },
        }
      : {}),
  });

  chromeView = new WebContentsView({
    webPreferences: {
      partition: 'persist:ui',
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: false,
    },
  });
  win.contentView.addChildView(chromeView);
  chromeView.webContents.on('did-finish-load', broadcastWindowChrome);
  installDownloadHandler(session.fromPartition(SHARED_PARTITION));
  installPermissionHandler(session.fromPartition(SHARED_PARTITION));

  const restored = loadBrowserSession();
  const firstPage = createTabRuntime(SHARED_PARTITION, true);
  lastPageTabId = firstPage.id;

  agentProfile = 'shared';
  agentPartition = SHARED_PARTITION;

  const restoredPages = [firstPage];
  const restoredUrls =
    restored && uiDevServerUrl() === null
      ? restored.pages.filter((url) => !isUiDevUrl(url))
      : (restored?.pages ?? []);
  if (restored) {
    for (const url of restoredUrls.slice(1)) {
      const tab = createTabRuntime(SHARED_PARTITION, true);
      restoredPages.push(tab);
      void tab.view.webContents.loadURL(url).catch(() => undefined);
    }
  }
  const restoredActivePage =
    restoredPages[Math.min(restoredPages.length - 1, restored?.activePageIndex ?? 0)] ?? firstPage;
  lastPageTabId = restoredActivePage.id;

  hardenChromeView(chromeView);

  const userData = app.getPath('userData');
  const sink = backendManager
    ? new VfsCaptureSink(backendManager.client)
    : new FileCaptureSink(path.join(userData, 'captures'));
  captureService = new CaptureService({
    sink,
    muxer: new FfmpegMuxer(path.join(userData, 'capture-temp')),
    onState: (snapshot) => {
      if (snapshot.status !== 'active') captureTabId = null;
      broadcastToUi(EVENTS.captureState, snapshot);
    },
  });

  registerIpc();
  installApplicationMenu({
    focusAddressBar,
    back,
    forward,
    reload,
    stop,
    toggleDevTools,
    zoomIn,
    zoomOut,
    zoomReset,
  });

  attachActiveContent(false);

  win.on('resize', layout);
  win.on('enter-full-screen', broadcastWindowChrome);
  win.on('leave-full-screen', broadcastWindowChrome);
  win.on('close', () => {
    saveBrowserSessionNow();
  });
  win.on('closed', () => {
    void captureService?.stop();
    captureService = null;
    for (const pending of pendingPermissions.values()) {
      clearTimeout(pending.timer);
      pending.callback(false);
    }
    pendingPermissions.clear();
    for (const pending of pendingConfirmations.values()) {
      clearTimeout(pending.timer);
      pending.resolve(false);
    }
    pendingConfirmations.clear();
    permissionDecisions.clear();
    if (captureView && !captureView.webContents.isDestroyed()) {
      captureView.webContents.close();
    }
    captureView = null;
    captureViewAttached = false;
    win = null;
    chromeView = null;
    tabRuntime.clear();
  });

  await loadUiPage(chromeView.webContents, RENDERER_PAGE);
  if (restoredUrls[0]) {
    await firstPage.view.webContents.loadURL(restoredUrls[0]).catch(() => undefined);
  } else {
    await loadUiPage(firstPage.view.webContents, START_PAGE);
  }

  if (activeSection !== 'home') {
    ensureSectionView(activeSection);
    attachActiveContent(false);
  } else if (restoredActivePage.id !== firstPage.id) {
    activateTab(restoredActivePage.id, false);
  } else {
    attachActiveContent(false);
  }

  const active = activeTab() ?? firstPage;
  publishActiveTabState(active);
  sessionReady = true;
  publishTabs();
  publishSection();
}

function openAgentRunStore(): AgentRunStore | null {
  try {
    const store = new AgentRunStore({
      databasePath: path.join(app.getPath('userData'), 'agent-runs.db'),
      Database: loadElectronDatabaseConstructor(),
    });
    const interrupted = store.recoverInterruptedRuns();
    if (interrupted > 0) {
      console.warn(`[agent] marked ${interrupted} interrupted run(s) for review`);
    }
    return store;
  } catch (error) {
    console.error('[agent] run store unavailable:', error);
    return null;
  }
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    win?.focus();
  });

  void app.whenReady().then(async () => {
    appPreferences = loadAppPreferences();
    activeSection = appPreferences.activeSection;
    navCollapsed = appPreferences.navCollapsed;
    panelState = {
      chatOpen: appPreferences.chatOpen,
      captureOpen: appPreferences.captureOpen,
    };
    applyLoginItem();
    agentRunStore = openAgentRunStore();
    if (agentRunStore) {
      agentRunManager = new AgentRunManager({
        store: agentRunStore,
        onEvent: (event) => {
          broadcastToUi(EVENTS.agentEvent, event);
          if (isTerminalRunStatus(event.run.status)) agentRunTargetTabId = null;
          dockIndicator?.update(agentRunManager?.getActiveRun() ?? null);
          updateTrayMenu();
        },
      });
      dockIndicator = new AgentDockIndicator(createDockAdapter());
      dockIndicator.update(agentRunManager.getActiveRun());

      chatStore = new ChatStore(agentRunStore);

      const getBrowserPage = (tabId?: string | null) => {
        const tab = resolveToolTab(tabId);
        return tab ? createWebContentsBrowserPage(tab.view.webContents) : null;
      };
      const getMediaPage = (tabId?: string | null) => {
        const tab = resolveToolTab(tabId);
        return tab ? createWebContentsMediaPage(tab.view.webContents) : null;
      };
      const saveAgentCandidates = async (candidates: MediaCandidate[], tabId?: string | null) => {
        const tab = resolveToolTab(tabId);
        if (!tab) throw new Error('No matching page tab is available');
        if (!captureService) throw new Error('Capture service is unavailable');
        return captureService.saveSelected(tab.view.webContents, candidates);
      };

      const policyStore = new AgentPolicyStore({
        policyPath: path.join(app.getPath('userData'), 'agent-policy.json'),
      });
      let policy: AgentPolicy;
      try {
        policy = new AgentPolicy(policyStore.ensureDefault());
      } catch (error) {
        console.warn('[agent] policy config invalid; using defaults:', redactText(String(error)));
        policy = new AgentPolicy(DEFAULT_AGENT_POLICY_SETTINGS);
      }

      const pageFailures = new PageFailureTracker({ maxFailures: 3 });

      const navigateAgent = async (rawUrl: string): Promise<void> => {
        const tab = activePageTab();
        if (!tab) throw new Error('No page tab is available');
        const checked = policy.assertNavigation(rawUrl);
        await policy.pace(checked.domain);
        await retryWithBackoff(() => tab.view.webContents.loadURL(checked.url), {
          attempts: 2,
          baseDelayMs: 300,
          isRetryable: isTransientNavigationError,
        });
      };

      const browserTools = createBrowserTools({
        getPage: getBrowserPage,
        policy,
        failureTracker: pageFailures,
        navigateAttempts: 2,
        retryBaseDelayMs: 300,
      });
      const mediaTools = createMediaTools({
        getPage: getMediaPage,
        saveCandidates: saveAgentCandidates,
        policy,
        library: () => backendManager?.client ?? null,
        onSaved: (runId, counts) => {
          try {
            agentRunManager?.incrementCounts(runId, {
              savedCount: counts.saved,
              skippedCount: counts.skipped,
              failedCount: counts.failed,
            });
          } catch {
            // Run counters are best-effort; the media is already saved.
          }
        },
      });
      const tabTools = createTabTools({
        listTabs: () => pageTabs().map(tabToolInfo),
        openTab: async (rawUrl) => {
          const checked = policy.assertNavigation(rawUrl);
          await policy.pace(checked.domain);
          const tab = createTabRuntime(SHARED_PARTITION, true, 'agent');
          activateTab(tab.id, true);
          const result = await navigateTab(tab, checked.url);
          if (!result.ok) throw new Error(result.error ?? 'navigation-failed');
          return tabToolInfo(tab);
        },
        activateTab: async (tabId) => {
          const tab = resolveToolTab(tabId);
          if (!tab) throw new Error(`Tab ${tabId} is not available`);
          activateTab(tab.id, true);
          return tabToolInfo(tab);
        },
        closeTab: async (tabId) => {
          const result = await closeTab(tabId, 'agent');
          return result.ok
            ? { closed: true }
            : { closed: false, reason: result.error ?? 'tab-close-failed' };
        },
      });
      const toolManifests = [
        ...DEFAULT_PI_TOOLS,
        ...browserTools.manifests,
        ...tabTools.manifests,
        ...mediaTools.manifests,
      ];
      const toolHandlers = {
        ...browserTools.handlers,
        ...tabTools.handlers,
        ...mediaTools.handlers,
      };

      const providerStore = new AgentProviderConfigStore({
        configPath: path.join(app.getPath('userData'), 'agent-provider.json'),
        defaultModel: process.env.PI_AGENT_MODEL || DEFAULT_PI_AGENT_MODEL,
      });
      let settings: AgentProviderSettings | null = null;
      let resolved: ResolvedAgentProvider | null = null;
      try {
        settings = providerStore.ensureDefault();
        agentProviderSettings = settings;
        resolved = providerStore.resolve(settings);
      } catch (error) {
        console.warn('[agent] provider unavailable:', redactText(String(error)));
        setAgentProviderStatus({
          activeProvider: 'rule',
          modelId: settings?.ollama.modelId ?? settings?.cloud?.modelId ?? null,
          baseUrl: settings?.ollama.baseUrl ?? settings?.cloud?.baseUrl ?? null,
          ollamaAvailable: null,
          degraded: true,
          reason: 'Provider 配置无效',
          checkedAt: Date.now(),
        });
      }

      let apiKey: string | null = null;
      if (resolved) {
        if (resolved.isCloud) {
          try {
            apiKey = readProviderSecret(resolved.provider.id);
          } catch (error) {
            console.warn('[agent] cloud credential unavailable:', redactText(String(error)));
          }
          if (!apiKey) {
            console.warn(
              '[agent] cloud provider selected without a Keychain key; using rule fallback'
            );
            setAgentProviderStatus({
              activeProvider: 'rule',
              modelId: resolved.modelId,
              baseUrl: resolved.provider.baseUrl,
              ollamaAvailable: null,
              degraded: true,
              reason: '云端密钥缺失',
              checkedAt: Date.now(),
            });
            resolved = null;
          }
        } else {
          const available = await isOllamaModelAvailable({
            baseUrl: resolved.provider.baseUrl,
            modelId: resolved.modelId,
          });
          if (!available) {
            console.warn('[agent] Ollama model is unavailable; using rule fallback');
            setAgentProviderStatus({
              activeProvider: 'rule',
              modelId: resolved.modelId,
              baseUrl: resolved.provider.baseUrl,
              ollamaAvailable: false,
              degraded: true,
              reason: 'Ollama 模型不可用',
              checkedAt: Date.now(),
            });
            resolved = null;
          } else {
            apiKey = 'ollama';
          }
        }
      }

      const ruleDriver = new RuleBasedAgentDriver({
        manager: agentRunManager,
        getPage: getMediaPage,
        saveCandidates: saveAgentCandidates,
        navigate: navigateAgent,
        isCandidateAllowed: (candidate) => {
          const urls = [candidate.url, candidate.posterUrl].filter((url): url is string =>
            Boolean(url)
          );
          return urls.length > 0 && urls.every((url) => policy.isMediaUrlAllowed(url));
        },
        isPageAllowed: (url) => policy.isMediaUrlAllowed(url),
        maxCandidates: 5,
      });

      if (resolved) {
        agentUsingFallback = false;
        setAgentProviderStatus({
          activeProvider: resolved.isCloud ? 'cloud' : 'ollama',
          modelId: resolved.modelId,
          baseUrl: resolved.provider.baseUrl,
          ollamaAvailable: resolved.isCloud ? null : true,
          degraded: false,
          reason: null,
          checkedAt: Date.now(),
        });
        agentHost = new PiAgentHost({
          manager: agentRunManager,
          createTransport: createElectronPiWorkerTransport,
          workerPath: path.join(__dirname, '..', 'pi-worker', 'agent-worker.mjs'),
          agentDir: path.join(app.getPath('userData'), 'agent'),
          provider: resolved.provider,
          modelId: resolved.modelId,
          systemPrompt: buildCaptureAgentPrompt(resolved.extraInstructions),
          env: apiKey ? { [resolved.apiKeyEnv]: apiKey } : undefined,
          tools: toolManifests,
          toolHandlers,
          toolGuard: (toolName) => policy.assertToolAllowed(toolName),
        });
        if (chatStore) {
          chatService = new PiChatService({
            chat: chatStore,
            createTransport: createElectronPiWorkerTransport,
            workerPath: path.join(__dirname, '..', 'pi-worker', 'agent-worker.mjs'),
            agentDir: path.join(app.getPath('userData'), 'agent', 'chat'),
            provider: resolved.provider,
            modelId: resolved.modelId,
            env: apiKey ? { [resolved.apiKeyEnv]: apiKey } : undefined,
            onDelta: (delta) => broadcastToUi(EVENTS.copilotDelta, delta),
            onThinkingDelta: (delta) => broadcastToUi(EVENTS.copilotThinkingDelta, delta),
            onUpdate: () => broadcastCopilot(),
          });
          broadcastCopilot();
        }
        const fallbackDriver = new FallbackAgentDriver({
          primary: agentHost,
          fallback: ruleDriver,
          onFallback: (error, run) => {
            agentUsingFallback = true;
            console.warn(
              `[agent] Pi unavailable for ${run.id}; using rule fallback: ${redactText(String(error))}`
            );
            setAgentProviderStatus({
              activeProvider: 'rule',
              modelId: resolved.modelId,
              baseUrl: resolved.provider.baseUrl,
              ollamaAvailable: resolved.isCloud ? null : false,
              degraded: true,
              reason: `Pi 启动失败：${redactText(String(error))}`,
              checkedAt: Date.now(),
            });
          },
        });
        agentRunManager.setDriver(fallbackDriver);
        console.info(`[agent] provider=${resolved.provider.id} model=${resolved.modelId}`);
      } else {
        agentUsingFallback = true;
        if (!agentProviderStatus) {
          const configuredOllama = settings?.activeProvider === 'ollama';
          setAgentProviderStatus({
            activeProvider: 'rule',
            modelId: configuredOllama
              ? (settings?.ollama.modelId ?? null)
              : (settings?.cloud?.modelId ?? null),
            baseUrl: configuredOllama
              ? (settings?.ollama.baseUrl ?? null)
              : (settings?.cloud?.baseUrl ?? null),
            ollamaAvailable: configuredOllama ? false : null,
            degraded: true,
            reason: '没有可用的 Agent 模型',
            checkedAt: Date.now(),
          });
        }
        agentRunManager.setDriver(ruleDriver);
        console.info('[agent] using rule-based fallback');
      }

      if (settings?.activeProvider === 'ollama') {
        ollamaCheckTimer = setInterval(() => {
          void checkOllamaProvider();
        }, 60_000);
        ollamaCheckTimer.unref?.();
      }

      signInMonitor = new SignInMonitor({
        getPage: () => {
          const tab = agentRunTargetTabId ? tabById(agentRunTargetTabId) : activePageTab();
          return tab ? createWebContentsSignInPage(tab.view.webContents) : null;
        },
        getActiveRun: () => agentRunManager?.getActiveRun() ?? null,
        onTakeover: async (run, detection) => {
          if (!agentRunManager) return;
          await agentRunManager.requestTakeover(
            run.id,
            detection.kind === 'verification' ? 'verification-required' : 'sign-in-required'
          );
          const tab = agentRunTargetTabId ? tabById(agentRunTargetTabId) : activePageTab();
          if (tab) {
            activateTab(tab.id, true);
            tab.view.webContents.focus();
          }
          console.info(
            `[agent] takeover requested (${detection.kind}); signals=${detection.signals.join(',')}`
          );
        },
        onError: (error) => {
          console.warn('[agent] sign-in monitor:', redactText(String(error)));
        },
      });
      signInMonitor.start();
    }
    hardenWebSession('persist:web');
    applyBrowserIdentity(session.fromPartition('persist:web'));
    backendManager = new BackendManager({
      wsPort: BACKEND_WS_PORT,
      httpPort: BACKEND_HTTP_PORT,
      onState: (state) => broadcastToUi(EVENTS.backendState, state),
      onEvent: (event) => broadcastToUi(EVENTS.backendEvent, event),
    });
    backendManager.start();

    const mediaWorkspace = () => backendManager?.getInfo().workspacePath;
    registerMediaProtocol(session.fromPartition('persist:ui').protocol, mediaWorkspace);
    registerMediaProtocol(session.fromPartition(SHARED_PARTITION).protocol, mediaWorkspace);

    await createWindow();
    setupTray();
    setupAutoUpdates();
  });
}

app.on('activate', () => {
  if (!win) void createWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('will-quit', () => {
  if (ollamaCheckTimer) {
    clearInterval(ollamaCheckTimer);
    ollamaCheckTimer = null;
  }
  if (sessionSaveTimer) {
    clearTimeout(sessionSaveTimer);
    sessionSaveTimer = null;
  }
  saveBrowserSessionNow();
  sessionReady = false;
  stopAutoUpdates();
  tray?.destroy();
  tray = null;
  dockIndicator?.dispose();
  dockIndicator = null;
  signInMonitor?.dispose();
  signInMonitor = null;
  agentHost?.dispose();
  agentHost = null;
  agentRunManager?.dispose();
  agentRunManager = null;
  agentRunStore?.close();
  agentRunStore = null;
});

app.on('before-quit', (event) => {
  if (quitting || !backendManager) return;

  quitting = true;
  event.preventDefault();
  const manager = backendManager;
  backendManager = null;

  void (async () => {
    if (captureService) {
      await captureService.stop().catch(() => undefined);
    }
    await manager.stop();
    app.quit();
  })();
});
