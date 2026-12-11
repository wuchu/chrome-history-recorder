import {
  app,
  BaseWindow,
  View,
  WebContentsView,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  net,
  nativeImage,
  nativeTheme,
  protocol,
  screen,
  session,
  shell,
  Tray,
} from 'electron';
import type {
  ContextMenuParams,
  IpcMainInvokeEvent,
  MenuItemConstructorOptions,
  NativeImage,
  Session,
  WebContents,
} from 'electron';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import {
  computeCapturePanel,
  computeLayout,
  computeOmniboxOverlayRect,
  OMNIBOX_MAX_ROWS,
  resolveChatDock,
  type SectionId,
} from './window/layout';
import { computeGlassRegions } from './window/glass-regions';
import {
  createGlassController,
  glassTint,
  probeGlassSupport,
  resolveGlassState,
  type GlassRegionController,
} from './window/glass';
import {
  loadWindowState,
  resolveWindowBounds,
  saveWindowState,
  type WindowBounds,
  type WindowState,
} from './window/window-state';
import {
  EVENTS,
  IPC,
  isSearchEngineId,
  isVideoMode,
  normalizeNavigationUrl,
  sanitizeCandidates,
  sanitizeLibraryToolbarCommand,
  sanitizeLibraryToolbarState,
  type AgentConfigResult,
  type AgentConfigSnapshot,
  type AgentProviderDraft,
  type AgentProviderStatus,
  type AgentProviderSummary,
  type AgentProviderTestResult,
  type AgentProviderUnavailableReason,
  type AgentWorkspacePickResult,
  type AppPreferences,
  type AutomationEventPayload,
  type AutomationTask,
  type BrowserTabState,
  type ChatPermissionMode,
  type ChatSelection,
  type ConfirmRequestState,
  type CopilotAction,
  type CopilotModelOption,
  type CopilotState,
  type GlassBackend,
  type GlassState,
  type LibraryToolbarState,
  type OmniboxRect,
  type OmniboxResults,
  type OmniboxSuggestion,
  type PanelState,
  type IpcResult,
  type NavigationState,
  type PermissionRequestState,
  type SectionActionResult,
  type SectionState,
  type SessionInfo,
  type TabActionResult,
  type TabsState,
  type ThemeMode,
  type ToolCatalogSnapshot,
  type SkillCatalog,
  type ZoomState,
  type WindowChromeState,
} from './ipc/contract';
import { isChatSenderTrusted } from './ipc/sender-gate';
import { BrowserTabModel, canCloseTab } from './browser/tab-model';
import {
  isHttpUrl,
  isValidSearchTemplate,
  resolveOmniboxInput,
  type OmniboxTarget,
} from './browser/omnibox';
import { rankOmniboxSuggestions, type OmniboxTabCandidate } from './browser/omnibox-suggestions';
import { HistoryStore, type HistoryEntry } from './browser/history-store';
import {
  DEFAULT_SEARCH_ENGINE,
  normalizeSearchEngine,
  searchTemplateFor,
} from './browser/search-engines';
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
import { CaptureManager } from './capture/capture-manager';
import { FileCaptureSink, VfsCaptureSink } from './capture/sink';
import { FfmpegMuxer } from './capture/mux';
import { createLocalCaptureTarget } from './capture/local-target';
import type { CaptureTarget } from './capture/target';
import { BackendManager } from './backend';
import { AgentRunStore } from './agent/run-store';
import { AgentRunManager } from './agent/run-manager';
import { isTerminalRunStatus } from './agent/types';
import { parseProviderSavePayload } from './agent/providers/draft';
import { ChatStore } from './copilot/chat-store';
import { CopilotManager } from './copilot/copilot-manager';
import { CopilotApprovalBroker, parseApprovalResolution } from './copilot/copilot-approval-broker';
import { AutomationTaskStore } from './automation/task-store';
import { AutomationService } from './automation/service';
import { AutomationScheduler } from './automation/scheduler';
import { createAutomationIpcHandlers } from './automation/ipc';
import { automationToolApproval } from './automation/approval';
import { AUTOMATION_SEED_VERSION, ensureDefaultMediaAutomations } from './automation/defaults';
import {
  AGENT_TOOL_SURFACE_NAMES,
  filterEnabledTools,
  PRESET_TOOL_NAMES,
} from './agent/tools/catalog';
import { createToolCatalogIpcHandlers } from './tool-catalog/ipc';
import { loadElectronDatabaseConstructor } from './agent/native';
import { PiAgentHost } from './agent/pi/host';
import { createElectronPiWorkerTransport } from './agent/pi/electron-transport';
import { buildCaptureAgentPrompt, buildCopilotPrompt } from './agent/pi/prompt';
import { DEFAULT_PI_TOOLS } from './agent/pi/tools';
import {
  AgentProviderConfigStore,
  DEFAULT_CLOUD_CONSENT_SCOPE,
  DEFAULT_PI_AGENT_MODEL,
  PI_PROVIDER_API_KEY_ENV,
  isLocalBaseUrl,
  providerRequiresConsent,
  type AgentProvider,
  type AgentProviderSettings,
  type ChatPersonality,
} from './agent/providers/config';
import { appearsVisionModel, resolveTaskVisionTarget } from './agent/providers/vision';
import {
  deleteProviderSecret,
  readProviderSecret,
  writeProviderSecret,
} from './agent/providers/keychain';
import { isOllamaModelAvailable } from './agent/providers/ollama';
import {
  createWorkspaceTools,
  loadWorkspaceContext,
  resolveWorkspaceDir,
  defaultWorkspaceDir,
  READ_ONLY_WORKSPACE_TOOL_MANIFESTS,
} from './agent/workspace';
import { loadWorkspaceSkills, type WorkspaceSkill } from './agent/skills';
import {
  filterEnabledSkills,
  listSkillCatalog,
  sanitizeDisabledSkillNames,
} from './skills/manager';
import { createSkillsIpcHandlers } from './skills/ipc';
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
import { createMediaTools, PROCESS_MEDIA_TOOL_MANIFEST } from './agent/tools/media-tools';
import { createWebContentsMediaPage } from './agent/tools/web-contents-media-page';
import { createWebContentsSignInPage } from './agent/tools/web-contents-signin-page';
import type { MediaCandidate, VideoMode } from './capture/types';
import { redactText } from './diagnostics/redact';
import { createMainCrashGuard } from './diagnostics/crash-guard';
import {
  getCrashLogsDir,
  initCrashLogger,
  recentCrashRecords,
  recordCrash,
} from './diagnostics/crash-runtime';
import { buildDiagnosticsReport } from './diagnostics/diagnostics-report';
import {
  contentWebPreferences,
  hardenChromeView,
  hardenContentView,
  hardenWebSession,
} from './security';
import { ChatWindowHost, type ChatPresentation } from './chat-host/chat-window';
import { windowOrderBackend } from './window/window-order';
import { installApplicationMenu } from './menu';
import { getNativeLocale, nt, setNativeLocale } from './native-i18n';
import { localeFromHost, type MessageKey } from 'i18n';
import { prepareDesktopUserData, resolveDesktopProfile } from './profile';

const DESKTOP_PROFILE = resolveDesktopProfile({ env: process.env, isPackaged: app.isPackaged });
// Propagate the resolved profile to every later consumer in this process and
// to spawned children. A packaged host may open production data.
process.env.BMR_PROFILE = DESKTOP_PROFILE.profile;
process.env.BMR_HOME = DESKTOP_PROFILE.dataHomePath;
process.env.BMR_ALLOW_REAL_DATA = '1';
prepareDesktopUserData(DESKTOP_PROFILE);
app.setName(DESKTOP_PROFILE.appName);
app.setPath('userData', DESKTOP_PROFILE.paths.userDataPath);

initCrashLogger(DESKTOP_PROFILE.paths.userDataPath);
const crashGuard = createMainCrashGuard();
process.on('uncaughtException', (error) => crashGuard.handle('uncaughtException', error));
process.on('unhandledRejection', (reason) => crashGuard.handle('unhandledRejection', reason));
app.on('before-quit', () => crashGuard.setPhase('quitting'));

const APP_DISPLAY_NAME = DESKTOP_PROFILE.appName;

const APP_ROOT = path.join(__dirname, '..');
const UI_DIR = path.join(APP_ROOT, 'renderer', 'ui');
const UI_PAGES_DIR = path.join(UI_DIR, 'pages');
const RENDERER_PAGE = 'index.html';
const CAPTURE_PANEL_PAGE = 'capture.html';
const OMNIBOX_PAGE = 'omnibox.html';
const CHAT_PAGE = 'chat.html';
const START_PAGE = 'static/start.html';
const ERROR_PAGE = 'static/error.html';
const BACKEND_WS_PORT = backendPort('CAPTURE_BACKEND_WS_PORT', DESKTOP_PROFILE.ports.ws);
const BACKEND_HTTP_PORT = backendPort('CAPTURE_BACKEND_HTTP_PORT', DESKTOP_PROFILE.ports.http);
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
<p style="color:#9aa0a6">Start it with <code>pnpm dev</code> or unset <code>CAPTURE_UI_DEV_SERVER</code>.</p>
</body>`;
  await contents
    .loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    .catch(() => undefined);
}

/** Static HTML pages cannot import the catalog, so they receive the locale. */
function staticPageLocale(relative: string): string | null {
  return relative === START_PAGE ? getNativeLocale() : null;
}

function uiPageUrl(relative: string): string {
  const dev = uiDevServerUrl();
  const base = dev ? `${dev}/pages/${relative}` : pathToFileURL(uiPageFile(relative)).href;
  const locale = staticPageLocale(relative);
  return locale ? `${base}?locale=${encodeURIComponent(locale)}` : base;
}

async function loadUiPage(contents: WebContents, relative: string): Promise<void> {
  const dev = uiDevServerUrl();
  const locale = staticPageLocale(relative);
  if (!dev) {
    await contents.loadFile(uiPageFile(relative), locale ? { query: { locale } } : undefined);
    return;
  }
  const target = uiPageUrl(relative);
  try {
    await contents.loadURL(target);
  } catch (error) {
    await loadDevErrorPage(contents, target, error);
    throw error;
  }
}

async function loadErrorPage(contents: WebContents, url: string, error: string): Promise<void> {
  const locale = getNativeLocale();
  const dev = uiDevServerUrl();
  if (dev) {
    const target = new URL(`${dev}/pages/${ERROR_PAGE}`);
    target.searchParams.set('url', url);
    target.searchParams.set('error', error);
    target.searchParams.set('locale', locale);
    await contents.loadURL(target.href);
    return;
  }
  await contents.loadFile(uiPageFile(ERROR_PAGE), { query: { url, error, locale } });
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

// Chromium's own UI language follows the host. Interface copy is resolved from
// persisted configuration in the renderer, which pushes the result back here.
app.commandLine.appendSwitch('lang', localeFromHost(app.getLocale()) === 'en' ? 'en-US' : 'zh-CN');

let win: BaseWindow | null = null;
let backdropView: View | null = null;
let chromeView: WebContentsView | null = null;
let captureView: WebContentsView | null = null;
let captureViewAttached = false;
let omniboxView: WebContentsView | null = null;
let omniboxViewAttached = false;
let chatSidecar: ChatWindowHost | null = null;
let mainGlass: GlassRegionController | null = null;
const glassSupport = probeGlassSupport();
let omniboxReady = false;
let omniboxRect: OmniboxRect | null = null;
let omniboxSuggestions: OmniboxSuggestion[] = [];
let omniboxInline: string | null = null;
let omniboxSelectedIndex = -1;
let lastOmniboxQuery = '';
let historyStore: HistoryStore | null = null;
let lastPageTabId: string | null = null;
let agentRunTargetTabId: string | null = null;
let ipcRegistered = false;
let captureManager: CaptureManager | null = null;
const capturingTabs = new Set<string>();
let chromePopoverOpen = false;

function captureTabIdFrom(raw: unknown): string | null {
  if (raw === undefined || raw === null) return activeTab()?.id ?? null;
  if (typeof raw !== 'string' || !tabById(raw)) return null;
  return raw;
}

function captureTargetForTab(tabId: string): CaptureTarget | null {
  const tab = tabById(tabId);
  if (!tab) return null;
  return createLocalCaptureTarget(tab.view.webContents, 'page');
}

async function syncCaptureConfigFromApp(): Promise<void> {
  const client = backendManager?.client;
  if (!client || !captureManager) return;
  try {
    const response = await client.request<Record<string, unknown>>('getConfig');
    const config = response.success ? response.data : null;
    if (!config) return;
    captureManager.setCaptureVideos(config.captureVideos !== false);
    const types = Array.isArray(config.enabledVideoTypes)
      ? config.enabledVideoTypes.filter((item): item is string => typeof item === 'string')
      : [];
    if (types.length > 0) captureManager.setEnabledVideoTypes(types);
    if (typeof config.videoAssemblyFillGaps === 'boolean') {
      captureManager.setGapFillDefault(config.videoAssemblyFillGaps);
    }
    if (isVideoMode(config.videoCaptureMode)) {
      const byHost: Record<string, VideoMode> = {};
      const rawByHost = config.videoCaptureModeByHost;
      if (rawByHost && typeof rawByHost === 'object' && !Array.isArray(rawByHost)) {
        for (const [host, mode] of Object.entries(rawByHost as Record<string, unknown>)) {
          if (typeof mode === 'string' && isVideoMode(mode)) byHost[host] = mode;
        }
      }
      captureManager.setVideoModeDefaults(config.videoCaptureMode, byHost);
    }
    captureManager.setSizeLimits({
      maxImageBytes: typeof config.maxFileSize === 'number' ? config.maxFileSize : undefined,
      maxVideoBytes: typeof config.maxVideoSize === 'number' ? config.maxVideoSize : undefined,
    });
  } catch {
    // Backend config is best-effort; defaults remain in place.
  }
}

let backendManager: BackendManager | null = null;
let agentProfile: AgentProfile = 'shared';
let agentPartition = SHARED_PARTITION;
let quitting = false;
let agentRunStore: AgentRunStore | null = null;
let agentRunManager: AgentRunManager | null = null;
let chatStore: ChatStore | null = null;
let copilotManager: CopilotManager | null = null;
let approvalBroker: CopilotApprovalBroker | null = null;
let automationTaskStore: AutomationTaskStore | null = null;
let automationService: AutomationService | null = null;
let automationScheduler: AutomationScheduler | null = null;
let agentProviderStore: AgentProviderConfigStore | null = null;
const providerSecretCache = new Map<string, string>();
const localProviderReachable = new Map<string, boolean>();
let legacyChatModel: string | null = null;
let workspaceRootCache: { configured: string | null; root: string } | null = null;
let agentHost: PiAgentHost | null = null;
let signInMonitor: SignInMonitor | null = null;
let agentProviderStatus: AgentProviderStatus | null = null;
let agentProviderSettings: AgentProviderSettings | null = null;
let providerCheckTimer: NodeJS.Timeout | null = null;
let providerChecking = false;
let agentUsingFallback = false;
let dockIndicator: AgentDockIndicator | null = null;
let activeSection: SectionId = 'home';
let navCollapsed = true;
let appPreferences: AppPreferences = {
  launchAtLogin: false,
  chatOpen: true,
  activeChatThread: null,
  chatSelection: null,
  chatPermissionMode: 'auto',
  captureOpen: false,
  activeSection: 'home',
  navCollapsed: true,
  searchEngine: DEFAULT_SEARCH_ENGINE,
  themeMode: 'system',
  language: null,
  disabledTools: [],
  disabledSkills: [],
  automationSeedVersion: 0,
};
let panelState: PanelState = { chatOpen: true, captureOpen: false, chatDock: 'off' };
let bootThemeResolved: ResolvedTheme = 'dark';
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

let libraryToolbarState: LibraryToolbarState = {
  ready: false,
  view: 'active',
  total: 0,
  trashCount: 0,
  trashSize: 0,
  vfsConnected: false,
};

const tabModel = new BrowserTabModel();
const tabRuntime = new Map<string, TabRuntime>();
let sessionReady = false;
let sessionSaveTimer: NodeJS.Timeout | null = null;
let rememberedWindowState: WindowState | null = null;
let lastNormalBounds: WindowBounds | null = null;
let windowStateSaveTimer: NodeJS.Timeout | null = null;

let state: NavigationState = {
  url: 'about:blank',
  title: APP_DISPLAY_NAME,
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
    title:
      tab.view.webContents.getTitle() ||
      (tab.lastUrl ? nt('native.tab.newTab') : nt('native.tab.blank')),
    url: tab.loadingErrorPage ? tab.lastFailedUrl : tab.view.webContents.getURL(),
    active: isActiveTab(tab),
    owner: tab.owner,
    loading: tab.view.webContents.isLoading(),
    error: tab.error,
    closable: tabClosable(tab),
  };
}

function displayUrl(contents: { getURL(): string }): string {
  const url = contents.getURL();
  return !url || url.startsWith('file://') || isUiDevUrl(url) ? 'about:blank' : url;
}

function isBlankTab(tab: TabRuntime): boolean {
  return !tab.loadingErrorPage && displayUrl(tab.view.webContents) === 'about:blank';
}

function tabClosable(tab: TabRuntime): boolean {
  return canCloseTab(tabModel.get(tab.id), tabModel.pageCount(), isBlankTab(tab));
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
      title: contents.getTitle() || nt('native.tab.newTab'),
      url: runtime.loadingErrorPage ? runtime.lastFailedUrl : displayUrl(contents),
      loading: contents.isLoading(),
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
      error: runtime.error,
      active: record.id === activeId,
      closable: tabClosable(runtime),
      owner: runtime.owner,
      capturing: captureManager?.isCapturing(record.id) ?? false,
    });
  }
  return { tabs, activeTabId: activeId };
}

function sectionState(): SectionState {
  return {
    activeSection,
    navCollapsed,
    sections: NAV_SECTION_IDS.map((id) => ({ id, title: nt(SECTION_DEFINITIONS[id].titleKey) })),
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

function windowStatePath(): string {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function currentWindowState(target: BaseWindow): WindowState | null {
  if (target.isDestroyed()) return null;
  const fullscreen = target.isFullScreen();
  const maximized = target.isMaximized();
  const bounds =
    fullscreen || maximized ? (lastNormalBounds ?? target.getNormalBounds()) : target.getBounds();
  return { bounds, maximized, fullscreen };
}

function saveWindowStateNow(): void {
  if (!win) return;
  const state = currentWindowState(win);
  if (!state) return;
  rememberedWindowState = state;
  lastNormalBounds = state.bounds;
  if (!saveWindowState(windowStatePath(), state)) {
    console.warn('[window] failed to save window state');
  }
}

function scheduleWindowStateSave(): void {
  if (windowStateSaveTimer) clearTimeout(windowStateSaveTimer);
  windowStateSaveTimer = setTimeout(() => {
    windowStateSaveTimer = null;
    saveWindowStateNow();
  }, 500);
}

function trackNormalWindowGeometry(): void {
  if (!win || win.isDestroyed()) return;
  if (win.isFullScreen() || win.isMaximized()) return;
  lastNormalBounds = win.getBounds();
  scheduleWindowStateSave();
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
  const chatContents = chatSidecar?.view?.webContents;
  if (chatContents && !chatContents.isDestroyed()) {
    chatContents.send(channel, payload);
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
    thread: { id: 'main', title: 'Copilot', pinned: false, createdAt: 0, updatedAt: 0 },
    threads: [],
    messages: [],
    turns: [],
    activeTurnId: null,
  };
  const target = activePageTab();
  const chat = chatSelectionStatus();
  return {
    available: chat.available,
    ...snapshot,
    provider: agentProviderStatus,
    activeTab: tabs.tabs.find((tab) => tab.active) ?? null,
    agentTargetTab: target ? (tabs.tabs.find((tab) => tab.id === target.id) ?? null) : null,
    tabs: tabs.tabs,
    queuedCount: snapshot.turns.filter((turn) => turn.status === 'queued').length,
    modelId: chat.selection?.modelId ?? null,
    providerId: chat.selection?.providerId ?? null,
    providerName: chat.provider?.name ?? null,
    selection: chat.selection,
    permissionMode: appPreferences.chatPermissionMode,
    pendingApproval: approvalBroker?.pendingForThread(snapshot.thread.id) ?? null,
  };
}

function readChatSelection(raw: unknown): ChatSelection | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const providerId = typeof record.providerId === 'string' ? record.providerId.trim() : '';
  const modelId = typeof record.modelId === 'string' ? record.modelId.trim() : '';
  return providerId && modelId ? { providerId, modelId } : null;
}

function defaultChatSelection(): ChatSelection | null {
  const settings = agentProviderSettings;
  if (!settings) return null;
  const provider =
    settings.providers.find((entry) => entry.id === settings.activeProviderId) ??
    settings.providers[0] ??
    null;
  const modelId = provider?.models[0]?.id;
  return provider && modelId ? { providerId: provider.id, modelId } : null;
}

function effectiveChatSelection(): ChatSelection | null {
  const settings = agentProviderSettings;
  const selection = appPreferences.chatSelection;
  if (settings && selection) {
    const provider = settings.providers.find((entry) => entry.id === selection.providerId);
    if (provider?.models.some((model) => model.id === selection.modelId)) return selection;
  }
  return defaultChatSelection();
}

function providerHasSecret(provider: AgentProvider): boolean {
  return isLocalBaseUrl(provider.baseUrl) || providerSecretCache.has(provider.id);
}

const PROVIDER_REASON_KEYS: Record<AgentProviderUnavailableReason, MessageKey> = {
  'consent-required': 'settings.providerReason.consentRequired',
  'secret-missing': 'settings.providerReason.secretMissing',
  'local-unreachable': 'settings.providerReason.localUnreachable',
  'runtime-not-ready': 'settings.providerReason.runtimeNotReady',
  'no-provider': 'settings.providerReason.noProvider',
  'no-usable-provider': 'settings.providerReason.noUsableProvider',
  'provider-missing': 'settings.providerReason.providerMissing',
  'model-mismatch': 'settings.providerReason.modelMismatch',
};

function providerAvailability(provider: AgentProvider): {
  available: boolean;
  reason: AgentProviderUnavailableReason | null;
} {
  if (providerRequiresConsent(provider) && !provider.consent?.granted) {
    return { available: false, reason: 'consent-required' };
  }
  if (!providerHasSecret(provider)) {
    return { available: false, reason: 'secret-missing' };
  }
  if (isLocalBaseUrl(provider.baseUrl) && localProviderReachable.get(provider.id) === false) {
    return { available: false, reason: 'local-unreachable' };
  }
  return { available: true, reason: null };
}

interface ChatSelectionStatus {
  selection: ChatSelection | null;
  provider: AgentProvider | null;
  available: boolean;
  reason: AgentProviderUnavailableReason | null;
}

function chatSelectionStatus(): ChatSelectionStatus {
  if (!agentHost) {
    return {
      selection: effectiveChatSelection(),
      provider: null,
      available: false,
      reason: 'runtime-not-ready',
    };
  }
  const selection = effectiveChatSelection();
  if (!selection || !agentProviderSettings) {
    return { selection: null, provider: null, available: false, reason: 'no-provider' };
  }
  const provider =
    agentProviderSettings.providers.find((entry) => entry.id === selection.providerId) ?? null;
  if (!provider) {
    return { selection, provider: null, available: false, reason: 'provider-missing' };
  }
  const availability = providerAvailability(provider);
  return {
    selection,
    provider,
    available: availability.available,
    reason: availability.reason,
  };
}

function migrateLegacyChatModel(settings: AgentProviderSettings): void {
  const modelId = legacyChatModel;
  legacyChatModel = null;
  if (!modelId || appPreferences.chatSelection) return;
  const provider =
    settings.providers.find(
      (entry) =>
        entry.id === settings.activeProviderId && entry.models.some((model) => model.id === modelId)
    ) ?? settings.providers.find((entry) => entry.models.some((model) => model.id === modelId));
  if (!provider) return;
  appPreferences = {
    ...appPreferences,
    chatSelection: { providerId: provider.id, modelId },
  };
  persistAppPreferences();
}

function cacheProviderSecrets(settings: AgentProviderSettings): void {
  providerSecretCache.clear();
  for (const provider of settings.providers) {
    if (isLocalBaseUrl(provider.baseUrl)) continue;
    try {
      const secret = readProviderSecret(provider.id);
      if (secret) providerSecretCache.set(provider.id, secret);
    } catch (error) {
      console.warn(
        `[agent] could not read credential for ${provider.id}: ${redactText(String(error))}`
      );
    }
  }
}

function providerStatusFor(provider: AgentProvider, modelId: string | null): AgentProviderStatus {
  const availability = providerAvailability(provider);
  return {
    providerId: provider.id,
    providerName: provider.name,
    modelId,
    baseUrl: provider.baseUrl,
    local: isLocalBaseUrl(provider.baseUrl),
    available: availability.available,
    degraded: !availability.available || agentUsingFallback,
    reason: availability.reason,
    checkedAt: Date.now(),
  };
}

function refreshAgentProviderStatus(): void {
  const settings = agentProviderSettings;
  const selection = effectiveChatSelection();
  const selected =
    settings && selection
      ? (settings.providers.find((entry) => entry.id === selection.providerId) ?? null)
      : null;
  if (!selected || !agentHost) {
    const fallback =
      settings?.providers.find((entry) => entry.id === settings.activeProviderId) ??
      settings?.providers[0] ??
      null;
    setAgentProviderStatus({
      providerId: fallback?.id ?? null,
      providerName: fallback?.name ?? null,
      modelId: fallback?.models[0]?.id ?? null,
      baseUrl: fallback?.baseUrl ?? null,
      local: fallback ? isLocalBaseUrl(fallback.baseUrl) : false,
      available: false,
      degraded: true,
      reason: agentHost ? 'no-usable-provider' : 'runtime-not-ready',
      checkedAt: Date.now(),
    });
    return;
  }
  setAgentProviderStatus(providerStatusFor(selected, selection?.modelId ?? null));
}

function resolveChatWorkspaceRoot(): string | null {
  const configured = agentProviderSettings?.workingDir ?? null;
  if (workspaceRootCache?.configured === configured) return workspaceRootCache.root;
  try {
    const root = resolveWorkspaceDir(app.getPath('userData'), configured);
    workspaceRootCache = { configured, root };
    return root;
  } catch (error) {
    console.warn('[agent] workspace unavailable:', redactText(String(error)));
    return null;
  }
}

function agentConfigSnapshot(): AgentConfigSnapshot {
  const settings = agentProviderSettings;
  const providers = settings?.providers ?? [];
  const root = resolveChatWorkspaceRoot();
  return {
    providers: providers.map((provider) => {
      const availability = providerAvailability(provider);
      const summary: AgentProviderSummary = {
        id: provider.id,
        name: provider.name,
        preset: provider.preset,
        api: provider.api,
        baseUrl: provider.baseUrl,
        models: provider.models,
        ...(provider.headers ? { headers: provider.headers } : {}),
        ...(provider.authHeader !== undefined ? { authHeader: provider.authHeader } : {}),
        consentGranted: provider.consent?.granted === true,
        active: provider.id === settings?.activeProviderId,
        local: isLocalBaseUrl(provider.baseUrl),
        hasSecret: providerHasSecret(provider),
        available: availability.available,
        reason: availability.reason,
      };
      return summary;
    }),
    activeProviderId: settings?.activeProviderId ?? '',
    chatSelection: effectiveChatSelection(),
    chat: {
      personality: settings?.personality ?? { presetId: 'assistant', instructions: null },
      workingDir: settings?.workingDir ?? null,
      defaultWorkingDir: defaultWorkspaceDir(app.getPath('userData')),
      agentsMdPresent: Boolean(root && loadWorkspaceContext(root)),
    },
  };
}

function providerFromDraft(
  draft: AgentProviderDraft,
  existing: AgentProvider | null
): AgentProvider {
  return {
    id: draft.id,
    name: draft.name,
    preset: draft.preset ?? null,
    api: draft.api,
    baseUrl: draft.baseUrl,
    models: draft.models,
    ...(draft.headers ? { headers: draft.headers } : {}),
    ...(draft.authHeader !== undefined ? { authHeader: draft.authHeader } : {}),
    consent: draft.consentGranted
      ? (existing?.consent ?? {
          granted: true,
          grantedAt: new Date().toISOString(),
          scope: DEFAULT_CLOUD_CONSENT_SCOPE,
        })
      : null,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function testProviderConnection(provider: AgentProvider): Promise<AgentProviderTestResult> {
  const local = isLocalBaseUrl(provider.baseUrl);
  const secret = local ? null : providerSecretCache.get(provider.id);
  if (!local && !secret) {
    return { ok: false, reachable: false, status: null, code: 'secret-missing' };
  }

  const base = provider.baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = { ...(provider.headers ?? {}) };
  let url: string;
  if (provider.api === 'anthropic-messages') {
    url = `${base}/v1/models`;
    if (secret) headers['x-api-key'] = secret;
    headers['anthropic-version'] = '2023-06-01';
  } else if (provider.api === 'google-generative-ai') {
    url = `${base}/v1beta/models${secret ? `?key=${encodeURIComponent(secret)}` : ''}`;
  } else {
    url = `${base}/models`;
    if (secret && provider.authHeader !== false) headers.Authorization = `Bearer ${secret}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(url, { method: 'GET', headers, signal: controller.signal });
    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        reachable: false,
        status: response.status,
        code: 'unauthorized',
      };
    }
    if (!response.ok) {
      return {
        ok: false,
        reachable: false,
        status: response.status,
        code: 'http-error',
      };
    }
    const models: string[] = [];
    try {
      const data = (await response.json()) as {
        data?: Array<{ id?: unknown }>;
        models?: Array<{ name?: unknown }>;
      };
      for (const entry of data.data ?? []) {
        if (typeof entry.id === 'string') models.push(entry.id);
      }
      for (const entry of data.models ?? []) {
        if (typeof entry.name === 'string') models.push(entry.name.replace(/^models\//, ''));
      }
    } catch {
      // A reachable endpoint without a JSON model list still counts as success.
    }
    if (local) localProviderReachable.set(provider.id, true);
    return {
      ok: true,
      reachable: true,
      status: response.status,
      models: [...new Set(models)].sort((a, b) => a.localeCompare(b)),
      code: 'connected',
    };
  } catch {
    if (local) localProviderReachable.set(provider.id, false);
    return { ok: false, reachable: false, status: null, code: 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

function isChatPermissionMode(value: unknown): value is ChatPermissionMode {
  return value === 'auto' || value === 'ask' || value === 'full';
}

function broadcastCopilot(): void {
  if (!chatStore) return;
  broadcastToChat(EVENTS.copilot, copilotState());
}

function broadcastAutomations(): void {
  if (!automationService) return;
  const payload: AutomationEventPayload = { tasks: automationService.listViews() };
  broadcastToUi(EVENTS.automations, payload);
}

function ensureDefaultAutomations(): void {
  if (!automationTaskStore) return;
  if (appPreferences.automationSeedVersion >= AUTOMATION_SEED_VERSION) return;
  const seeded = ensureDefaultMediaAutomations({
    store: automationTaskStore,
    getSettings: () => agentProviderSettings,
    getSelection: () => effectiveChatSelection(),
    isSeeded: () => appPreferences.automationSeedVersion >= AUTOMATION_SEED_VERSION,
    markSeeded: () => {
      appPreferences = { ...appPreferences, automationSeedVersion: AUTOMATION_SEED_VERSION };
      persistAppPreferences();
    },
  });
  if (seeded) broadcastAutomations();
}

function broadcastTools(snapshot?: ToolCatalogSnapshot): void {
  broadcastToUi(EVENTS.tools, {
    disabledTools: snapshot?.disabledTools ?? appPreferences.disabledTools,
  });
}

function normalizedDisabledTools(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const names = new Set<string>();
  for (const value of raw) {
    if (typeof value === 'string' && PRESET_TOOL_NAMES.has(value)) names.add(value);
  }
  return [...names];
}

function applyDisabledTools(disabled: string[]): void {
  appPreferences = { ...appPreferences, disabledTools: disabled };
  persistAppPreferences();
}

function disabledToolSet(): ReadonlySet<string> {
  return new Set(appPreferences.disabledTools);
}

function applyDisabledSkills(names: string[]): void {
  appPreferences = { ...appPreferences, disabledSkills: names };
  persistAppPreferences();
}

function broadcastSkills(catalog?: SkillCatalog): void {
  broadcastToUi(EVENTS.skills, {
    catalog: catalog ?? listSkillCatalog(resolveChatWorkspaceRoot(), appPreferences.disabledSkills),
  });
}

function broadcastToChat(channel: string, payload: unknown): void {
  broadcastToUi(channel, payload);
  const contents = chatSidecar?.view?.webContents;
  if (contents && !contents.isDestroyed()) contents.send(channel, payload);
}

/**
 * Remember the active chat thread so the next launch restores it.
 */
function rememberChatThread(): void {
  if (!chatStore) return;
  if (appPreferences.activeChatThread === chatStore.threadId) return;
  appPreferences = { ...appPreferences, activeChatThread: chatStore.threadId };
  persistAppPreferences();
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
    legacyChatModel = typeof raw.chatModel === 'string' && raw.chatModel ? raw.chatModel : null;
    return {
      launchAtLogin: raw.launchAtLogin === true,
      chatOpen: raw.chatOpen !== false,
      activeChatThread: typeof raw.activeChatThread === 'string' ? raw.activeChatThread : null,
      chatSelection: readChatSelection(raw.chatSelection),
      chatPermissionMode: isChatPermissionMode(raw.chatPermissionMode)
        ? raw.chatPermissionMode
        : 'auto',
      captureOpen: raw.captureOpen === true,
      activeSection: isSectionId(raw.activeSection) ? raw.activeSection : 'home',
      navCollapsed: raw.navCollapsed !== false,
      searchEngine: normalizeSearchEngine(raw.searchEngine),
      themeMode: normalizeThemeMode(raw.themeMode),
      language: raw.language === 'en' || raw.language === 'zh-CN' ? raw.language : null,
      disabledTools: normalizeDisabledTools(raw.disabledTools),
      disabledSkills: sanitizeDisabledSkillNames(raw.disabledSkills),
      automationSeedVersion:
        typeof raw.automationSeedVersion === 'number' &&
        Number.isInteger(raw.automationSeedVersion) &&
        raw.automationSeedVersion >= 0
          ? raw.automationSeedVersion
          : 0,
    };
  } catch {
    legacyChatModel = null;
    return {
      launchAtLogin: false,
      chatOpen: true,
      activeChatThread: null,
      chatSelection: null,
      chatPermissionMode: 'auto',
      captureOpen: false,
      activeSection: 'home',
      navCollapsed: true,
      searchEngine: DEFAULT_SEARCH_ENGINE,
      themeMode: 'system',
      language: null,
      disabledTools: [],
      disabledSkills: [],
      automationSeedVersion: 0,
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

type ResolvedTheme = 'light' | 'dark';

const THEME_WINDOW_BACKGROUNDS: Record<ResolvedTheme, string> = {
  light: '#EFEFEE',
  dark: '#1F1F1F',
};

function normalizeDisabledTools(value: unknown): string[] {
  return normalizedDisabledTools(value);
}

function normalizeThemeMode(value: unknown): ThemeMode {
  if (value === 'light' || value === 'dark' || value === 'system') return value;
  // Migrate the legacy `auto` preference name.
  if (value === 'auto') return 'system';
  return 'system';
}

function applyNativeTheme(mode: ThemeMode): ResolvedTheme {
  nativeTheme.themeSource = mode;
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
}

function bootGlassBackend(): GlassBackend {
  const state = resolveGlassState({
    platform: process.platform,
    disabled: process.env.BMR_DISABLE_GLASS === '1',
    reduceTransparency: glassSupport.reduceTransparency,
    fullscreen: false,
    liquidSupported: glassSupport.liquid,
  });
  return state.active ? state.backend : 'opaque';
}

function glassState(): GlassState {
  return resolveGlassState({
    platform: process.platform,
    disabled: process.env.BMR_DISABLE_GLASS === '1',
    reduceTransparency: glassSupport.reduceTransparency,
    fullscreen: win?.isFullScreen() ?? false,
    liquidSupported: glassSupport.liquid,
  });
}

function broadcastGlass(): void {
  if (!win) return;
  const state = glassState();
  broadcastToUi(EVENTS.glass, state);
  const contents = chatSidecar?.view?.webContents;
  if (contents && !contents.isDestroyed()) contents.send(EVENTS.glass, state);
  if (omniboxView && !omniboxView.webContents.isDestroyed()) {
    omniboxView.webContents.send(EVENTS.glass, state);
  }
}

/** Glass needs a transparent window; fullscreen swaps back to an opaque canvas. */
function applyGlassWindowMode(): void {
  if (!win || win.isDestroyed()) return;
  const state = glassState();
  const resolved: ResolvedTheme = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
  if (state.active) {
    win.setBackgroundColor('#00000000');
    if (process.platform === 'darwin') {
      win.setVibrancy(state.backend === 'vibrancy' ? 'under-window' : null);
    }
  } else {
    win.setBackgroundColor(THEME_WINDOW_BACKGROUNDS[resolved]);
    if (process.platform === 'darwin') win.setVibrancy(null);
    mainGlass?.clear();
  }
  chatSidecar?.setBackgroundColor(state.active ? '#00000000' : THEME_WINDOW_BACKGROUNDS[resolved]);
  broadcastGlass();
  layout();
}

function applyWindowTheme(resolved: ResolvedTheme): void {
  const state = glassState();
  if (win && !win.isDestroyed()) {
    win.setBackgroundColor(state.active ? '#00000000' : THEME_WINDOW_BACKGROUNDS[resolved]);
  }
  backdropView?.setBackgroundColor(THEME_WINDOW_BACKGROUNDS[resolved]);
  chatSidecar?.setBackgroundColor(state.active ? '#00000000' : THEME_WINDOW_BACKGROUNDS[resolved]);
  mainGlass?.setTint(glassTint(resolved));
  chatSidecar?.setGlassTint(glassTint(resolved));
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
  broadcastToChat(EVENTS.panels, panelState);
}

function resolveChatPresentation(): ChatPresentation {
  if (!win || !panelState.chatOpen) return 'off';
  const bounds = win.getBounds();
  const display = screen.getDisplayMatching(bounds);
  return resolveChatDock({
    nativeAvailable: windowOrderBackend().mode === 'native',
    fullscreen: win.isFullScreen(),
    spaceRight: display.workArea.x + display.workArea.width - (bounds.x + bounds.width),
  });
}

function chatDockRect(): ReturnType<typeof computeLayout>['chatRect'] {
  if (!win) return null;
  const [width, height] = win.getContentSize();
  return computeLayout(
    { width, height },
    {
      section: activeSection,
      navCollapsed,
      chatDock: resolveChatPresentation(),
      captureOpen: panelState.captureOpen,
    }
  ).chatRect;
}

/**
 * Apply the presentation state machine (`off | floating | docked`) whenever the
 * window moves, resizes, enters fullscreen, or the toggle changes.
 */
function evaluateChatPresentation(options: { animate?: boolean; focus?: boolean } = {}): void {
  if (!chatSidecar || !win) return;
  const next = resolveChatPresentation();
  if (next === chatSidecar.currentPresentation()) {
    if (next === 'docked') {
      const rect = chatDockRect();
      if (rect) chatSidecar.updateDockRect(rect);
    }
    if (panelState.chatDock !== next) {
      panelState = { ...panelState, chatDock: next };
      broadcastPanels();
    }
    return;
  }
  void chatSidecar.apply(next, chatDockRect(), options);
  if (panelState.chatDock !== next) {
    panelState = { ...panelState, chatDock: next };
    broadcastPanels();
  }
  layout();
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
  if (panel === 'chat') evaluateChatPresentation();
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
    queued: nt('native.agentStatus.queued'),
    running: nt('native.agentStatus.running'),
    paused: nt('native.agentStatus.paused'),
    waiting_for_user: nt('native.agentStatus.waitingForUser'),
    interrupted: nt('native.agentStatus.interrupted'),
  };
  const statusLabel = active
    ? statusLabels[active.status] || active.status
    : nt('native.tray.notRunning');
  const items: MenuItemConstructorOptions[] = [
    {
      label: nt('native.tray.showApp', { app: APP_DISPLAY_NAME }),
      click: showMainWindow,
    },
    {
      label: nt('native.tray.newTab'),
      click: () => {
        void createPageTab(null).then(showMainWindow);
      },
    },
    { type: 'separator' },
    { label: nt('native.tray.agent', { status: statusLabel }), enabled: false },
  ];
  if (active && active.status === 'running') {
    items.push({
      label: nt('native.tray.pause'),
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
      label: nt('native.tray.resume'),
      click: () => {
        void agentRunManager?.resume(active.id).catch(() => undefined);
      },
    });
  }
  if (active) {
    items.push({
      label: nt('native.tray.stop'),
      click: () => {
        void agentRunManager?.stop(active.id).catch(() => undefined);
      },
    });
  }
  items.push({ type: 'separator' }, { label: nt('native.tray.quit'), role: 'quit' });
  tray.setContextMenu(Menu.buildFromTemplate(items));
  tray.setToolTip(nt('native.tray.tooltip', { app: APP_DISPLAY_NAME, status: statusLabel }));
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

async function checkActiveProvider(): Promise<AgentProviderStatus | null> {
  const settings = agentProviderSettings;
  if (!settings || providerChecking) return agentProviderStatus;
  const selection = effectiveChatSelection();
  const provider =
    (selection && settings.providers.find((entry) => entry.id === selection.providerId)) ||
    settings.providers.find((entry) => entry.id === settings.activeProviderId) ||
    settings.providers[0] ||
    null;
  if (!provider) return agentProviderStatus;
  providerChecking = true;
  try {
    if (isLocalBaseUrl(provider.baseUrl)) {
      const available = await isOllamaModelAvailable({
        baseUrl: provider.baseUrl,
        modelId: provider.models[0]?.id ?? '',
      });
      localProviderReachable.set(provider.id, available);
    }
  } finally {
    providerChecking = false;
  }
  refreshAgentProviderStatus();
  return agentProviderStatus;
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
  hideOmniboxOverlay();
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
  confirmLabel = nt('native.dialog.allow'),
  denyLabel = nt('native.dialog.deny')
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

function layoutCapturePanel(size: { width: number; height: number }): void {
  if (!win) return;
  const rect = computeCapturePanel(size, {
    section: activeSection,
    navCollapsed,
    chatDock: resolveChatPresentation(),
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

function openHistoryStore(): HistoryStore | null {
  try {
    return new HistoryStore({
      databasePath: path.join(app.getPath('userData'), 'omnibox-history.db'),
      Database: loadElectronDatabaseConstructor(),
    });
  } catch (error) {
    console.warn('[omnibox] history unavailable:', redactText(String(error)));
    return null;
  }
}

function recordHistoryVisit(tab: TabRuntime, url: string): void {
  if (!historyStore || tab.owner !== 'user' || tab.loadingErrorPage) return;
  if (!isHttpUrl(url) || isUiDevUrl(url)) return;
  try {
    const title = tab.view.webContents.getTitle() || '';
    historyStore.recordVisit(url, title);
  } catch (error) {
    console.warn('[omnibox] failed to record visit:', redactText(String(error)));
  }
}

function recordHistoryTitle(tab: TabRuntime, url: string, title: string): void {
  if (!historyStore || tab.owner !== 'user' || tab.loadingErrorPage) return;
  if (!isHttpUrl(url) || isUiDevUrl(url)) return;
  try {
    historyStore.recordTitle(url, title);
  } catch (error) {
    console.warn('[omnibox] failed to record title:', redactText(String(error)));
  }
}

function configureOmniboxView(view: WebContentsView): void {
  const contents = view.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (event, url) => {
    if (url.startsWith(`file://${UI_DIR}`)) return;
    const dev = uiDevServerUrl();
    if (dev && url.startsWith(dev)) return;
    event.preventDefault();
  });
}

function ensureOmniboxView(): WebContentsView | null {
  if (!win) return null;
  if (omniboxView && !omniboxView.webContents.isDestroyed()) return omniboxView;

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
  configureOmniboxView(view);
  view.setBackgroundColor('#00000000');
  omniboxView = view;
  omniboxViewAttached = false;
  omniboxReady = false;
  view.webContents.on('did-finish-load', () => {
    omniboxReady = true;
    if (!omniboxViewAttached) return;
    view.webContents.send(EVENTS.omniboxResults, {
      suggestions: omniboxSuggestions,
      inline: omniboxInline,
      query: lastOmniboxQuery,
    } satisfies OmniboxResults);
    view.webContents.send(EVENTS.omniboxHighlight, omniboxSelectedIndex);
  });
  void loadUiPage(view.webContents, OMNIBOX_PAGE).catch((error) => {
    console.warn('[omnibox] failed to load:', redactText(String(error)));
    if (omniboxView === view) omniboxView = null;
    try {
      view.webContents.close();
    } catch {
      // Already destroyed.
    }
    hideOmniboxOverlay();
  });
  return view;
}

function positionOmniboxOverlay(): void {
  if (!win || !omniboxView || !omniboxRect) return;
  const [width, height] = win.getContentSize();
  const next = computeOmniboxOverlayRect(omniboxRect, omniboxSuggestions.length, {
    width,
    height,
  });
  const current = omniboxView.getBounds();
  if (
    current.x !== next.x ||
    current.y !== next.y ||
    current.width !== next.width ||
    current.height !== next.height
  ) {
    omniboxView.setBounds(next);
  }
}

function prepareOmniboxOverlay(): void {
  if (!win) return;
  const view = ensureOmniboxView();
  if (!view) return;
  view.setVisible(false);
  win.contentView.addChildView(view);
  omniboxViewAttached = false;
}

function showOmniboxOverlay(): void {
  if (!win || activeSection !== 'home' || !omniboxRect || omniboxSuggestions.length === 0) {
    hideOmniboxOverlay();
    return;
  }
  const view = ensureOmniboxView();
  if (!view) return;
  positionOmniboxOverlay();
  if (omniboxReady) {
    view.webContents.send(EVENTS.omniboxResults, {
      suggestions: omniboxSuggestions,
      inline: omniboxInline,
      query: lastOmniboxQuery,
    } satisfies OmniboxResults);
    view.webContents.send(EVENTS.omniboxHighlight, omniboxSelectedIndex);
  }
  const children = win.contentView.children;
  if (children[children.length - 1] !== view) win.contentView.addChildView(view);
  view.setVisible(true);
  omniboxViewAttached = true;
}

function raiseOmniboxOverlay(): void {
  if (!win || !omniboxView || !omniboxViewAttached) return;
  const children = win.contentView.children;
  if (children[children.length - 1] !== omniboxView) {
    win.contentView.addChildView(omniboxView);
  }
}

function hideOmniboxOverlay(): void {
  if (omniboxView && !omniboxView.webContents.isDestroyed()) {
    omniboxView.setVisible(false);
  }
  omniboxViewAttached = false;
  omniboxSelectedIndex = -1;
  omniboxSuggestions = [];
  omniboxInline = null;
  omniboxView?.webContents.send(EVENTS.omniboxClosed);
}

function buildOmniboxResults(query: string): OmniboxResults {
  const trimmed = query.trim();
  const target = resolveOmniboxInput(trimmed, {
    searchEngine: appPreferences.searchEngine,
    searchTemplate: searchEngineTemplate(),
  });
  let history: HistoryEntry[] = [];
  try {
    history = historyStore
      ? trimmed
        ? historyStore.search(trimmed, 50)
        : historyStore.recent(OMNIBOX_MAX_ROWS)
      : [];
  } catch (error) {
    console.warn('[omnibox] history query failed:', redactText(String(error)));
  }
  const tabs: OmniboxTabCandidate[] = pageTabs()
    .filter((tab) => tab.owner === 'user')
    .map((tab) => ({
      id: tab.id,
      title: tab.view.webContents.getTitle() || '',
      url: tab.loadingErrorPage ? tab.lastFailedUrl : displayUrl(tab.view.webContents),
      active: isActiveTab(tab),
    }))
    .filter((tab) => isHttpUrl(tab.url) && !isUiDevUrl(tab.url));

  return rankOmniboxSuggestions({
    query: trimmed,
    target,
    engine: appPreferences.searchEngine,
    history,
    tabs,
  });
}

function refreshOmnibox(query: string, rect?: OmniboxRect): OmniboxResults {
  lastOmniboxQuery = query;
  if (rect) omniboxRect = rect;
  const results = buildOmniboxResults(query);
  omniboxSuggestions = results.suggestions;
  omniboxInline = results.inline;
  omniboxSelectedIndex = results.suggestions.length > 0 ? 0 : -1;
  if (results.suggestions.length > 0) showOmniboxOverlay();
  else hideOmniboxOverlay();
  return results;
}

function layout(): void {
  if (!win || !chromeView) return;
  const [width, height] = win.getContentSize();
  const size = { width, height };
  const chatDock = resolveChatPresentation();
  const homeLayout = computeLayout(size, {
    section: 'home',
    navCollapsed,
    chatDock,
    captureOpen: panelState.captureOpen,
  });
  chromeView.setBounds(homeLayout.chrome);
  for (const runtime of tabRuntime.values()) {
    runtime.view.setBounds(homeLayout.content);
  }
  const activeLayout =
    activeSection === 'home'
      ? homeLayout
      : computeLayout(size, {
          section: activeSection,
          navCollapsed,
          chatDock,
          captureOpen: panelState.captureOpen,
        });
  backdropView?.setBounds(activeLayout.backdrop);
  if (activeSection !== 'home') {
    sectionRuntime.get(activeSection)?.view.setBounds(activeLayout.content);
  }
  layoutCapturePanel(size);
  if (homeLayout.chatRect) chatSidecar?.updateDockRect(homeLayout.chatRect);
  const glass = glassState();
  mainGlass?.sync(
    glass.active && glass.backend === 'liquid'
      ? computeGlassRegions(homeLayout, { section: activeSection, chatDock })
      : []
  );
  if (omniboxViewAttached) {
    positionOmniboxOverlay();
    raiseOmniboxOverlay();
  }
}

function isViewAttached(view: View): boolean {
  return win?.contentView.children.includes(view) === true;
}

function dockedChatView(): WebContentsView | null {
  if (!chatSidecar || chatSidecar.currentPresentation() !== 'docked') return null;
  const view = chatSidecar.view;
  return view && !view.webContents.isDestroyed() ? view : null;
}

function contentOverlays(): View[] {
  const overlays: View[] = [];
  const chat = dockedChatView();
  if (chat) overlays.push(chat);
  if (captureViewAttached && captureView) overlays.push(captureView);
  if (omniboxViewAttached && omniboxView) overlays.push(omniboxView);
  return overlays;
}

/** First attach goes below any overlay so switching never needs to re-add them. */
function attachContentBelowOverlays(view: WebContentsView): void {
  if (!win || isViewAttached(view)) return;
  const children = win.contentView.children;
  const overlays = new Set<View>(contentOverlays());
  const firstOverlay = children.findIndex((child) => overlays.has(child));
  if (firstOverlay === -1) win.contentView.addChildView(view);
  else win.contentView.addChildView(view, firstOverlay);
}

/** Chrome is raised for popovers and dialogs; put it back under the content afterwards. */
function lowerChromeBelowContent(): void {
  if (!win || !chromeView || !isViewAttached(chromeView)) return;
  const children = win.contentView.children;
  if (children.indexOf(chromeView) <= 1) return;
  win.contentView.addChildView(chromeView, 1);
}

function contentViewForActiveDestination(): WebContentsView | null {
  if (activeSection === 'home') return activeTab()?.view ?? null;
  return sectionRuntime.get(activeSection)?.view ?? null;
}

function attachActiveContent(focus = true): void {
  if (!win) return;
  if (!chromePopoverOpen && pendingPermissions.size === 0 && pendingConfirmations.size === 0) {
    lowerChromeBelowContent();
  }
  const target = contentViewForActiveDestination();
  if (target) attachContentBelowOverlays(target);
  for (const runtime of tabRuntime.values()) {
    if (runtime.view !== target && isViewAttached(runtime.view)) runtime.view.setVisible(false);
  }
  for (const runtime of sectionRuntime.values()) {
    if (runtime.view !== target && isViewAttached(runtime.view)) runtime.view.setVisible(false);
  }
  target?.setVisible(true);
  layout();
  if (focus) target?.webContents.focus();
}

function activateTab(id: string, focus = true): boolean {
  const tab = tabById(id);
  if (!tab || !tabModel.activate(id)) return false;
  hideOmniboxOverlay();
  if (tab.owner === 'user') lastPageTabId = id;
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
    // ERR_ABORTED (-3) is a superseded or cancelled navigation (redirects,
    // popups, rapid link clicks), not a page failure. Mirror the did-fail-load
    // handler and keep it out of the user-facing error banner.
    if (message.includes('ERR_ABORTED')) {
      if (isActiveTab(tab)) publishState({ loading: false });
      return { ok: true };
    }
    tab.error = message;
    if (isActiveTab(tab)) {
      publishState({ error: message, loading: false });
    } else {
      publishTabs();
    }
    return { ok: false, error: message };
  }
}

interface NavigateOptions {
  newTab?: boolean;
  typed?: boolean;
  forceUrl?: boolean;
}

function searchEngineTemplate(): string {
  const template = searchTemplateFor(appPreferences.searchEngine);
  return isValidSearchTemplate(template) ? template : searchTemplateFor(DEFAULT_SEARCH_ENGINE);
}

async function executeOmniboxTarget(
  target: OmniboxTarget,
  options: { typed?: boolean } = {}
): Promise<IpcResult> {
  if (target.kind === 'invalid') {
    return {
      ok: false,
      error: target.reason === 'empty' ? 'empty-input' : 'blocked-scheme',
    };
  }

  if (target.kind === 'start') {
    const tab = activeTab();
    if (target.disposition === 'newTab' || activeSection !== 'home' || !tab) {
      const created = await createPageTab(null, 'user');
      return created.ok ? { ok: true } : { ok: false, error: created.error };
    }
    tab.loadingErrorPage = false;
    tab.error = null;
    try {
      await loadUiPage(tab.view.webContents, START_PAGE);
      tab.view.webContents.focus();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  }

  if (target.kind === 'url' && options.typed !== false) {
    try {
      historyStore?.recordTyped(target.url);
    } catch (error) {
      console.warn('[omnibox] failed to record typed URL:', redactText(String(error)));
    }
  }

  const tab = activeTab();
  if (target.disposition === 'newTab' || activeSection !== 'home' || !tab) {
    const created = await createPageTab(target.url, 'user');
    return created.ok ? { ok: true } : { ok: false, error: created.error };
  }
  const result = await navigateTab(tab, target.url);
  if (result.ok) tab.view.webContents.focus();
  return result;
}

async function navigate(raw: string, options: NavigateOptions = {}): Promise<IpcResult> {
  const target = resolveOmniboxInput(raw, {
    searchEngine: appPreferences.searchEngine,
    searchTemplate: searchEngineTemplate(),
    newTab: options.newTab,
    forceUrl: options.forceUrl,
  });
  return executeOmniboxTarget(target, { typed: options.typed });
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

/** (Re)build the application menu so it follows the current interface locale. */
function installMenu(): void {
  installApplicationMenu(
    {
      focusAddressBar,
      back,
      forward,
      reload,
      stop,
      toggleDevTools,
      zoomIn,
      zoomOut,
      zoomReset,
    },
    nt
  );
}

function showPageContextMenu(tab: TabRuntime, params: ContextMenuParams): void {
  const contents = tab.view.webContents;
  const template: MenuItemConstructorOptions[] = [];

  if (params.linkURL) {
    template.push(
      {
        label: nt('native.context.openLink'),
        click: () => void navigateTab(tab, params.linkURL),
      },
      {
        label: nt('native.context.copyLink'),
        click: () => clipboard.writeText(params.linkURL),
      },
      { type: 'separator' }
    );
  }

  if (params.srcURL) {
    template.push({
      label:
        params.mediaType === 'image'
          ? nt('native.context.saveImage')
          : nt('native.context.saveMedia'),
      click: () => contents.downloadURL(params.srcURL),
    });
  }

  if (params.isEditable) {
    template.push(
      { label: nt('native.context.cut'), click: () => contents.cut() },
      { label: nt('native.context.copy'), click: () => contents.copy() },
      { label: nt('native.context.paste'), click: () => contents.paste() },
      { label: nt('native.context.selectAll'), click: () => contents.selectAll() }
    );
  } else if (params.selectionText) {
    template.push({ label: nt('native.context.copy'), click: () => contents.copy() });
  }
  if (template.length > 0) template.push({ type: 'separator' });

  template.push(
    {
      label: nt('native.context.back'),
      enabled: contents.navigationHistory.canGoBack(),
      click: () => contents.navigationHistory.goBack(),
    },
    {
      label: nt('native.context.forward'),
      enabled: contents.navigationHistory.canGoForward(),
      click: () => contents.navigationHistory.goForward(),
    },
    { label: nt('native.context.reload'), click: () => contents.reload() },
    { type: 'separator' },
    {
      label: nt('native.context.inspect'),
      click: () => {
        if (!contents.isDevToolsOpened()) contents.openDevTools({ mode: 'detach' });
        contents.inspectElement(params.x, params.y);
      },
    },
    {
      label: nt('native.context.devtools'),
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

  contents.on('focus', () => {
    hideOmniboxOverlay();
  });

  contents.on('did-start-loading', () => {
    if (isActiveTab(tab)) hideOmniboxOverlay();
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
    recordHistoryVisit(tab, url);
    if (isActiveTab(tab)) {
      publishState({ url: displayUrl(contents) });
      refreshNavigationState();
    } else {
      publishTabs();
    }
  });

  contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (!isMainFrame || tab.loadingErrorPage) return;
    tab.lastUrl = url;
    if (isActiveTab(tab)) {
      publishState({ url: displayUrl(contents) });
      refreshNavigationState();
    } else {
      publishTabs();
    }
  });

  contents.on('page-title-updated', (_event, title) => {
    recordHistoryTitle(tab, tab.lastUrl || contents.getURL(), title);
    if (isActiveTab(tab)) publishState({ title });
    else publishTabs();
  });

  contents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3 || tab.loadingErrorPage) return;
    void showError(tab, url, `${code} ${description}`);
  });

  contents.on('dom-ready', () => {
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
      .catch((error) => console.warn('[copilot] input probe injection failed', error));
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
    recordCrash({
      processRole: 'renderer',
      kind: 'render-process-gone',
      reason: details.reason,
      exitCode: details.exitCode,
      viewId: tab.id,
    });
    if (!allowRendererRecovery(tab.id)) {
      console.warn(`[tabs] renderer crash loop on ${tab.id}; recovery disabled`);
      void showError(tab, tab.lastUrl, `renderer-crashed-loop: ${details.reason}`);
      return;
    }
    console.warn(`[tabs] renderer gone (${details.reason}); recovering ${tab.id}`);
    void recoverTab(tab, details.reason);
  });
}

const RENDERER_CRASH_WINDOW_MS = 30_000;
const RENDERER_CRASH_AUTO_RECOVERIES = 2;
const rendererCrashTimes = new Map<string, number[]>();

function allowRendererRecovery(tabId: string): boolean {
  const now = Date.now();
  const times = (rendererCrashTimes.get(tabId) ?? []).filter(
    (at) => now - at < RENDERER_CRASH_WINDOW_MS
  );
  rendererCrashTimes.set(tabId, times);
  if (times.length >= RENDERER_CRASH_AUTO_RECOVERIES) return false;
  times.push(now);
  return true;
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
  next.setBackgroundColor('#00000000');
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
    if (fallbackTarget) {
      void next.webContents
        .loadURL(fallbackTarget)
        .catch((error) => console.warn('[tabs] active fallback load failed', error));
    }
  } else {
    layout();
    publishTabs();
    const fallbackTarget = target || uiPageUrl(START_PAGE);
    tab.lastUrl = fallbackTarget;
    if (fallbackTarget) {
      void next.webContents
        .loadURL(fallbackTarget)
        .catch((error) => console.warn('[tabs] inactive fallback load failed', error));
    }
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
  if (captureManager) {
    await captureManager.stopAll();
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
  view.setBackgroundColor('#00000000');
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
  return uiPageUrl(SECTION_DEFINITIONS[section].localFile ?? 'library.html');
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
  view.setBackgroundColor('#00000000');
  const runtime: SectionViewRuntime = { id: section, view, loaded: false };
  sectionRuntime.set(section, runtime);
  if (section === 'library') {
    libraryToolbarState = { ...libraryToolbarState, ready: false };
    chromeView?.webContents.send(EVENTS.libraryToolbar, libraryToolbarState);
  }
  configureSectionView(runtime);
  const targetUrl = sectionUrl(section);
  void view.webContents.loadURL(targetUrl).catch((error) => {
    if (uiDevServerUrl()) void loadDevErrorPage(view.webContents, targetUrl, error);
  });
  return runtime;
}

function activateSection(section: SectionId, focus = true): SectionActionResult {
  if (!isSectionId(section)) return { ok: false, error: 'invalid-section' };
  hideOmniboxOverlay();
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
    nt('native.dialog.agentCloseTitle'),
    nt('native.dialog.agentCloseMessage', { title }),
    nt('native.dialog.agentCloseAllow'),
    nt('native.dialog.agentCloseDeny')
  );
}

async function closeTab(
  tabId: string,
  initiator: 'user' | 'agent' = 'user'
): Promise<TabActionResult> {
  const tab = tabById(tabId);
  if (!tab) return { ok: false, error: 'tab-not-found' };
  if (!tabClosable(tab)) {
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
  await captureManager?.dispose(tabId);

  if (tabModel.pageCount() === 1) {
    const replacement = await createPageTab(null, 'user');
    if (!replacement.ok) return { ok: false, error: replacement.error };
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

  const isBaseTrusted = (sender: unknown): boolean => {
    if (sender === chromeView?.webContents) return true;
    if (sender === captureView?.webContents) return true;
    for (const runtime of sectionRuntime.values()) {
      if (!runtime.view.webContents.isDestroyed()) {
        if (sender === runtime.view.webContents) return true;
      }
    }
    return false;
  };

  const isTrusted = (event: IpcMainInvokeEvent): boolean => isBaseTrusted(event.sender);

  const isChatTrusted = (event: IpcMainInvokeEvent): boolean =>
    isChatSenderTrusted(event.sender, isBaseTrusted, chatSidecar?.view?.webContents);

  const isOmniboxSender = (event: IpcMainInvokeEvent): boolean =>
    event.sender === chromeView?.webContents || event.sender === omniboxView?.webContents;

  const readOmniboxRect = (raw: unknown): OmniboxRect | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const value = raw as Record<string, unknown>;
    const { x, y, width, height } = value;
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      typeof width !== 'number' ||
      typeof height !== 'number' ||
      ![x, y, width, height].every((item) => Number.isFinite(item))
    ) {
      return null;
    }
    return { x, y, width, height };
  };

  ipcMain.handle(IPC.navigate, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (typeof raw === 'string') return navigate(raw);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-url' };
    }
    const record = raw as Record<string, unknown>;
    if (typeof record.url !== 'string') return { ok: false, error: 'invalid-url' };
    return navigate(record.url, {
      newTab: record.newTab === true,
      forceUrl: record.forceUrl === true,
    });
  });

  ipcMain.handle(IPC.omniboxQuery, (event, raw: unknown) => {
    if (event.sender !== chromeView?.webContents) {
      return { ok: false, error: 'untrusted', suggestions: [], inline: null };
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input', suggestions: [], inline: null };
    }
    const record = raw as Record<string, unknown>;
    const rect = readOmniboxRect(record.rect);
    if (typeof record.query !== 'string' || !rect) {
      return { ok: false, error: 'invalid-input', suggestions: [], inline: null };
    }
    const results = refreshOmnibox(record.query, rect);
    return { ok: true, ...results };
  });

  ipcMain.handle(IPC.omniboxSnapshot, (event) => {
    if (!isOmniboxSender(event)) {
      return {
        ok: false,
        error: 'untrusted',
        suggestions: [],
        inline: null,
        selectedIndex: -1,
        visible: false,
      };
    }
    const children = win?.contentView.children ?? [];
    return {
      ok: true,
      suggestions: omniboxSuggestions,
      inline: omniboxInline,
      query: lastOmniboxQuery,
      selectedIndex: omniboxSelectedIndex,
      visible: omniboxViewAttached,
      bounds: omniboxView?.getBounds(),
      topmost: Boolean(omniboxView && children[children.length - 1] === omniboxView),
    };
  });

  ipcMain.handle(IPC.omniboxAccept, async (event, raw: unknown) => {
    if (!isOmniboxSender(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const id = typeof record.id === 'string' ? record.id : '';
    const index = typeof record.index === 'number' ? Math.trunc(record.index) : -1;
    const suggestion = id
      ? omniboxSuggestions.find((entry) => entry.id === id)
      : omniboxSuggestions[index];
    if (!suggestion) return { ok: false, error: 'suggestion-not-found' };
    const newTab = record.newTab === true;
    hideOmniboxOverlay();

    if (suggestion.kind === 'tab' && suggestion.tabId) {
      return activateTab(suggestion.tabId, true)
        ? { ok: true }
        : { ok: false, error: 'tab-not-found' };
    }
    if (!suggestion.url) return { ok: false, error: 'invalid-suggestion' };
    const typed = suggestion.kind === 'url' && suggestion.id === 'default';
    return navigate(suggestion.url, { newTab, typed });
  });

  ipcMain.handle(IPC.omniboxHighlight, (event, raw: unknown) => {
    if (event.sender !== chromeView?.webContents) return { ok: false, error: 'untrusted' };
    const index =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).index
        : null;
    if (typeof index !== 'number' || !Number.isInteger(index)) {
      return { ok: false, error: 'invalid-input' };
    }
    if (index < 0 || index >= omniboxSuggestions.length) {
      return { ok: false, error: 'invalid-index' };
    }
    omniboxSelectedIndex = index;
    omniboxView?.webContents.send(EVENTS.omniboxHighlight, index);
    return { ok: true };
  });

  ipcMain.handle(IPC.omniboxClose, (event) => {
    if (!isOmniboxSender(event)) return { ok: false, error: 'untrusted' };
    hideOmniboxOverlay();
    return { ok: true };
  });

  ipcMain.handle(IPC.omniboxRemoveHistory, (event, raw: unknown) => {
    if (event.sender !== chromeView?.webContents) return { ok: false, error: 'untrusted' };
    const url =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).url
        : null;
    if (typeof url !== 'string') return { ok: false, error: 'invalid-input' };
    historyStore?.remove(url);
    const results = refreshOmnibox(lastOmniboxQuery, omniboxRect ?? undefined);
    return { ok: true, ...results };
  });

  ipcMain.handle(IPC.omniboxClearHistory, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    historyStore?.clear();
    const results = refreshOmnibox(lastOmniboxQuery, omniboxRect ?? undefined);
    return { ok: true, ...results };
  });

  ipcMain.handle(IPC.omniboxSetSearchEngine, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const engine =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (raw as Record<string, unknown>).engine
        : null;
    if (!isSearchEngineId(engine)) return { ok: false, error: 'invalid-engine' };
    appPreferences = { ...appPreferences, searchEngine: engine };
    persistAppPreferences();
    refreshOmnibox(lastOmniboxQuery, omniboxRect ?? undefined);
    return { ok: true, preferences: appPreferences };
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

  ipcMain.handle(IPC.captureStart, async (event, rawTabId: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (activeSection !== 'home' || !captureManager) {
      return { ok: false, error: 'no-active-page' };
    }
    const tabId = captureTabIdFrom(rawTabId);
    if (!tabId) return { ok: false, error: 'no-active-page' };
    const target = captureTargetForTab(tabId);
    if (!target) return { ok: false, error: 'no-active-page' };
    try {
      await captureManager.start(tabId, target, 'page');
      return { ok: true, state: captureManager.getSnapshot(tabId) };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.captureStop, async (event, rawTabId: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const tabId = captureTabIdFrom(rawTabId);
    if (!tabId) return { ok: false, error: 'no-active-page' };
    await captureManager?.stop(tabId);
    return { ok: true, state: captureManager?.getSnapshot(tabId) ?? null };
  });

  ipcMain.handle(IPC.captureSetVideoMode, (event, raw: unknown, rawTabId: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!isVideoMode(raw)) return { ok: false, error: 'invalid-mode' };
    const tabId = captureTabIdFrom(rawTabId);
    if (!tabId) return { ok: false, error: 'no-active-page' };
    captureManager?.setVideoMode(tabId, raw);
    return { ok: true, mode: raw };
  });

  ipcMain.handle(IPC.captureSetGapFill, (event, enabled: unknown, rawTabId: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (typeof enabled !== 'boolean') return { ok: false, error: 'invalid-value' };
    const tabId = captureTabIdFrom(rawTabId);
    if (!tabId) return { ok: false, error: 'no-active-page' };
    captureManager?.setGapFill(tabId, enabled);
    return { ok: true, enabled };
  });

  ipcMain.handle(IPC.captureGetState, (event, rawTabId: unknown) => {
    if (!isTrusted(event)) return null;
    const tabId = captureTabIdFrom(rawTabId);
    if (!tabId) return null;
    return captureManager?.getSnapshot(tabId) ?? null;
  });

  ipcMain.handle(IPC.captureScan, async (event, rawTabId: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (activeSection !== 'home' || !captureManager) {
      return { ok: false, error: 'no-active-page' };
    }
    const tabId = captureTabIdFrom(rawTabId);
    if (!tabId) return { ok: false, error: 'no-active-page' };
    const target = captureTargetForTab(tabId);
    if (!target) return { ok: false, error: 'no-active-page' };
    try {
      return { ok: true, result: await captureManager.scan(target) };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.captureSaveCandidates, async (event, raw: unknown, rawTabId: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const candidates = sanitizeCandidates(raw);
    if (!candidates) return { ok: false, error: 'invalid-candidates' };
    if (activeSection !== 'home' || !captureManager) {
      return { ok: false, error: 'no-active-page' };
    }
    const tabId = captureTabIdFrom(rawTabId);
    if (!tabId) return { ok: false, error: 'no-active-page' };
    const target = captureTargetForTab(tabId);
    if (!target) return { ok: false, error: 'no-active-page' };
    try {
      const result = await captureManager.saveSelected(tabId, target, candidates);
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

  ipcMain.handle(IPC.diagnosticsGet, (event) => {
    if (!isTrusted(event)) return null;
    return buildDiagnosticsReport({
      runtime: {
        appVersion: app.getVersion(),
        electron: process.versions.electron ?? '',
        node: process.versions.node ?? '',
        chrome: process.versions.chrome ?? '',
        arch: process.arch,
        profile: DESKTOP_PROFILE.profile,
      },
      dataHomePath: DESKTOP_PROFILE.dataHomePath,
      userDataPath: DESKTOP_PROFILE.paths.userDataPath,
      logsDir: getCrashLogsDir(),
      workspacePath: backendManager?.getInfo().workspacePath,
      backendState: backendManager?.getState() ?? null,
      recentCrashes: recentCrashRecords(20),
    });
  });

  ipcMain.handle(IPC.diagnosticsOpenLogs, async (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const logsDir = getCrashLogsDir();
    if (!logsDir) return { ok: false, error: 'logs-unavailable' };
    await fs.promises.mkdir(logsDir, { recursive: true, mode: 0o700 }).catch(() => undefined);
    const failure = await shell.openPath(logsDir);
    return failure ? { ok: false, error: failure } : { ok: true };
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

  ipcMain.handle(IPC.libraryToolbarGet, (event) => {
    if (!isTrusted(event)) {
      return {
        ready: false,
        view: 'active',
        total: 0,
        trashCount: 0,
        trashSize: 0,
        vfsConnected: false,
      } satisfies LibraryToolbarState;
    }
    return libraryToolbarState;
  });

  ipcMain.handle(IPC.libraryToolbarPublish, (event, raw: unknown) => {
    const libraryRuntime = sectionRuntime.get('library');
    if (!libraryRuntime || event.sender !== libraryRuntime.view.webContents) {
      return { ok: false, error: 'untrusted' };
    }
    const next = sanitizeLibraryToolbarState(raw);
    if (!next) return { ok: false, error: 'invalid-state' };
    libraryToolbarState = next;
    chromeView?.webContents.send(EVENTS.libraryToolbar, next);
    return { ok: true };
  });

  ipcMain.handle(IPC.libraryToolbarCommand, (event, raw: unknown) => {
    if (event.sender !== chromeView?.webContents) return { ok: false, error: 'untrusted' };
    const command = sanitizeLibraryToolbarCommand(raw);
    if (!command) return { ok: false, error: 'invalid-command' };
    const libraryRuntime = sectionRuntime.get('library');
    if (!libraryRuntime || libraryRuntime.view.webContents.isDestroyed()) {
      return { ok: false, error: 'unavailable' };
    }
    libraryRuntime.view.webContents.send(EVENTS.libraryToolbarCommand, command);
    return { ok: true };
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

  ipcMain.handle(IPC.windowGetGlass, (event) => {
    if (!isTrusted(event) && !isChatTrusted(event)) {
      return { active: false, backend: 'opaque', reason: 'untrusted', fullscreen: false };
    }
    return glassState();
  });

  ipcMain.handle(IPC.chromePopover, (event, raw: unknown) => {
    if (!chromeView || event.sender !== chromeView.webContents) {
      return { ok: false, error: 'untrusted' };
    }
    if (typeof raw !== 'boolean') return { ok: false, error: 'invalid-value' };
    if (raw && activeSection !== 'home') return { ok: false, error: 'not-home' };
    chromePopoverOpen = raw;
    if (raw) {
      bringChromeToFront();
    } else if (pendingPermissions.size === 0 && pendingConfirmations.size === 0) {
      attachActiveContent(false);
    }
    return { ok: true };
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
    if (!isTrusted(event)) {
      return {
        launchAtLogin: false,
        chatOpen: true,
        activeChatThread: null,
        chatSelection: null,
        chatPermissionMode: 'auto',
        captureOpen: false,
        activeSection: 'home',
        navCollapsed: true,
        searchEngine: DEFAULT_SEARCH_ENGINE,
        themeMode: 'system',
        language: null,
        disabledTools: [],
        disabledSkills: [],
        automationSeedVersion: 0,
      } satisfies AppPreferences;
    }
    return appPreferences;
  });

  ipcMain.handle(IPC.appGetPanelState, (event) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    return { ok: true, panels: panelState };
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

  ipcMain.handle(IPC.appSetLanguage, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const value = (raw as Record<string, unknown>).language;
    const language = value === 'en' || value === 'zh-CN' ? value : null;
    try {
      appPreferences = { ...appPreferences, language };
      setNativeLocale(language);
      persistAppPreferences();
      installMenu();
      updateTrayMenu();
      publishSection();
      return { ok: true, preferences: appPreferences };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.appGetHostLocale, (event) => {
    if (!isTrusted(event)) return null;
    try {
      return app.getLocale();
    } catch {
      return null;
    }
  });

  ipcMain.handle(IPC.appSetTheme, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const mode = normalizeThemeMode((raw as Record<string, unknown>).mode);
    try {
      if (appPreferences.themeMode !== mode) {
        appPreferences = { ...appPreferences, themeMode: mode };
        persistAppPreferences();
      }
      const resolved = applyNativeTheme(mode);
      applyWindowTheme(resolved);
      return { ok: true, resolved };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  });

  ipcMain.handle(IPC.agentCheckProvider, async (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentProviderSettings) {
      return { ok: false, error: 'provider-not-configured' };
    }
    const provider = await checkActiveProvider();
    return provider ? { ok: true, provider } : { ok: false, error: 'provider-unavailable' };
  });

  ipcMain.handle(IPC.agentConfigGet, (event) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    return { ok: true, config: agentConfigSnapshot() } satisfies AgentConfigResult;
  });

  ipcMain.handle(IPC.agentProviderSave, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const store = agentProviderStore;
    const settings = agentProviderSettings;
    if (!store || !settings) return { ok: false, error: 'provider-store-unavailable' };
    const draft = parseProviderSavePayload(raw);
    if (!draft) return { ok: false, error: 'invalid-provider' };
    try {
      const existing = settings.providers.find((entry) => entry.id === draft.id) ?? null;
      const provider = providerFromDraft(draft, existing);
      const providers = existing
        ? settings.providers.map((entry) => (entry.id === provider.id ? provider : entry))
        : [...settings.providers, provider];
      agentProviderSettings = store.save({
        ...settings,
        providers,
        activeProviderId: settings.activeProviderId || provider.id,
      });
      cacheProviderSecrets(agentProviderSettings);
      workspaceRootCache = null;
      refreshAgentProviderStatus();
      broadcastCopilot();
      ensureDefaultAutomations();
      return { ok: true, config: agentConfigSnapshot() };
    } catch (error) {
      return {
        ok: false,
        error: errorMessage(error),
        config: agentConfigSnapshot(),
      };
    }
  });

  ipcMain.handle(IPC.agentProviderRemove, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const store = agentProviderStore;
    const settings = agentProviderSettings;
    if (!store || !settings) return { ok: false, error: 'provider-store-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const id = typeof record?.id === 'string' ? record.id.trim() : '';
    if (!id) return { ok: false, error: 'invalid-provider-id' };
    if (!settings.providers.some((entry) => entry.id === id)) {
      return { ok: false, error: 'provider-not-found' };
    }
    try {
      deleteProviderSecret(id);
    } catch (error) {
      console.warn(`[agent] could not delete credential for ${id}: ${redactText(String(error))}`);
    }
    const providers = settings.providers.filter((entry) => entry.id !== id);
    try {
      agentProviderSettings = store.save({
        ...settings,
        providers,
        activeProviderId: providers.some((entry) => entry.id === settings.activeProviderId)
          ? settings.activeProviderId
          : (providers[0]?.id ?? ''),
      });
      providerSecretCache.delete(id);
      localProviderReachable.delete(id);
      if (appPreferences.chatSelection?.providerId === id) {
        appPreferences = { ...appPreferences, chatSelection: null };
        persistAppPreferences();
      }
      workspaceRootCache = null;
      refreshAgentProviderStatus();
      broadcastCopilot();
      ensureDefaultAutomations();
      return { ok: true, config: agentConfigSnapshot() };
    } catch (error) {
      return { ok: false, error: errorMessage(error), config: agentConfigSnapshot() };
    }
  });

  ipcMain.handle(IPC.agentProviderSetActive, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const store = agentProviderStore;
    const settings = agentProviderSettings;
    if (!store || !settings) return { ok: false, error: 'provider-store-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const id = typeof record?.id === 'string' ? record.id.trim() : '';
    if (!settings.providers.some((entry) => entry.id === id)) {
      return { ok: false, error: 'provider-not-found' };
    }
    try {
      agentProviderSettings = store.save({ ...settings, activeProviderId: id });
      refreshAgentProviderStatus();
      broadcastCopilot();
      ensureDefaultAutomations();
      return { ok: true, config: agentConfigSnapshot() };
    } catch (error) {
      return { ok: false, error: errorMessage(error), config: agentConfigSnapshot() };
    }
  });

  ipcMain.handle(IPC.agentProviderTest, async (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const settings = agentProviderSettings;
    if (!settings) return { ok: false, error: 'provider-store-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const id = typeof record?.id === 'string' ? record.id.trim() : '';
    const provider = settings.providers.find((entry) => entry.id === id);
    if (!provider) return { ok: false, error: 'provider-not-found' };
    try {
      const result = await testProviderConnection(provider);
      refreshAgentProviderStatus();
      return result;
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  });

  ipcMain.handle(IPC.agentProviderSetSecret, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const settings = agentProviderSettings;
    if (!settings) return { ok: false, error: 'provider-store-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const id = typeof record?.id === 'string' ? record.id.trim() : '';
    const secret = typeof record?.secret === 'string' ? record.secret : '';
    const provider = settings.providers.find((entry) => entry.id === id);
    if (!provider) return { ok: false, error: 'provider-not-found' };
    try {
      if (secret) {
        writeProviderSecret(id, secret);
        providerSecretCache.set(id, secret);
      } else {
        deleteProviderSecret(id);
        providerSecretCache.delete(id);
      }
      refreshAgentProviderStatus();
      broadcastCopilot();
      return { ok: true, config: agentConfigSnapshot() };
    } catch (error) {
      return { ok: false, error: errorMessage(error), config: agentConfigSnapshot() };
    }
  });

  ipcMain.handle(IPC.agentChatConfigSet, (event, raw: unknown) => {
    if (!isTrusted(event)) return { ok: false, error: 'untrusted' };
    const store = agentProviderStore;
    const settings = agentProviderSettings;
    if (!store || !settings) return { ok: false, error: 'provider-store-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    if (!record) return { ok: false, error: 'invalid-input' };
    const personalityRaw = record.personality;
    const workingDirRaw = record.workingDir;
    let personality: ChatPersonality | undefined;
    if (personalityRaw !== undefined) {
      if (personalityRaw === null || typeof personalityRaw !== 'object') {
        return { ok: false, error: 'invalid-personality' };
      }
      const entry = personalityRaw as Record<string, unknown>;
      personality = {
        presetId: (typeof entry.presetId === 'string'
          ? entry.presetId
          : 'assistant') as ChatPersonality['presetId'],
        instructions: typeof entry.instructions === 'string' ? entry.instructions : null,
      };
    }
    let workingDir: string | null | undefined;
    if (workingDirRaw !== undefined) {
      if (workingDirRaw === null || workingDirRaw === '') {
        workingDir = null;
      } else if (typeof workingDirRaw === 'string') {
        const trimmed = workingDirRaw.trim();
        if (!path.isAbsolute(trimmed)) {
          return { ok: false, error: nt('settings.workingDirAbsolute') };
        }
        try {
          if (!fs.statSync(trimmed).isDirectory()) {
            return { ok: false, error: nt('settings.workingDirNotDir') };
          }
        } catch {
          return { ok: false, error: nt('settings.workingDirMissing') };
        }
        workingDir = trimmed;
      } else {
        return { ok: false, error: 'invalid-working-dir' };
      }
    }
    try {
      agentProviderSettings = store.save({
        ...settings,
        ...(personality ? { personality } : {}),
        ...(workingDir !== undefined ? { workingDir } : {}),
      });
      workspaceRootCache = null;
      refreshAgentProviderStatus();
      broadcastCopilot();
      ensureDefaultAutomations();
      return { ok: true, config: agentConfigSnapshot() };
    } catch (error) {
      return { ok: false, error: errorMessage(error), config: agentConfigSnapshot() };
    }
  });

  ipcMain.handle(IPC.agentWorkspacePick, async (event) => {
    if (!isTrusted(event))
      return { ok: false, error: 'untrusted' } satisfies AgentWorkspacePickResult;
    if (!win) return { ok: false, error: 'window-unavailable' } satisfies AgentWorkspacePickResult;
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory', 'createDirectory'],
    });
    return {
      ok: true,
      path: result.canceled ? null : (result.filePaths[0] ?? null),
    } satisfies AgentWorkspacePickResult;
  });

  ipcMain.handle(IPC.copilotGetState, (event) => {
    if (!isChatTrusted(event)) {
      return {
        ...copilotState(),
        available: false,
      };
    }
    return copilotState();
  });

  ipcMain.handle(IPC.copilotSend, async (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!copilotManager) return { ok: false, error: 'chat-unavailable' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const content = typeof record.content === 'string' ? record.content.trim() : '';
    if (!content) return { ok: false, error: 'message-required' };
    if (content.length > 20_000) return { ok: false, error: 'message-too-long' };
    try {
      await copilotManager.sendMessage(content, { interrupt: record.interrupt === true });
      broadcastCopilot();
      return { ok: true, state: copilotState() };
    } catch (error) {
      return { ok: false, error: String(error), state: copilotState() };
    }
  });

  ipcMain.handle(IPC.copilotControl, async (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!copilotManager) return { ok: false, error: 'chat-unavailable' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const action = (raw as Record<string, unknown>).action;
    const actions: CopilotAction[] = ['pause', 'resume', 'stop', 'takeover'];
    if (!actions.includes(action as CopilotAction)) {
      return { ok: false, error: 'invalid-action' };
    }
    try {
      if (action === 'pause') await copilotManager.pause();
      else if (action === 'resume') await copilotManager.resume();
      else if (action === 'stop') await copilotManager.stop();
      else await copilotManager.takeover();
      if (action === 'stop' || action === 'takeover') {
        approvalBroker?.dropAll(nt('copilot.droppedRunning'));
      }
      broadcastCopilot();
      return { ok: true, state: copilotState() };
    } catch (error) {
      return { ok: false, error: String(error), state: copilotState() };
    }
  });

  ipcMain.handle(IPC.copilotResolveApproval, (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!approvalBroker) return { ok: false, error: 'chat-unavailable' };
    const parsed = parseApprovalResolution(raw);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const resolved = approvalBroker.resolve(parsed.id, parsed.decision);
    broadcastCopilot();
    return resolved
      ? { ok: true, state: copilotState() }
      : { ok: false, error: 'approval-not-found', state: copilotState() };
  });

  const automationIpc = createAutomationIpcHandlers({
    getStore: () => automationTaskStore,
    getService: () => automationService,
    isTrusted,
    broadcast: broadcastAutomations,
    ensureSeeded: ensureDefaultAutomations,
  });

  ipcMain.handle(IPC.automationsList, automationIpc.list);
  ipcMain.handle(IPC.automationsCreate, automationIpc.create);
  ipcMain.handle(IPC.automationsUpdate, automationIpc.update);
  ipcMain.handle(IPC.automationsDelete, automationIpc.delete);
  ipcMain.handle(IPC.automationsRun, automationIpc.run);

  const toolCatalogIpc = createToolCatalogIpcHandlers({
    getDisabled: () => appPreferences.disabledTools,
    setDisabled: (disabled) => applyDisabledTools(disabled),
    isTrusted,
    broadcast: (snapshot) => broadcastTools(snapshot),
  });
  ipcMain.handle(IPC.toolsList, toolCatalogIpc.list);
  ipcMain.handle(IPC.toolsUpdate, toolCatalogIpc.update);

  const skillsIpc = createSkillsIpcHandlers({
    getRoot: () => resolveChatWorkspaceRoot(),
    getDisabled: () => appPreferences.disabledSkills,
    setDisabled: (names) => applyDisabledSkills(names),
    isTrusted,
    broadcast: (catalog) => broadcastSkills(catalog),
    pickSources: async (kind) => {
      if (!win) return [];
      const result = await dialog.showOpenDialog(
        win,
        kind === 'files'
          ? {
              properties: ['openFile', 'multiSelections'],
              filters: [{ name: 'Markdown', extensions: ['md'] }],
            }
          : { properties: ['openDirectory'] }
      );
      return result.canceled ? [] : result.filePaths;
    },
  });
  ipcMain.handle(IPC.skillsList, skillsIpc.list);
  ipcMain.handle(IPC.skillsUpdate, skillsIpc.update);
  ipcMain.handle(IPC.skillsImport, skillsIpc.import);
  ipcMain.handle(IPC.skillsRemove, skillsIpc.remove);

  ipcMain.handle(IPC.copilotThreads, (event) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!chatStore) return { ok: false, error: 'chat-unavailable' };
    return { ok: true, threads: chatStore.listThreads() };
  });

  ipcMain.handle(IPC.copilotCreateThread, (event) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!chatStore) return { ok: false, error: 'chat-unavailable' };
    try {
      chatStore.createThread();
      rememberChatThread();
      broadcastCopilot();
      return { ok: true, state: copilotState() };
    } catch (error) {
      return { ok: false, error: String(error), state: copilotState() };
    }
  });

  ipcMain.handle(IPC.copilotSwitchThread, (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!chatStore) return { ok: false, error: 'chat-unavailable' };
    const id = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).id : null;
    if (typeof id !== 'string' || !id) return { ok: false, error: 'invalid-thread' };
    try {
      chatStore.switchThread(id);
      rememberChatThread();
      broadcastCopilot();
      return { ok: true, state: copilotState() };
    } catch {
      return { ok: false, error: 'thread-not-found', state: copilotState() };
    }
  });

  ipcMain.handle(IPC.copilotRenameThread, (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!chatStore) return { ok: false, error: 'chat-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const id = record?.id;
    const title = record?.title;
    if (typeof id !== 'string' || !id) return { ok: false, error: 'invalid-thread' };
    if (typeof title !== 'string') return { ok: false, error: 'invalid-title' };
    try {
      chatStore.renameThread(id, title);
      broadcastCopilot();
      return { ok: true, state: copilotState() };
    } catch (error) {
      return { ok: false, error: String(error), state: copilotState() };
    }
  });

  ipcMain.handle(IPC.copilotPinThread, (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!chatStore) return { ok: false, error: 'chat-unavailable' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const id = record?.id;
    const pinned = record?.pinned;
    if (typeof id !== 'string' || !id) return { ok: false, error: 'invalid-thread' };
    if (typeof pinned !== 'boolean') return { ok: false, error: 'invalid-pinned' };
    try {
      chatStore.pinThread(id, pinned);
      broadcastCopilot();
      return { ok: true, state: copilotState() };
    } catch (error) {
      return { ok: false, error: String(error), state: copilotState() };
    }
  });

  ipcMain.handle(IPC.copilotListModels, (event) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    const models: CopilotModelOption[] = [];
    for (const provider of agentProviderSettings?.providers ?? []) {
      for (const model of provider.models) {
        models.push({
          providerId: provider.id,
          providerName: provider.name,
          modelId: model.id,
          label: `${provider.name} · ${model.name ?? model.id}`,
          vision: appearsVisionModel(model.id, model.name),
        });
      }
    }
    return { ok: true, models, selection: effectiveChatSelection() };
  });

  ipcMain.handle(IPC.copilotSetModel, (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    if (!agentHost) {
      return { ok: false, error: 'chat-unavailable', state: copilotState() };
    }
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const providerId = typeof record?.providerId === 'string' ? record.providerId.trim() : '';
    const modelId = typeof record?.modelId === 'string' ? record.modelId.trim() : '';
    if (!providerId || !modelId || modelId.length > 200) {
      return { ok: false, error: 'invalid-model', state: copilotState() };
    }
    const provider = agentProviderSettings?.providers.find((entry) => entry.id === providerId);
    if (!provider || !provider.models.some((model) => model.id === modelId)) {
      return { ok: false, error: 'invalid-model', state: copilotState() };
    }
    appPreferences = {
      ...appPreferences,
      chatSelection: { providerId, modelId },
    };
    persistAppPreferences();
    refreshAgentProviderStatus();
    broadcastCopilot();
    return { ok: true, state: copilotState() };
  });

  ipcMain.handle(IPC.copilotSetPermissionMode, (event, raw: unknown) => {
    if (!isChatTrusted(event)) return { ok: false, error: 'untrusted' };
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
    const mode = record?.mode;
    if (!isChatPermissionMode(mode)) {
      return { ok: false, error: 'invalid-mode', state: copilotState() };
    }
    appPreferences = { ...appPreferences, chatPermissionMode: mode };
    persistAppPreferences();
    broadcastCopilot();
    return { ok: true, state: copilotState() };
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

const WINDOW_REVEAL_TIMEOUT_MS = 1500;

/**
 * `BaseWindow` has no `ready-to-show`; approximate the chrome view's first
 * committed frame and fall back to a timeout so a stalled load cannot hide the
 * window forever.
 */
function waitForFirstPaint(contents: WebContents): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, WINDOW_REVEAL_TIMEOUT_MS);
    contents.once('destroyed', finish);
    contents.once('did-finish-load', () => {
      void contents
        .executeJavaScript(
          'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))'
        )
        .catch(() => undefined)
        .then(finish);
    });
  });
}

async function createWindow(): Promise<void> {
  const primaryDisplay = screen.getPrimaryDisplay();
  const workAreas = [
    primaryDisplay.workArea,
    ...screen
      .getAllDisplays()
      .filter((display) => display.id !== primaryDisplay.id)
      .map((display) => display.workArea),
  ];
  const initialBounds = resolveWindowBounds(rememberedWindowState, workAreas);
  lastNormalBounds = initialBounds;
  const restoreFullscreen = rememberedWindowState?.fullscreen === true;

  const glassBackend = bootGlassBackend();
  const glassActive = glassBackend !== 'opaque';
  console.log(
    `[glass] backend=${glassBackend} liquid=${glassSupport.liquid} reduceTransparency=${glassSupport.reduceTransparency}`
  );

  win = new BaseWindow({
    x: initialBounds.x,
    y: initialBounds.y,
    width: initialBounds.width,
    height: initialBounds.height,
    title: APP_DISPLAY_NAME,
    show: false,
    transparent: glassActive,
    backgroundColor: glassActive ? '#00000000' : THEME_WINDOW_BACKGROUNDS[bootThemeResolved],
    ...(glassActive && glassBackend === 'vibrancy'
      ? { vibrancy: 'under-window' as const, visualEffectState: 'followWindow' as const }
      : {}),
    ...(restoreFullscreen ? { fullscreen: true } : {}),
    ...(CUSTOM_TITLEBAR
      ? {
          titleBarStyle: 'hiddenInset' as const,
          trafficLightPosition: { x: 16, y: 16 },
        }
      : {}),
  });
  if (rememberedWindowState?.maximized && !restoreFullscreen) win.maximize();

  backdropView = new View();
  backdropView.setBackgroundColor(THEME_WINDOW_BACKGROUNDS[bootThemeResolved]);
  win.contentView.addChildView(backdropView);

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
  chromeView.setBackgroundColor('#00000000');
  chromeView.webContents.on('did-finish-load', () => {
    broadcastWindowChrome();
    broadcastGlass();
  });
  chromeView.webContents.on('did-start-loading', () => {
    if (!chromePopoverOpen) return;
    chromePopoverOpen = false;
    if (pendingPermissions.size === 0 && pendingConfirmations.size === 0) {
      attachActiveContent(false);
    }
  });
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
      void tab.view.webContents
        .loadURL(url)
        .catch((error) => console.warn('[session] restore tab load failed', url, error));
    }
  }
  const restoredActivePage =
    restoredPages[Math.min(restoredPages.length - 1, restored?.activePageIndex ?? 0)] ?? firstPage;
  lastPageTabId = restoredActivePage.id;

  hardenChromeView(chromeView);

  chatSidecar = new ChatWindowHost({
    getMainWindow: () => win,
    loadContent: (contents) => loadUiPage(contents, CHAT_PAGE),
    backgroundColor:
      glassActive && glassBackend === 'vibrancy'
        ? '#00000000'
        : THEME_WINDOW_BACKGROUNDS[bootThemeResolved],
    glassBackend,
    glassTint: glassTint(bootThemeResolved),
    onGeometryChange: () => evaluateChatPresentation(),
  });
  mainGlass =
    glassBackend === 'liquid' ? createGlassController(win, glassTint(bootThemeResolved)) : null;

  const userData = app.getPath('userData');
  const sink = backendManager
    ? new VfsCaptureSink(backendManager.client)
    : new FileCaptureSink(path.join(userData, 'captures'));
  captureManager = new CaptureManager({
    sink,
    muxer: new FfmpegMuxer(path.join(userData, 'capture-temp')),
    onState: (snapshot) => {
      const isCapturing = snapshot.status === 'active';
      const wasCapturing = capturingTabs.has(snapshot.tabId);
      if (isCapturing !== wasCapturing) {
        if (isCapturing) capturingTabs.add(snapshot.tabId);
        else capturingTabs.delete(snapshot.tabId);
        publishTabs();
      }
      broadcastToUi(EVENTS.captureState, snapshot);
    },
  });

  registerIpc();
  installMenu();

  attachActiveContent(false);
  prepareOmniboxOverlay();

  win.on('resize', () => {
    layout();
    evaluateChatPresentation();
  });
  screen.on('display-metrics-changed', () => {
    layout();
  });
  win.on('resized', trackNormalWindowGeometry);
  win.on('moved', trackNormalWindowGeometry);
  win.on('maximize', scheduleWindowStateSave);
  win.on('unmaximize', scheduleWindowStateSave);
  win.on('blur', hideOmniboxOverlay);
  win.on('enter-full-screen', () => {
    applyGlassWindowMode();
    broadcastWindowChrome();
    evaluateChatPresentation();
    scheduleWindowStateSave();
  });
  win.on('leave-full-screen', () => {
    applyGlassWindowMode();
    broadcastWindowChrome();
    evaluateChatPresentation();
    scheduleWindowStateSave();
  });
  win.on('close', () => {
    mainGlass?.dispose();
    mainGlass = null;
    saveBrowserSessionNow();
    saveWindowStateNow();
  });
  win.on('closed', () => {
    void captureManager?.stopAll();
    captureManager = null;
    mainGlass?.dispose();
    mainGlass = null;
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
    if (omniboxView && !omniboxView.webContents.isDestroyed()) {
      omniboxView.webContents.close();
    }
    omniboxView = null;
    omniboxViewAttached = false;
    omniboxRect = null;
    omniboxSuggestions = [];
    omniboxInline = null;
    win = null;
    chromeView = null;
    backdropView = null;
    chatSidecar?.destroy();
    chatSidecar = null;
    tabRuntime.clear();
  });

  const chromeFirstFrame = waitForFirstPaint(chromeView.webContents);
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
  evaluateChatPresentation({ animate: true, focus: false });

  void chromeFirstFrame.then(() => {
    if (!win || win.isDestroyed()) return;
    win.show();
    win.focus();
  });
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
    setNativeLocale(appPreferences.language);
    rememberedWindowState = loadWindowState(windowStatePath());
    bootThemeResolved = applyNativeTheme(appPreferences.themeMode);
    historyStore = openHistoryStore();
    activeSection = appPreferences.activeSection;
    navCollapsed = appPreferences.navCollapsed;
    panelState = {
      chatOpen: appPreferences.chatOpen,
      captureOpen: appPreferences.captureOpen,
      chatDock: 'off',
    };
    applyLoginItem();
    agentRunStore = openAgentRunStore();
    if (agentRunStore) {
      agentRunManager = new AgentRunManager({
        store: agentRunStore,
        onEvent: (event) => {
          broadcastToUi(EVENTS.agentEvent, event);
          copilotManager?.handleRunEvent(event);
          automationService?.handleRunEvent(event);
          if (isTerminalRunStatus(event.run.status)) agentRunTargetTabId = null;
          dockIndicator?.update(agentRunManager?.getActiveRun() ?? null);
          updateTrayMenu();
        },
      });
      dockIndicator = new AgentDockIndicator(createDockAdapter());
      dockIndicator.update(agentRunManager.getActiveRun());

      chatStore = new ChatStore(agentRunStore);
      if (appPreferences.activeChatThread) {
        try {
          chatStore.switchThread(appPreferences.activeChatThread);
        } catch {
          console.warn('[copilot] saved chat thread no longer exists; keeping default');
        }
      }

      approvalBroker = new CopilotApprovalBroker({
        getMode: () => appPreferences.chatPermissionMode,
        resolveThreadForRun: (runId) => {
          const turn = chatStore?.turnForRun(runId);
          if (turn) return turn.threadId;
          const run = agentRunManager?.getRun(runId);
          const threadId = run?.metadata?.chatThreadId;
          return typeof threadId === 'string' ? threadId : null;
        },
        onChange: () => broadcastCopilot(),
        onError: (error, context) =>
          console.error(`[copilot] ${context}: ${redactText(String(error))}`),
      });

      copilotManager = new CopilotManager({
        chat: chatStore,
        manager: agentRunManager,
        prepareRun: async () => {
          const chat = chatSelectionStatus();
          if (!chat.available) {
            return { error: chat.reason ?? nt('copilot.unavailable') };
          }
          const tab = activePageTab();
          let targetUrl: string | null = null;
          try {
            targetUrl = tab ? tab.view.webContents.getURL() || null : null;
          } catch {
            targetUrl = null;
          }
          return { profile: agentProfile, targetUrl };
        },
        onUpdate: () => broadcastCopilot(),
        onError: (error, context) =>
          console.error(`[copilot] ${context}: ${redactText(String(error))}`),
      });
      copilotManager.recoverInterrupted();
      broadcastCopilot();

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
        if (!captureManager) throw new Error('Capture service is unavailable');
        return captureManager.saveSelected(
          tab.id,
          createLocalCaptureTarget(tab.view.webContents, 'agent'),
          candidates
        );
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

      policy.setToolSurface(
        AGENT_TOOL_SURFACE_NAMES,
        (name) => !appPreferences.disabledTools.includes(name)
      );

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
        resolveVisionTarget: (runId) => {
          const run = agentRunManager?.getRun(runId);
          const taskId = run?.metadata?.taskId;
          if (typeof taskId !== 'string' || !taskId) {
            throw new Error(nt('automation.error.processMediaOnly'));
          }
          const task = automationTaskStore?.get(taskId);
          if (!task) throw new Error(nt('automation.error.taskMissing'));
          const provider = agentProviderSettings?.providers.find(
            (entry) => entry.id === task.providerId
          );
          if (!provider) throw new Error(nt('automation.error.taskProviderMissing'));
          return resolveTaskVisionTarget(task.modelId, provider);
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
        ...mediaTools.manifests.filter((tool) => tool.name !== 'process_media'),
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
      agentProviderStore = providerStore;
      let settings: AgentProviderSettings | null = null;
      try {
        settings = providerStore.ensureDefault();
        agentProviderSettings = settings;
        cacheProviderSecrets(settings);
        migrateLegacyChatModel(settings);
      } catch (error) {
        console.warn('[agent] provider config invalid:', redactText(String(error)));
      }

      const chat = chatStore;
      const agentManager = agentRunManager;
      const copilot = copilotManager;
      if (chat && agentManager && copilot) {
        automationTaskStore = new AutomationTaskStore({
          store: agentRunStore,
          getSettings: () => agentProviderSettings,
        });
        automationService = new AutomationService({
          store: automationTaskStore,
          chat,
          manager: agentManager,
          copilot,
          getSettings: () => agentProviderSettings,
          checkProvider: (task: AutomationTask) => {
            if (!agentHost) return nt('settings.providerReason.runtimeNotReady');
            const current = agentProviderSettings;
            if (!current) return nt('settings.providerReason.noProvider');
            const provider = current.providers.find((entry) => entry.id === task.providerId);
            if (!provider) return nt('settings.providerReason.providerMissing');
            if (!provider.models.some((model) => model.id === task.modelId)) {
              return nt('settings.providerReason.modelMismatch');
            }
            const availability = providerAvailability(provider);
            return availability.reason ? nt(PROVIDER_REASON_KEYS[availability.reason]) : null;
          },
          onChanged: () => {
            broadcastAutomations();
            broadcastCopilot();
          },
        });
        automationScheduler = new AutomationScheduler({
          store: automationTaskStore,
          service: automationService,
        });
        ensureDefaultAutomations();
      }

      const activeProvider =
        settings?.providers.find((entry) => entry.id === settings?.activeProviderId) ??
        settings?.providers[0] ??
        null;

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

      if (activeProvider && settings) {
        agentUsingFallback = false;
        const hostSecret = isLocalBaseUrl(activeProvider.baseUrl)
          ? 'local'
          : (providerSecretCache.get(activeProvider.id) ?? null);
        agentHost = new PiAgentHost({
          manager: agentRunManager,
          createTransport: createElectronPiWorkerTransport,
          workerPath: path.join(__dirname, '..', 'pi-worker', 'agent-worker.mjs'),
          agentDir: path.join(app.getPath('userData'), 'agent'),
          provider: providerStore.providerConfig(activeProvider),
          modelId: activeProvider.models[0]?.id ?? DEFAULT_PI_AGENT_MODEL,
          systemPrompt: buildCaptureAgentPrompt(settings.extraInstructions),
          env: hostSecret ? { [PI_PROVIDER_API_KEY_ENV]: hostSecret } : undefined,
          tools: toolManifests,
          toolHandlers: {
            ...toolHandlers,
            ...createWorkspaceTools(() => {
              const root = resolveChatWorkspaceRoot();
              if (!root) throw new Error('AI workspace is unavailable');
              return root;
            }).handlers,
          },
          toolGuard: (toolName) => policy.assertToolAllowed(toolName),
          resolveRunConfig: (run) => {
            if (run.metadata?.origin === 'automation') {
              const taskId = run.metadata.taskId;
              if (typeof taskId !== 'string' || !taskId)
                throw new Error(nt('automation.error.taskIdMissing'));
              const task = automationTaskStore?.get(taskId);
              if (!task) throw new Error(nt('automation.error.taskMissing'));
              const current = agentProviderSettings;
              if (!current) throw new Error(nt('automation.error.noUsableProvider'));
              const provider = current.providers.find((entry) => entry.id === task.providerId);
              if (!provider) throw new Error(nt('automation.error.taskProviderMissing'));
              if (!provider.models.some((model) => model.id === task.modelId)) {
                throw new Error(nt('automation.error.taskModelMissing'));
              }
              if (providerRequiresConsent(provider) && !provider.consent?.granted) {
                throw new Error(nt('automation.error.consentRequired'));
              }
              const local = isLocalBaseUrl(provider.baseUrl);
              const secret = local ? null : providerSecretCache.get(provider.id);
              if (!local && !secret) throw new Error(nt('automation.error.secretMissing'));
              const root = resolveChatWorkspaceRoot();
              let workspaceContext = null;
              let skills: WorkspaceSkill[] | null = null;
              if (root) {
                try {
                  workspaceContext = loadWorkspaceContext(root);
                } catch {
                  workspaceContext = null;
                }
                try {
                  skills = filterEnabledSkills(
                    loadWorkspaceSkills(root).skills,
                    appPreferences.disabledSkills
                  );
                } catch {
                  skills = null;
                }
              }
              return {
                systemPrompt: buildCopilotPrompt({
                  personality: current.personality,
                  skills,
                  workspaceContext,
                }),
                agentDirSuffix: 'automation',
                provider: providerStore.providerConfig(provider),
                modelId: task.modelId,
                env: secret ? { [PI_PROVIDER_API_KEY_ENV]: secret } : undefined,
                tools: filterEnabledTools(
                  [
                    ...DEFAULT_PI_TOOLS,
                    ...READ_ONLY_WORKSPACE_TOOL_MANIFESTS,
                    PROCESS_MEDIA_TOOL_MANIFEST,
                  ],
                  disabledToolSet()
                ),
              };
            }
            if (run.metadata?.origin !== 'copilot') {
              return { tools: filterEnabledTools(toolManifests, disabledToolSet()) };
            }
            const current = agentProviderSettings;
            const selection = effectiveChatSelection();
            if (!current || !selection) throw new Error(nt('automation.error.noUsableProvider'));
            const provider = current.providers.find((entry) => entry.id === selection.providerId);
            if (!provider) throw new Error(nt('settings.providerReason.providerMissing'));
            if (providerRequiresConsent(provider) && !provider.consent?.granted) {
              throw new Error(nt('automation.error.consentRequired'));
            }
            const local = isLocalBaseUrl(provider.baseUrl);
            const secret = local ? null : providerSecretCache.get(provider.id);
            if (!local && !secret) throw new Error(nt('automation.error.secretMissing'));
            const root = resolveChatWorkspaceRoot();
            let workspaceContext = null;
            let skills: WorkspaceSkill[] | null = null;
            if (root) {
              try {
                workspaceContext = loadWorkspaceContext(root);
              } catch {
                workspaceContext = null;
              }
              try {
                skills = filterEnabledSkills(
                  loadWorkspaceSkills(root).skills,
                  appPreferences.disabledSkills
                );
              } catch {
                skills = null;
              }
            }
            const workspaceTools = createWorkspaceTools(() => {
              const currentRoot = resolveChatWorkspaceRoot();
              if (!currentRoot) throw new Error('AI workspace is unavailable');
              return currentRoot;
            });
            return {
              systemPrompt: buildCopilotPrompt({
                personality: current.personality,
                skills,
                workspaceContext,
              }),
              agentDirSuffix: 'copilot',
              provider: providerStore.providerConfig(provider),
              modelId: selection.modelId,
              env: secret ? { [PI_PROVIDER_API_KEY_ENV]: secret } : undefined,
              tools: filterEnabledTools(
                [...toolManifests, ...workspaceTools.manifests],
                disabledToolSet()
              ),
            };
          },
          toolApproval: (request) => {
            const manager = agentRunManager;
            let run;
            try {
              run = manager?.getRun(request.runId);
            } catch {
              run = undefined;
            }
            if (run?.metadata?.origin === 'automation') {
              return automationToolApproval(request.toolName);
            }
            const broker = approvalBroker;
            if (!broker || !manager || !run || run.metadata?.origin !== 'copilot') {
              return { allow: true };
            }
            return broker.gate(request);
          },
          onText: ({ delta }) => broadcastToChat(EVENTS.copilotDelta, delta),
          onAgentEnd: ({ runId, text }) => copilotManager?.handleAssistantText(runId, text),
        });
        broadcastCopilot();
        const fallbackDriver = new FallbackAgentDriver({
          primary: agentHost,
          fallback: ruleDriver,
          onFallback: (error, run) => {
            agentUsingFallback = true;
            console.warn(
              `[agent] Pi unavailable for ${run.id}; using rule fallback: ${redactText(String(error))}`
            );
            if (run.metadata?.origin === 'copilot') return;
            refreshAgentProviderStatus();
          },
        });
        agentRunManager.setDriver(fallbackDriver);
        console.info(
          `[agent] host provider=${activeProvider.id} model=${activeProvider.models[0]?.id ?? '?'}`
        );
      } else {
        agentUsingFallback = true;
        agentRunManager.setDriver(ruleDriver);
        console.info('[agent] no provider configured; using rule-based fallback');
      }

      refreshAgentProviderStatus();

      if (activeProvider && isLocalBaseUrl(activeProvider.baseUrl)) {
        providerCheckTimer = setInterval(() => {
          void checkActiveProvider();
        }, 60_000);
        providerCheckTimer.unref?.();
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
    backendManager = new BackendManager({
      wsPort: BACKEND_WS_PORT,
      httpPort: BACKEND_HTTP_PORT,
      profile: DESKTOP_PROFILE.profile,
      dataHomePath: DESKTOP_PROFILE.dataHomePath,
      allowRealData: app.isPackaged,
      onState: (state) => {
        broadcastToUi(EVENTS.backendState, state);
        if (state.status === 'running') void syncCaptureConfigFromApp();
      },
      onEvent: (event) => {
        broadcastToUi(EVENTS.backendEvent, event);
        automationScheduler?.handleBackendEvent(event);
      },
    });
    backendManager.start();
    automationScheduler?.start();

    const mediaWorkspace = () => backendManager?.getInfo().workspacePath;
    registerMediaProtocol(session.fromPartition('persist:ui').protocol, mediaWorkspace);
    registerMediaProtocol(session.fromPartition(SHARED_PARTITION).protocol, mediaWorkspace);

    await createWindow();
    crashGuard.setPhase('ready');
    setupTray();
    setupAutoUpdates();
  });
}

app.on('activate', () => {
  if (!win) void createWindow();
  else showMainWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});

const GPU_CRASH_COOLDOWN_MS = 60_000;
let lastGpuCrashAt = 0;
let gpuRelaunchAlertOpen = false;

app.on('child-process-gone', (_event, details) => {
  if (details.type !== 'GPU') return;
  recordCrash({
    processRole: 'gpu',
    kind: 'child-process-gone',
    reason: details.reason,
    exitCode: details.exitCode,
  });
  const now = Date.now();
  if (now - lastGpuCrashAt > GPU_CRASH_COOLDOWN_MS) {
    lastGpuCrashAt = now;
    return;
  }
  if (gpuRelaunchAlertOpen) return;
  gpuRelaunchAlertOpen = true;
  lastGpuCrashAt = now;
  void dialog
    .showMessageBox({
      type: 'warning',
      message: nt('diagnostics.gpuCrash.message'),
      detail: nt('diagnostics.gpuCrash.detail'),
      buttons: [nt('diagnostics.gpuCrash.ok')],
    })
    .finally(() => {
      gpuRelaunchAlertOpen = false;
    });
});

app.on('will-quit', () => {
  if (providerCheckTimer) {
    clearInterval(providerCheckTimer);
    providerCheckTimer = null;
  }
  if (sessionSaveTimer) {
    clearTimeout(sessionSaveTimer);
    sessionSaveTimer = null;
  }
  if (windowStateSaveTimer) {
    clearTimeout(windowStateSaveTimer);
    windowStateSaveTimer = null;
  }
  saveBrowserSessionNow();
  sessionReady = false;
  historyStore?.close();
  historyStore = null;
  stopAutoUpdates();
  tray?.destroy();
  tray = null;
  dockIndicator?.dispose();
  dockIndicator = null;
  signInMonitor?.dispose();
  signInMonitor = null;
  approvalBroker?.dropAll(nt('copilot.droppedExit'));
  approvalBroker = null;
  automationScheduler?.stop();
  automationScheduler = null;
  automationService = null;
  automationTaskStore = null;
  copilotManager = null;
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
    if (captureManager) {
      await captureManager.stopAll().catch(() => undefined);
    }
    await manager.stop();
    app.quit();
  })();
});
