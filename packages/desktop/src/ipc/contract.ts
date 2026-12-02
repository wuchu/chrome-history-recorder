import type {
  CaptureSessionSnapshot,
  MediaCandidate,
  PageScanResult,
  VideoMode,
} from '../capture/types';
import type { AgentProfile } from '../session/profiles';
import type { AgentRun, AgentRunEvent, AgentRunEventRecord, AgentStep } from '../agent/types';
import type { ChatSnapshot } from '../copilot/types';
import type { SectionId } from '../window/layout';

export type { CaptureSessionSnapshot, MediaCandidate, PageScanResult, VideoMode };
export type { SectionId };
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
  downloadsGetState: 'desktop:downloads-get-state',
  downloadCancel: 'desktop:download-cancel',
  downloadOpen: 'desktop:download-open',
  downloadShow: 'desktop:download-show',
  downloadClear: 'desktop:download-clear',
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
  confirmRespond: 'desktop:confirm-respond',
  appSetPanelState: 'desktop:app-set-panel-state',
  appGetPreferences: 'desktop:app-get-preferences',
  appSetLaunchAtLogin: 'desktop:app-set-launch-at-login',
  sectionGetState: 'desktop:section-get-state',
  sectionActivate: 'desktop:section-activate',
  navSetCollapsed: 'desktop:nav-set-collapsed',
  windowGetChrome: 'desktop:window-get-chrome',
  windowToggleZoom: 'desktop:window-toggle-zoom',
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
  downloads: 'desktop:downloads',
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
  windowChrome: 'desktop:window-chrome',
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

export interface TabCreateInput {
  url?: string | null;
}

export interface TabActionResult {
  ok: boolean;
  error?: string;
  state?: TabsState;
  info?: SessionInfo;
}

export type DownloadStatus = 'progressing' | 'completed' | 'cancelled' | 'interrupted';

export interface DownloadItemState {
  id: string;
  filename: string;
  url: string;
  mimeType: string;
  status: DownloadStatus;
  receivedBytes: number;
  totalBytes: number;
  savePath: string;
  startedAt: number;
  completedAt: number | null;
  error: string | null;
}

export interface DownloadsState {
  items: DownloadItemState[];
}

export interface DownloadActionResult {
  ok: boolean;
  error?: string;
  state?: DownloadsState;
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

export interface AppPreferences {
  launchAtLogin: boolean;
  chatOpen: boolean;
  captureOpen: boolean;
  activeSection: SectionId;
  navCollapsed: boolean;
}

export interface PanelState {
  chatOpen: boolean;
  captureOpen: boolean;
}

export interface WindowChromeState {
  fullscreen: boolean;
  customTitlebar: boolean;
}

export interface ConfirmRequestState {
  id: string;
  title: string;
  message: string;
  confirmLabel: string;
  denyLabel: string;
}

export type CopilotAction = 'pause' | 'resume' | 'stop' | 'takeover';

export interface CopilotState extends ChatSnapshot {
  available: boolean;
  provider: AgentProviderStatus | null;
  activeTab: BrowserTabState | null;
  agentTargetTab: BrowserTabState | null;
  tabs: BrowserTabState[];
  queuedCount: number;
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
