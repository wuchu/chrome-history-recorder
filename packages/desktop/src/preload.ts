import { contextBridge, ipcRenderer } from 'electron';
import {
  EVENTS,
  IPC,
  type AgentActionResult,
  type AgentConfigResult,
  type AgentEventsResult,
  type AgentPanelState,
  type AgentPersonalityState,
  type AgentProviderDraft,
  type AgentProviderStatus,
  type AgentProviderTestResult,
  type AgentWorkspacePickResult,
  type AppPreferences,
  type AppLanguage,
  type AutomationEventPayload,
  type AutomationListResult,
  type AutomationMutationResult,
  type AutomationRunResult,
  type AutomationTaskInput,
  type AutomationTaskPatch,
  type ToolCatalogResult,
  type SkillCatalogResult,
  type SkillImportKind,
  type SkillImportResponse,
  type SkillRemoveResponse,
  type SkillsEventPayload,
  type ToolsEventPayload,
  type ChatPermissionMode,
  type ChatApprovalDecision,
  type CopilotAction,
  type CopilotModelsResult,
  type CopilotState,
  type CopilotThreadActionResult,
  type CopilotThreadsResult,
  type ConfirmRequestState,
  type IpcResult,
  type PanelState,
  type AgentRunDetailResult,
  type AgentRunEvent,
  type AgentRunListResult,
  type AgentStartInput,
  type BackendEvent,
  type BackendInfo,
  type BackendRequestResult,
  type BackendState,
  type DiagnosticsReport,
  type FindResultState,
  type GlassState,
  type LibraryToolbarCommand,
  type LibraryToolbarState,
  type PermissionRequestState,
  type ThemeStateInput,
  type ZoomState,
  type CaptureStateSnapshot,
  type MediaCandidate,
  type NavigationState,
  type OmniboxAcceptInput,
  type OmniboxPreferenceResult,
  type OmniboxQueryInput,
  type OmniboxQueryResult,
  type OmniboxResults,
  type OmniboxSnapshotResult,
  type SearchEngineId,
  type SessionInfo,
  type SectionActionResult,
  type SectionId,
  type SectionState,
  type TabActionResult,
  type TabsState,
  type WindowChromeState,
} from './ipc/contract';

export const api = {
  navigate: (url: string, options?: { newTab?: boolean; forceUrl?: boolean }) =>
    ipcRenderer.invoke(IPC.navigate, {
      url,
      newTab: options?.newTab === true,
      forceUrl: options?.forceUrl === true,
    }),
  back: () => ipcRenderer.invoke(IPC.back),
  forward: () => ipcRenderer.invoke(IPC.forward),
  reload: () => ipcRenderer.invoke(IPC.reload),
  stop: () => ipcRenderer.invoke(IPC.stop),
  getState: () => ipcRenderer.invoke(IPC.getState) as Promise<NavigationState>,
  openDevTools: () => ipcRenderer.invoke(IPC.openDevTools),
  captureStart: (tabId?: string) => ipcRenderer.invoke(IPC.captureStart, tabId),
  captureStop: (tabId?: string) => ipcRenderer.invoke(IPC.captureStop, tabId),
  captureSetVideoMode: (mode: string, tabId?: string) =>
    ipcRenderer.invoke(IPC.captureSetVideoMode, mode, tabId),
  captureSetGapFill: (enabled: boolean, tabId?: string) =>
    ipcRenderer.invoke(IPC.captureSetGapFill, enabled, tabId),
  captureGetState: (tabId?: string) =>
    ipcRenderer.invoke(IPC.captureGetState, tabId) as Promise<CaptureStateSnapshot | null>,
  captureScan: (tabId?: string) => ipcRenderer.invoke(IPC.captureScan, tabId),
  captureSaveCandidates: (candidates: MediaCandidate[], tabId?: string) =>
    ipcRenderer.invoke(IPC.captureSaveCandidates, candidates, tabId),
  backendGetState: () => ipcRenderer.invoke(IPC.backendGetState) as Promise<BackendState | null>,
  backendGetInfo: () => ipcRenderer.invoke(IPC.backendGetInfo) as Promise<BackendInfo | null>,
  backendRequest: (method: string, params?: Record<string, unknown>) =>
    ipcRenderer.invoke(IPC.backendRequest, method, params ?? {}) as Promise<{
      ok: boolean;
      error?: string;
      result?: BackendRequestResult;
    }>,
  backendRestart: () => ipcRenderer.invoke(IPC.backendRestart),
  getDiagnostics: () => ipcRenderer.invoke(IPC.diagnosticsGet) as Promise<DiagnosticsReport | null>,
  openLogsDir: () =>
    ipcRenderer.invoke(IPC.diagnosticsOpenLogs) as Promise<{ ok: boolean; error?: string }>,
  openLibrary: () => ipcRenderer.invoke(IPC.openLibrary),
  download: (url: string, filename?: string) => ipcRenderer.invoke(IPC.download, { url, filename }),
  viewSwitch: (view: 'page' | 'agent') => ipcRenderer.invoke(IPC.viewSwitch, view),
  tabsGetState: () => ipcRenderer.invoke(IPC.tabsGetState) as Promise<TabsState>,
  tabCreate: (url?: string | null) =>
    ipcRenderer.invoke(IPC.tabCreate, { url: url ?? null }) as Promise<TabActionResult>,
  tabClose: (tabId: string) =>
    ipcRenderer.invoke(IPC.tabClose, { tabId }) as Promise<TabActionResult>,
  tabActivate: (tabId: string) =>
    ipcRenderer.invoke(IPC.tabActivate, { tabId }) as Promise<TabActionResult>,
  permissionRespond: (id: string, allowed: boolean) =>
    ipcRenderer.invoke(IPC.permissionRespond, { id, allowed }) as Promise<{
      ok: boolean;
      error?: string;
    }>,
  findStart: (query: string) =>
    ipcRenderer.invoke(IPC.findStart, { query }) as Promise<{ ok: boolean; error?: string }>,
  findStop: () => ipcRenderer.invoke(IPC.findStop) as Promise<{ ok: boolean }>,
  findNext: (query: string) =>
    ipcRenderer.invoke(IPC.findNext, { query }) as Promise<{ ok: boolean; error?: string }>,
  findPrevious: (query: string) =>
    ipcRenderer.invoke(IPC.findPrevious, { query }) as Promise<{ ok: boolean; error?: string }>,
  zoomGet: () => ipcRenderer.invoke(IPC.zoomGet) as Promise<{ ok: boolean; zoom?: ZoomState }>,
  zoomSet: (delta: number) =>
    ipcRenderer.invoke(IPC.zoomSet, { delta }) as Promise<{ ok: boolean; zoom?: ZoomState }>,
  zoomReset: () => ipcRenderer.invoke(IPC.zoomReset) as Promise<{ ok: boolean; zoom?: ZoomState }>,
  agentCheckProvider: () =>
    ipcRenderer.invoke(IPC.agentCheckProvider) as Promise<{
      ok: boolean;
      provider?: AgentProviderStatus;
      error?: string;
    }>,
  agentConfigGet: () => ipcRenderer.invoke(IPC.agentConfigGet) as Promise<AgentConfigResult>,
  agentProviderSave: (provider: AgentProviderDraft) =>
    ipcRenderer.invoke(IPC.agentProviderSave, { provider }) as Promise<AgentConfigResult>,
  agentProviderRemove: (id: string) =>
    ipcRenderer.invoke(IPC.agentProviderRemove, { id }) as Promise<AgentConfigResult>,
  agentProviderSetActive: (id: string) =>
    ipcRenderer.invoke(IPC.agentProviderSetActive, { id }) as Promise<AgentConfigResult>,
  agentProviderSetSecret: (id: string, secret: string) =>
    ipcRenderer.invoke(IPC.agentProviderSetSecret, { id, secret }) as Promise<AgentConfigResult>,
  agentProviderTest: (id: string) =>
    ipcRenderer.invoke(IPC.agentProviderTest, { id }) as Promise<AgentProviderTestResult>,
  agentChatConfigSet: (input: {
    personality?: AgentPersonalityState;
    workingDir?: string | null;
  }) => ipcRenderer.invoke(IPC.agentChatConfigSet, input) as Promise<AgentConfigResult>,
  agentPickWorkspace: () =>
    ipcRenderer.invoke(IPC.agentWorkspacePick) as Promise<AgentWorkspacePickResult>,
  appGetPreferences: () => ipcRenderer.invoke(IPC.appGetPreferences) as Promise<AppPreferences>,
  setTheme: (input: ThemeStateInput) =>
    ipcRenderer.invoke(IPC.appSetTheme, input) as Promise<{
      ok: boolean;
      resolved?: 'light' | 'dark';
      error?: string;
    }>,
  appSetLaunchAtLogin: (enabled: boolean) =>
    ipcRenderer.invoke(IPC.appSetLaunchAtLogin, { enabled }) as Promise<{
      ok: boolean;
      preferences?: AppPreferences;
      error?: string;
    }>,
  appSetLanguage: (language: AppLanguage | null) =>
    ipcRenderer.invoke(IPC.appSetLanguage, { language }) as Promise<{
      ok: boolean;
      preferences?: AppPreferences;
      error?: string;
    }>,
  appGetHostLocale: () => ipcRenderer.invoke(IPC.appGetHostLocale) as Promise<string | null>,
  appSetPanelState: (panel: 'chat' | 'capture', open: boolean) =>
    ipcRenderer.invoke(IPC.appSetPanelState, { panel, open }) as Promise<{
      ok: boolean;
      panels?: PanelState;
      preferences?: AppPreferences;
      error?: string;
    }>,
  appGetPanelState: () =>
    ipcRenderer.invoke(IPC.appGetPanelState) as Promise<{
      ok: boolean;
      error?: string;
      panels?: PanelState;
    }>,
  setChromePopover: (open: boolean) =>
    ipcRenderer.invoke(IPC.chromePopover, open) as Promise<IpcResult>,
  sectionGetState: () => ipcRenderer.invoke(IPC.sectionGetState) as Promise<SectionState>,
  sectionActivate: (section: SectionId) =>
    ipcRenderer.invoke(IPC.sectionActivate, { section }) as Promise<SectionActionResult>,
  libraryToolbarGet: () =>
    ipcRenderer.invoke(IPC.libraryToolbarGet) as Promise<LibraryToolbarState>,
  libraryToolbarPublish: (state: LibraryToolbarState) =>
    ipcRenderer.invoke(IPC.libraryToolbarPublish, state) as Promise<IpcResult>,
  libraryToolbarCommand: (command: LibraryToolbarCommand) =>
    ipcRenderer.invoke(IPC.libraryToolbarCommand, command) as Promise<IpcResult>,
  navSetCollapsed: (collapsed: boolean) =>
    ipcRenderer.invoke(IPC.navSetCollapsed, collapsed) as Promise<SectionActionResult>,
  omniboxQuery: (input: OmniboxQueryInput) =>
    ipcRenderer.invoke(IPC.omniboxQuery, input) as Promise<OmniboxQueryResult>,
  omniboxSnapshot: () => ipcRenderer.invoke(IPC.omniboxSnapshot) as Promise<OmniboxSnapshotResult>,
  omniboxAccept: (input: OmniboxAcceptInput) =>
    ipcRenderer.invoke(IPC.omniboxAccept, input) as Promise<{ ok: boolean; error?: string }>,
  omniboxHighlight: (index: number) =>
    ipcRenderer.invoke(IPC.omniboxHighlight, { index }) as Promise<{ ok: boolean; error?: string }>,
  omniboxClose: () =>
    ipcRenderer.invoke(IPC.omniboxClose) as Promise<{ ok: boolean; error?: string }>,
  omniboxRemoveHistory: (url: string) =>
    ipcRenderer.invoke(IPC.omniboxRemoveHistory, { url }) as Promise<OmniboxQueryResult>,
  omniboxClearHistory: () =>
    ipcRenderer.invoke(IPC.omniboxClearHistory) as Promise<OmniboxQueryResult>,
  omniboxSetSearchEngine: (engine: SearchEngineId) =>
    ipcRenderer.invoke(IPC.omniboxSetSearchEngine, { engine }) as Promise<OmniboxPreferenceResult>,
  automationsList: () => ipcRenderer.invoke(IPC.automationsList) as Promise<AutomationListResult>,
  automationsCreate: (input: AutomationTaskInput) =>
    ipcRenderer.invoke(IPC.automationsCreate, input) as Promise<AutomationMutationResult>,
  automationsUpdate: (id: string, patch: AutomationTaskPatch) =>
    ipcRenderer.invoke(IPC.automationsUpdate, { id, patch }) as Promise<AutomationMutationResult>,
  automationsDelete: (id: string) =>
    ipcRenderer.invoke(IPC.automationsDelete, { id }) as Promise<AutomationMutationResult>,
  automationsRun: (id: string) =>
    ipcRenderer.invoke(IPC.automationsRun, { id }) as Promise<AutomationRunResult>,
  toolsList: () => ipcRenderer.invoke(IPC.toolsList) as Promise<ToolCatalogResult>,
  toolsUpdate: (disabledTools: string[]) =>
    ipcRenderer.invoke(IPC.toolsUpdate, { disabledTools }) as Promise<ToolCatalogResult>,
  skillsList: () => ipcRenderer.invoke(IPC.skillsList) as Promise<SkillCatalogResult>,
  skillsUpdate: (disabledSkills: string[]) =>
    ipcRenderer.invoke(IPC.skillsUpdate, { disabledSkills }) as Promise<SkillCatalogResult>,
  skillsImport: (kind: SkillImportKind, overwrite = false) =>
    ipcRenderer.invoke(IPC.skillsImport, { kind, overwrite }) as Promise<SkillImportResponse>,
  skillsRemove: (path: string) =>
    ipcRenderer.invoke(IPC.skillsRemove, { path }) as Promise<SkillRemoveResponse>,
  getWindowChrome: () => ipcRenderer.invoke(IPC.windowGetChrome) as Promise<WindowChromeState>,
  toggleWindowZoom: () => ipcRenderer.invoke(IPC.windowToggleZoom) as Promise<IpcResult>,
  copilotGetState: () => ipcRenderer.invoke(IPC.copilotGetState) as Promise<CopilotState>,
  copilotSend: (content: string, interrupt = false) =>
    ipcRenderer.invoke(IPC.copilotSend, { content, interrupt }) as Promise<{
      ok: boolean;
      state?: CopilotState;
      error?: string;
    }>,
  copilotControl: (action: CopilotAction) =>
    ipcRenderer.invoke(IPC.copilotControl, { action }) as Promise<{
      ok: boolean;
      state?: CopilotState;
      error?: string;
    }>,
  copilotThreads: () => ipcRenderer.invoke(IPC.copilotThreads) as Promise<CopilotThreadsResult>,
  copilotCreateThread: () =>
    ipcRenderer.invoke(IPC.copilotCreateThread) as Promise<CopilotThreadActionResult>,
  copilotSwitchThread: (id: string) =>
    ipcRenderer.invoke(IPC.copilotSwitchThread, { id }) as Promise<CopilotThreadActionResult>,
  copilotRenameThread: (id: string, title: string) =>
    ipcRenderer.invoke(IPC.copilotRenameThread, {
      id,
      title,
    }) as Promise<CopilotThreadActionResult>,
  copilotPinThread: (id: string, pinned: boolean) =>
    ipcRenderer.invoke(IPC.copilotPinThread, { id, pinned }) as Promise<CopilotThreadActionResult>,
  copilotListModels: () =>
    ipcRenderer.invoke(IPC.copilotListModels) as Promise<CopilotModelsResult>,
  copilotSetModel: (providerId: string, modelId: string) =>
    ipcRenderer.invoke(IPC.copilotSetModel, {
      providerId,
      modelId,
    }) as Promise<CopilotThreadActionResult>,
  copilotSetPermissionMode: (mode: ChatPermissionMode) =>
    ipcRenderer.invoke(IPC.copilotSetPermissionMode, {
      mode,
    }) as Promise<CopilotThreadActionResult>,
  copilotResolveApproval: (id: string, decision: ChatApprovalDecision) =>
    ipcRenderer.invoke(IPC.copilotResolveApproval, {
      id,
      decision,
    }) as Promise<CopilotThreadActionResult>,
  confirmRespond: (id: string, allowed: boolean) =>
    ipcRenderer.invoke(IPC.confirmRespond, { id, allowed }) as Promise<{
      ok: boolean;
      error?: string;
    }>,
  sessionGetInfo: () => ipcRenderer.invoke(IPC.sessionGetInfo) as Promise<SessionInfo>,
  sessionSetProfile: (profile: 'shared' | 'isolated') =>
    ipcRenderer.invoke(IPC.sessionSetProfile, profile),
  clearSiteData: () => ipcRenderer.invoke(IPC.clearSiteData),
  agentGetState: () => ipcRenderer.invoke(IPC.agentGetState) as Promise<AgentPanelState>,
  agentStart: (input: AgentStartInput) =>
    ipcRenderer.invoke(IPC.agentStart, input) as Promise<AgentActionResult>,
  agentPause: (id?: string) => ipcRenderer.invoke(IPC.agentPause, id) as Promise<AgentActionResult>,
  agentResume: (id?: string) =>
    ipcRenderer.invoke(IPC.agentResume, id) as Promise<AgentActionResult>,
  agentStop: (id?: string) => ipcRenderer.invoke(IPC.agentStop, id) as Promise<AgentActionResult>,
  agentTakeover: (id?: string) =>
    ipcRenderer.invoke(IPC.agentTakeover, id) as Promise<AgentActionResult>,
  agentGetEvents: (runId: string, limit = 100) =>
    ipcRenderer.invoke(IPC.agentGetEvents, { runId, limit }) as Promise<AgentEventsResult>,
  agentListRuns: (limit = 50) =>
    ipcRenderer.invoke(IPC.agentListRuns, { limit }) as Promise<AgentRunListResult>,
  agentGetRunDetail: (runId: string) =>
    ipcRenderer.invoke(IPC.agentGetRunDetail, { runId }) as Promise<AgentRunDetailResult>,
  onState: (callback: (state: NavigationState) => void) => {
    const listener = (_event: unknown, state: NavigationState) => callback(state);
    ipcRenderer.on(EVENTS.state, listener);
    return () => ipcRenderer.removeListener(EVENTS.state, listener);
  },
  onFocusAddressBar: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on(EVENTS.focusAddressBar, listener);
    return () => ipcRenderer.removeListener(EVENTS.focusAddressBar, listener);
  },
  onCaptureState: (callback: (state: CaptureStateSnapshot) => void) => {
    const listener = (_event: unknown, state: CaptureStateSnapshot) => callback(state);
    ipcRenderer.on(EVENTS.captureState, listener);
    return () => ipcRenderer.removeListener(EVENTS.captureState, listener);
  },
  onBackendState: (callback: (state: BackendState) => void) => {
    const listener = (_event: unknown, state: BackendState) => callback(state);
    ipcRenderer.on(EVENTS.backendState, listener);
    return () => ipcRenderer.removeListener(EVENTS.backendState, listener);
  },
  onBackendEvent: (callback: (event: BackendEvent) => void) => {
    const listener = (_event: unknown, event: BackendEvent) => callback(event);
    ipcRenderer.on(EVENTS.backendEvent, listener);
    return () => ipcRenderer.removeListener(EVENTS.backendEvent, listener);
  },
  onTabs: (callback: (state: TabsState) => void) => {
    const listener = (_event: unknown, state: TabsState) => callback(state);
    ipcRenderer.on(EVENTS.tabs, listener);
    return () => ipcRenderer.removeListener(EVENTS.tabs, listener);
  },
  onPermissionRequest: (callback: (request: PermissionRequestState) => void) => {
    const listener = (_event: unknown, request: PermissionRequestState) => callback(request);
    ipcRenderer.on(EVENTS.permissionRequest, listener);
    return () => ipcRenderer.removeListener(EVENTS.permissionRequest, listener);
  },
  onPermissionResolved: (callback: (result: { id: string; allowed: boolean }) => void) => {
    const listener = (_event: unknown, result: { id: string; allowed: boolean }) =>
      callback(result);
    ipcRenderer.on(EVENTS.permissionResolved, listener);
    return () => ipcRenderer.removeListener(EVENTS.permissionResolved, listener);
  },
  onFindResult: (callback: (result: FindResultState) => void) => {
    const listener = (_event: unknown, result: FindResultState) => callback(result);
    ipcRenderer.on(EVENTS.findResult, listener);
    return () => ipcRenderer.removeListener(EVENTS.findResult, listener);
  },
  onFocusFind: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on(EVENTS.focusFind, listener);
    return () => ipcRenderer.removeListener(EVENTS.focusFind, listener);
  },
  onZoom: (callback: (zoom: ZoomState) => void) => {
    const listener = (_event: unknown, zoom: ZoomState) => callback(zoom);
    ipcRenderer.on(EVENTS.zoom, listener);
    return () => ipcRenderer.removeListener(EVENTS.zoom, listener);
  },
  onPanels: (callback: (state: PanelState) => void) => {
    const listener = (_event: unknown, state: PanelState) => callback(state);
    ipcRenderer.on(EVENTS.panels, listener);
    return () => ipcRenderer.removeListener(EVENTS.panels, listener);
  },
  onSection: (callback: (state: SectionState) => void) => {
    const listener = (_event: unknown, state: SectionState) => callback(state);
    ipcRenderer.on(EVENTS.section, listener);
    return () => ipcRenderer.removeListener(EVENTS.section, listener);
  },
  onLibraryToolbar: (callback: (state: LibraryToolbarState) => void) => {
    const listener = (_event: unknown, state: LibraryToolbarState) => callback(state);
    ipcRenderer.on(EVENTS.libraryToolbar, listener);
    return () => ipcRenderer.removeListener(EVENTS.libraryToolbar, listener);
  },
  onLibraryToolbarCommand: (callback: (command: LibraryToolbarCommand) => void) => {
    const listener = (_event: unknown, command: LibraryToolbarCommand) => callback(command);
    ipcRenderer.on(EVENTS.libraryToolbarCommand, listener);
    return () => ipcRenderer.removeListener(EVENTS.libraryToolbarCommand, listener);
  },
  onWindowChrome: (callback: (state: WindowChromeState) => void) => {
    const listener = (_event: unknown, state: WindowChromeState) => callback(state);
    ipcRenderer.on(EVENTS.windowChrome, listener);
    return () => ipcRenderer.removeListener(EVENTS.windowChrome, listener);
  },
  getGlass: () => ipcRenderer.invoke(IPC.windowGetGlass) as Promise<GlassState>,
  onGlass: (callback: (state: GlassState) => void) => {
    const listener = (_event: unknown, state: GlassState) => callback(state);
    ipcRenderer.on(EVENTS.glass, listener);
    return () => ipcRenderer.removeListener(EVENTS.glass, listener);
  },
  onOmniboxResults: (callback: (results: OmniboxResults) => void) => {
    const listener = (_event: unknown, results: OmniboxResults) => callback(results);
    ipcRenderer.on(EVENTS.omniboxResults, listener);
    return () => ipcRenderer.removeListener(EVENTS.omniboxResults, listener);
  },
  onOmniboxHighlight: (callback: (index: number) => void) => {
    const listener = (_event: unknown, index: number) => callback(index);
    ipcRenderer.on(EVENTS.omniboxHighlight, listener);
    return () => ipcRenderer.removeListener(EVENTS.omniboxHighlight, listener);
  },
  onOmniboxClosed: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on(EVENTS.omniboxClosed, listener);
    return () => ipcRenderer.removeListener(EVENTS.omniboxClosed, listener);
  },
  onAutomations: (callback: (payload: AutomationEventPayload) => void) => {
    const listener = (_event: unknown, payload: AutomationEventPayload) => callback(payload);
    ipcRenderer.on(EVENTS.automations, listener);
    return () => ipcRenderer.removeListener(EVENTS.automations, listener);
  },
  onTools: (callback: (payload: ToolsEventPayload) => void) => {
    const listener = (_event: unknown, payload: ToolsEventPayload) => callback(payload);
    ipcRenderer.on(EVENTS.tools, listener);
    return () => ipcRenderer.removeListener(EVENTS.tools, listener);
  },
  onSkills: (callback: (payload: SkillsEventPayload) => void) => {
    const listener = (_event: unknown, payload: SkillsEventPayload) => callback(payload);
    ipcRenderer.on(EVENTS.skills, listener);
    return () => ipcRenderer.removeListener(EVENTS.skills, listener);
  },
  onCopilot: (callback: (state: CopilotState) => void) => {
    const listener = (_event: unknown, state: CopilotState) => callback(state);
    ipcRenderer.on(EVENTS.copilot, listener);
    return () => ipcRenderer.removeListener(EVENTS.copilot, listener);
  },
  onCopilotDelta: (callback: (delta: string) => void) => {
    const listener = (_event: unknown, delta: string) => callback(delta);
    ipcRenderer.on(EVENTS.copilotDelta, listener);
    return () => ipcRenderer.removeListener(EVENTS.copilotDelta, listener);
  },
  onCopilotThinkingDelta: (callback: (delta: string) => void) => {
    const listener = (_event: unknown, delta: string) => callback(delta);
    ipcRenderer.on(EVENTS.copilotThinkingDelta, listener);
    return () => ipcRenderer.removeListener(EVENTS.copilotThinkingDelta, listener);
  },
  onConfirmRequest: (callback: (request: ConfirmRequestState) => void) => {
    const listener = (_event: unknown, request: ConfirmRequestState) => callback(request);
    ipcRenderer.on(EVENTS.confirmRequest, listener);
    return () => ipcRenderer.removeListener(EVENTS.confirmRequest, listener);
  },
  onConfirmResolved: (callback: (result: { id: string; allowed: boolean }) => void) => {
    const listener = (_event: unknown, result: { id: string; allowed: boolean }) =>
      callback(result);
    ipcRenderer.on(EVENTS.confirmResolved, listener);
    return () => ipcRenderer.removeListener(EVENTS.confirmResolved, listener);
  },
  onAgentEvent: (callback: (event: AgentRunEvent) => void) => {
    const listener = (_event: unknown, event: AgentRunEvent) => callback(event);
    ipcRenderer.on(EVENTS.agentEvent, listener);
    return () => ipcRenderer.removeListener(EVENTS.agentEvent, listener);
  },
  onAgentProvider: (callback: (status: AgentProviderStatus) => void) => {
    const listener = (_event: unknown, status: AgentProviderStatus) => callback(status);
    ipcRenderer.on(EVENTS.agentProvider, listener);
    return () => ipcRenderer.removeListener(EVENTS.agentProvider, listener);
  },
};

contextBridge.exposeInMainWorld('desktop', api);
