import type {
  CaptureSessionSnapshot,
  MediaCandidate,
  PageScanResult,
  VideoMode,
} from '../capture/types';
import type { AgentProfile } from '../session/profiles';
import type { AgentRun, AgentRunEvent, AgentRunEventRecord, AgentStep } from '../agent/types';
import type { ChatDock, SectionId } from '../window/layout';
import type { ChatSnapshot, ChatThread } from '../copilot/types';

export type { CaptureSessionSnapshot, MediaCandidate, PageScanResult, VideoMode };

export interface CaptureStateSnapshot extends CaptureSessionSnapshot {
  tabId: string | null;
}
export type { SectionId };
export type { ChatDock };
export type { AgentProfile };
export type { AgentRun, AgentRunEvent, AgentRunEventRecord, AgentStep };
export type {
  ChatMessage,
  ChatSnapshot,
  ChatThread,
  ChatToolCard,
  ChatTurn,
  ChatTurnStatus,
  ChatTurnView,
} from '../copilot/types';
export type {
  BackendEvent,
  BackendInfo,
  BackendRequestResult,
  BackendState,
} from '../backend/types';

export const IPC = {
  navigate: 'desktop:navigate',
  back: 'desktop:back',
  forward: 'desktop:forward',
  reload: 'desktop:reload',
  stop: 'desktop:stop',
  getState: 'desktop:get-state',
  openDevTools: 'desktop:open-devtools',
  captureStart: 'desktop:capture-start',
  captureStop: 'desktop:capture-stop',
  captureSetVideoMode: 'desktop:capture-set-video-mode',
  captureSetGapFill: 'desktop:capture-set-gap-fill',
  captureGetState: 'desktop:capture-get-state',
  captureScan: 'desktop:capture-scan',
  captureSaveCandidates: 'desktop:capture-save-candidates',
  backendGetState: 'desktop:backend-get-state',
  backendGetInfo: 'desktop:backend-get-info',
  backendRequest: 'desktop:backend-request',
  backendRestart: 'desktop:backend-restart',
  openLibrary: 'desktop:open-library',
  download: 'desktop:download',
  viewSwitch: 'desktop:view-switch',
  sessionGetInfo: 'desktop:session-get-info',
  sessionSetProfile: 'desktop:session-set-profile',
  clearSiteData: 'desktop:clear-site-data',
  agentGetState: 'desktop:agent-get-state',
  agentStart: 'desktop:agent-start',
  agentPause: 'desktop:agent-pause',
  agentResume: 'desktop:agent-resume',
  agentStop: 'desktop:agent-stop',
  agentTakeover: 'desktop:agent-takeover',
  agentGetEvents: 'desktop:agent-get-events',
  agentListRuns: 'desktop:agent-list-runs',
  agentGetRunDetail: 'desktop:agent-get-run-detail',
  tabsGetState: 'desktop:tabs-get-state',
  tabCreate: 'desktop:tab-create',
  tabClose: 'desktop:tab-close',
  tabActivate: 'desktop:tab-activate',
  permissionRespond: 'desktop:permission-respond',
  findStart: 'desktop:find-start',
  findStop: 'desktop:find-stop',
  findNext: 'desktop:find-next',
  findPrevious: 'desktop:find-previous',
  zoomGet: 'desktop:zoom-get',
  zoomSet: 'desktop:zoom-set',
  zoomReset: 'desktop:zoom-reset',
  agentCheckProvider: 'desktop:agent-check-provider',
  copilotGetState: 'desktop:copilot-get-state',
  copilotSend: 'desktop:copilot-send',
  copilotControl: 'desktop:copilot-control',
  copilotThreads: 'desktop:copilot-threads',
  copilotCreateThread: 'desktop:copilot-create-thread',
  copilotSwitchThread: 'desktop:copilot-switch-thread',
  copilotRenameThread: 'desktop:copilot-rename-thread',
  copilotPinThread: 'desktop:copilot-pin-thread',
  copilotListModels: 'desktop:copilot-list-models',
  copilotSetModel: 'desktop:copilot-set-model',
  copilotSetPermissionMode: 'desktop:copilot-set-permission-mode',
  copilotResolveApproval: 'desktop:copilot-resolve-approval',
  confirmRespond: 'desktop:confirm-respond',
  appSetPanelState: 'desktop:app-set-panel-state',
  appGetPanelState: 'desktop:app-get-panel-state',
  appGetPreferences: 'desktop:app-get-preferences',
  appSetTheme: 'desktop:app-set-theme',
  appSetLaunchAtLogin: 'desktop:app-set-launch-at-login',
  sectionGetState: 'desktop:section-get-state',
  sectionActivate: 'desktop:section-activate',
  libraryToolbarGet: 'desktop:library-toolbar-get',
  libraryToolbarPublish: 'desktop:library-toolbar-publish',
  libraryToolbarCommand: 'desktop:library-toolbar-command',
  navSetCollapsed: 'desktop:nav-set-collapsed',
  windowGetChrome: 'desktop:window-get-chrome',
  windowGetGlass: 'desktop:window-get-glass',
  windowToggleZoom: 'desktop:window-toggle-zoom',
  chromePopover: 'desktop:chrome-popover',
  omniboxQuery: 'desktop:omnibox-query',
  omniboxSnapshot: 'desktop:omnibox-snapshot',
  omniboxAccept: 'desktop:omnibox-accept',
  omniboxHighlight: 'desktop:omnibox-highlight',
  omniboxClose: 'desktop:omnibox-close',
  omniboxRemoveHistory: 'desktop:omnibox-remove-history',
  omniboxClearHistory: 'desktop:omnibox-clear-history',
  omniboxSetSearchEngine: 'desktop:omnibox-set-search-engine',
} as const;

export const EVENTS = {
  state: 'desktop:state',
  focusAddressBar: 'desktop:focus-address-bar',
  captureState: 'desktop:capture-state',
  backendState: 'desktop:backend-state',
  backendEvent: 'desktop:backend-event',
  agentEvent: 'desktop:agent-event',
  agentProvider: 'desktop:agent-provider',
  tabs: 'desktop:tabs',
  permissionRequest: 'desktop:permission-request',
  permissionResolved: 'desktop:permission-resolved',
  copilot: 'desktop:copilot',
  copilotDelta: 'desktop:copilot-delta',
  copilotThinkingDelta: 'desktop:copilot-thinking-delta',
  panels: 'desktop:panels',
  confirmRequest: 'desktop:confirm-request',
  confirmResolved: 'desktop:confirm-resolved',
  findResult: 'desktop:find-result',
  focusFind: 'desktop:focus-find',
  zoom: 'desktop:zoom',
  section: 'desktop:section',
  libraryToolbar: 'desktop:library-toolbar',
  libraryToolbarCommand: 'desktop:library-toolbar-command-event',
  windowChrome: 'desktop:window-chrome',
  glass: 'desktop:glass',
  omniboxResults: 'desktop:omnibox-results',
  omniboxHighlight: 'desktop:omnibox-highlight-event',
  omniboxClosed: 'desktop:omnibox-closed',
} as const;

export interface NavigationState {
  url: string;
  title: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  error: string | null;
  view: 'page';
}

export interface SessionInfo {
  view: 'page';
  profile: AgentProfile;
  sharedPartition: string;
  agentPartition: string;
}

export interface BrowserTabState {
  id: string;
  title: string;
  url: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  error: string | null;
  active: boolean;
  closable: boolean;
  owner: 'user' | 'agent';
}

export interface TabsState {
  tabs: BrowserTabState[];
  activeTabId: string | null;
}

export interface SectionSummary {
  id: SectionId;
  title: string;
}

export interface SectionState {
  activeSection: SectionId;
  navCollapsed: boolean;
  sections: SectionSummary[];
}

export interface SectionActionResult {
  ok: boolean;
  error?: string;
  section?: SectionState;
}

export type LibraryViewState = 'active' | 'trash';

/**
 * Status controls the media library publishes for the title band. The title
 * band lives in the trusted chrome view, while the library renders in its own
 * section view, so the main process relays this state between the two.
 */
export interface LibraryToolbarState {
  ready: boolean;
  view: LibraryViewState;
  total: number;
  trashCount: number;
  trashSize: number;
  vfsConnected: boolean;
}

export type LibraryToolbarCommand = { type: 'set-view'; view: LibraryViewState };

export interface TabCreateInput {
  url?: string | null;
}

export interface TabActionResult {
  ok: boolean;
  error?: string;
  state?: TabsState;
  info?: SessionInfo;
}

export interface PermissionRequestState {
  id: string;
  permission: string;
  origin: string;
  requestingUrl: string;
}

export interface FindResultState {
  activeTabId: string | null;
  requestId: number;
  matches: number;
  activeMatchOrdinal: number;
  finalUpdate: boolean;
}

export interface ZoomState {
  level: number;
  percent: number;
}

export type SearchEngineId = 'google' | 'bing' | 'duckduckgo' | 'baidu';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface ThemeStateInput {
  mode: ThemeMode;
  resolved: 'light' | 'dark';
}

export interface AppPreferences {
  launchAtLogin: boolean;
  chatOpen: boolean;
  activeChatThread: string | null;
  chatModel: string | null;
  chatPermissionMode: ChatPermissionMode;
  captureOpen: boolean;
  activeSection: SectionId;
  navCollapsed: boolean;
  searchEngine: SearchEngineId;
  themeMode: ThemeMode;
}

export interface OmniboxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type OmniboxSuggestionKind = 'search' | 'url' | 'tab' | 'history';

export interface OmniboxSuggestion {
  id: string;
  kind: OmniboxSuggestionKind;
  title: string;
  url?: string;
  tabId?: string;
  subtitle?: string;
}

export interface OmniboxResults {
  suggestions: OmniboxSuggestion[];
  inline: string | null;
  query?: string;
}

export interface OmniboxQueryInput {
  query: string;
  rect: OmniboxRect;
}

export interface OmniboxQueryResult extends IpcResult, OmniboxResults {}

export interface OmniboxSnapshotResult extends IpcResult, OmniboxResults {
  selectedIndex: number;
  visible: boolean;
  bounds?: OmniboxRect;
  topmost?: boolean;
}

export interface OmniboxAcceptInput {
  id?: string;
  index?: number;
  newTab?: boolean;
}

export interface OmniboxHighlightInput {
  index: number;
}

export interface OmniboxHistoryInput {
  url: string;
}

export interface OmniboxSearchEngineInput {
  engine: SearchEngineId;
}

export interface OmniboxPreferenceResult extends IpcResult {
  preferences?: AppPreferences;
}

export function isSearchEngineId(value: unknown): value is SearchEngineId {
  return value === 'google' || value === 'bing' || value === 'duckduckgo' || value === 'baidu';
}

export interface PanelState {
  chatOpen: boolean;
  captureOpen: boolean;
  chatDock: ChatDock;
}

export interface PanelStateResult extends IpcResult {
  panels?: PanelState;
}

export interface WindowChromeState {
  fullscreen: boolean;
  customTitlebar: boolean;
}

/** macOS translucent-material backend currently driving the window. */
export type GlassBackend = 'liquid' | 'vibrancy' | 'opaque';

export interface GlassState {
  /** True when the native material is visible behind the chrome and chat. */
  active: boolean;
  backend: GlassBackend;
  /** Human-readable reason for the current backend/active choice. */
  reason: string;
  fullscreen: boolean;
}

export interface ConfirmRequestState {
  id: string;
  title: string;
  message: string;
  confirmLabel: string;
  denyLabel: string;
}

export type CopilotAction = 'pause' | 'resume' | 'stop' | 'takeover';

export type ChatPermissionMode = 'auto' | 'ask' | 'full';

export type ChatApprovalDecision = 'allow' | 'deny';

export interface ChatApprovalState {
  id: string;
  title: string;
  source: string;
  toolName: string;
  arguments: string;
}

export interface CopilotThreadsResult {
  ok: boolean;
  error?: string;
  threads?: ChatThread[];
}

export interface CopilotModelsResult extends IpcResult {
  models?: string[];
  modelId?: string | null;
}

export interface CopilotThreadActionResult {
  ok: boolean;
  error?: string;
  state?: CopilotState;
}

export interface CopilotState extends ChatSnapshot {
  available: boolean;
  provider: AgentProviderStatus | null;
  activeTab: BrowserTabState | null;
  agentTargetTab: BrowserTabState | null;
  tabs: BrowserTabState[];
  queuedCount: number;
  modelId: string | null;
  permissionMode: ChatPermissionMode;
  pendingApproval: ChatApprovalState | null;
}

export interface AgentStartInput {
  goal: string;
  targetUrl?: string | null;
}

export interface AgentActionResult {
  ok: boolean;
  error?: string;
  run?: AgentRun;
}

export interface AgentPanelState {
  available: boolean;
  activeRun: AgentRun | null;
  currentRun: AgentRun | null;
  runs: AgentRun[];
  provider: AgentProviderStatus | null;
}

export type AgentProviderKind = 'ollama' | 'cloud' | 'rule';

export interface AgentProviderStatus {
  activeProvider: AgentProviderKind;
  modelId: string | null;
  baseUrl: string | null;
  ollamaAvailable: boolean | null;
  degraded: boolean;
  reason: string | null;
  checkedAt: number;
}

export interface AgentEventsResult {
  ok: boolean;
  error?: string;
  events?: AgentRunEventRecord[];
}

export interface AgentRunListResult {
  ok: boolean;
  error?: string;
  runs?: AgentRun[];
  activeRunId?: string | null;
}

export interface AgentRunDetail {
  run: AgentRun;
  steps: AgentStep[];
  events: AgentRunEventRecord[];
}

export interface AgentRunDetailResult {
  ok: boolean;
  error?: string;
  detail?: AgentRunDetail;
}

export interface IpcResult {
  ok: boolean;
  error?: string;
}

export function sanitizeLibraryToolbarState(raw: unknown): LibraryToolbarState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  const view =
    value.view === 'active' || value.view === 'trash' ? (value.view as LibraryViewState) : null;
  const readCount = (input: unknown): number | null =>
    typeof input === 'number' && Number.isFinite(input) && input >= 0 ? Math.floor(input) : null;
  const total = readCount(value.total);
  const trashCount = readCount(value.trashCount);
  const trashSize = readCount(value.trashSize);
  if (
    typeof value.ready !== 'boolean' ||
    view === null ||
    typeof value.vfsConnected !== 'boolean' ||
    total === null ||
    trashCount === null ||
    trashSize === null
  ) {
    return null;
  }
  return {
    ready: value.ready,
    view,
    total,
    trashCount,
    trashSize,
    vfsConnected: value.vfsConnected,
  };
}

export function sanitizeLibraryToolbarCommand(raw: unknown): LibraryToolbarCommand | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (value.type !== 'set-view') return null;
  if (value.view !== 'active' && value.view !== 'trash') return null;
  return { type: 'set-view', view: value.view };
}

export function normalizeNavigationUrl(raw: string): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function isAllowedNavigationUrl(raw: string): boolean {
  return normalizeNavigationUrl(raw) !== null;
}

export function isVideoMode(value: unknown): value is VideoMode {
  return value === 'off' || value === 're-download' || value === 'buffer-only';
}

export function sanitizeCandidates(raw: unknown): MediaCandidate[] | null {
  if (!Array.isArray(raw)) return null;

  const candidates: MediaCandidate[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    if (
      typeof candidate.url !== 'string' ||
      typeof candidate.pageUrl !== 'string' ||
      typeof candidate.kind !== 'string'
    ) {
      continue;
    }
    candidates.push({
      id: typeof candidate.id === 'string' ? candidate.id : `${candidate.kind}:${candidate.url}`,
      kind: candidate.kind,
      url: candidate.url,
      pageUrl: candidate.pageUrl,
      width: typeof candidate.width === 'number' ? candidate.width : undefined,
      height: typeof candidate.height === 'number' ? candidate.height : undefined,
      label: typeof candidate.label === 'string' ? candidate.label : undefined,
      mimeType: typeof candidate.mimeType === 'string' ? candidate.mimeType : undefined,
    });
    if (candidates.length >= 300) break;
  }

  return candidates.length > 0 ? candidates : null;
}
