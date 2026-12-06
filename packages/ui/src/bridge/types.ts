import type {
  AgentActionResult,
  AgentConfigResult,
  AgentConfigSnapshot,
  AgentEventsResult,
  AgentPanelState,
  AgentPersonalityState,
  AgentProviderApiKind,
  AgentProviderDraft,
  AgentProviderStatus,
  AgentProviderSummary,
  AgentProviderTestResult,
  AgentWorkspacePickResult,
  AgentRun,
  AgentRunDetailResult,
  AgentRunEvent,
  AgentRunListResult,
  AgentStartInput,
  AppPreferences,
  AutomationEventPayload,
  AutomationLastRun,
  AutomationListResult,
  AutomationMutationResult,
  AutomationRunReason,
  AutomationRunResult,
  AutomationTask,
  AutomationTaskInput,
  AutomationTaskPatch,
  AutomationTaskView,
  AutomationTrigger,
  BackendEvent,
  BackendInfo,
  BackendRequestResult,
  BackendState,
  CaptureSessionSnapshot,
  CaptureStateSnapshot,
  CaptureTargetDescriptor,
  CaptureTargetList,
  BridgeHostState,
  ChromeTabInfo,
  ChatDock,
  ChatPermissionMode,
  ChatApprovalDecision,
  ChatThread,
  ConfirmRequestState,
  CopilotAction,
  CopilotModelOption,
  CopilotModelsResult,
  CopilotState,
  FindResultState,
  GlassState,
  LibraryToolbarCommand,
  LibraryToolbarState,
  MediaCandidate,
  NavigationState,
  OmniboxAcceptInput,
  OmniboxPreferenceResult,
  OmniboxQueryInput,
  OmniboxQueryResult,
  OmniboxRect,
  OmniboxResults,
  OmniboxSnapshotResult,
  OmniboxSuggestion,
  OmniboxSuggestionKind,
  PanelState,
  PanelStateResult,
  PageScanResult,
  PermissionRequestState,
  SearchEngineId,
  SectionActionResult,
  SectionId,
  SectionState,
  SessionInfo,
  TabActionResult,
  TabsState,
  ThemeMode,
  ThemeStateInput,
  ToolCatalogEntry,
  ToolCatalogResult,
  ToolCatalogSnapshot,
  ToolCategoryId,
  ToolsEventPayload,
  SkillCatalog,
  SkillCatalogEntry,
  SkillCatalogResult,
  SkillImportKind,
  SkillImportResponse,
  SkillImportResult,
  SkillImportSkip,
  SkillRemoveResponse,
  SkillsEventPayload,
  ZoomState,
  BrowserTabState,
  WindowChromeState,
} from 'desktop/ipc/contract';

export type {
  AgentActionResult,
  AgentConfigResult,
  AgentConfigSnapshot,
  AgentEventsResult,
  AgentPanelState,
  AgentPersonalityState,
  AgentProviderApiKind,
  AgentProviderDraft,
  AgentProviderStatus,
  AgentProviderSummary,
  AgentProviderTestResult,
  AgentWorkspacePickResult,
  AgentRun,
  AgentRunDetailResult,
  AgentRunEvent,
  AgentRunListResult,
  AgentStartInput,
  AppPreferences,
  AutomationEventPayload,
  AutomationLastRun,
  AutomationListResult,
  AutomationMutationResult,
  AutomationRunReason,
  AutomationRunResult,
  AutomationTask,
  AutomationTaskInput,
  AutomationTaskPatch,
  AutomationTaskView,
  AutomationTrigger,
  BackendEvent,
  BackendInfo,
  BackendRequestResult,
  BackendState,
  CaptureSessionSnapshot,
  CaptureStateSnapshot,
  CaptureTargetDescriptor,
  CaptureTargetList,
  BridgeHostState,
  ChromeTabInfo,
  ChatDock,
  ChatPermissionMode,
  ChatApprovalDecision,
  ChatThread,
  ConfirmRequestState,
  CopilotAction,
  CopilotModelOption,
  CopilotModelsResult,
  CopilotState,
  FindResultState,
  GlassState,
  LibraryToolbarCommand,
  LibraryToolbarState,
  MediaCandidate,
  NavigationState,
  OmniboxAcceptInput,
  OmniboxPreferenceResult,
  OmniboxQueryInput,
  OmniboxQueryResult,
  OmniboxRect,
  OmniboxResults,
  OmniboxSnapshotResult,
  OmniboxSuggestion,
  OmniboxSuggestionKind,
  PanelState,
  PanelStateResult,
  PageScanResult,
  PermissionRequestState,
  SearchEngineId,
  SectionActionResult,
  SectionId,
  SectionState,
  SessionInfo,
  TabActionResult,
  TabsState,
  ThemeMode,
  ThemeStateInput,
  ToolCatalogEntry,
  ToolCatalogResult,
  ToolCatalogSnapshot,
  ToolCategoryId,
  ToolsEventPayload,
  SkillCatalog,
  SkillCatalogEntry,
  SkillCatalogResult,
  SkillImportKind,
  SkillImportResponse,
  SkillImportResult,
  SkillImportSkip,
  SkillRemoveResponse,
  SkillsEventPayload,
  ZoomState,
  BrowserTabState,
  WindowChromeState,
};

export interface IpcResult {
  ok: boolean;
  error?: string;
}

export interface CaptureScanResult extends IpcResult {
  result?: PageScanResult;
}

export interface CaptureSaveResult extends IpcResult {
  result?: unknown;
}

export interface SessionSetProfileResult extends IpcResult {
  info?: SessionInfo;
}

export interface ClearSiteDataResult extends IpcResult {
  error?: string;
}

export interface LaunchAtLoginResult extends IpcResult {
  preferences?: AppPreferences;
}

export interface PanelActionResult extends IpcResult {
  panels?: PanelState;
  preferences?: AppPreferences;
}

export interface BackendRestartResult {
  ok: boolean;
  state?: BackendState | null;
}

export interface BackendRequestResponse extends IpcResult {
  result?: BackendRequestResult;
}

export type FindActionResult = IpcResult;

export interface ZoomActionResult extends IpcResult {
  zoom?: ZoomState;
}

export interface CopilotActionResult extends IpcResult {
  state?: CopilotState;
}

export interface CopilotThreadsResult extends IpcResult {
  threads?: ChatThread[];
}

export interface AgentProviderCheckResult extends IpcResult {
  provider?: AgentProviderStatus;
}

export interface PermissionResolved {
  id: string;
  allowed: boolean;
}

export interface ConfirmResolved {
  id: string;
  allowed: boolean;
}

/**
 * The API surface exposed by the desktop preload. Keep this in sync with
 * `packages/desktop/src/preload.ts`; the desktop test suite asserts conformance.
 */
export interface DesktopApi {
  navigate(url: string, options?: { newTab?: boolean; forceUrl?: boolean }): Promise<unknown>;
  back(): Promise<unknown>;
  forward(): Promise<unknown>;
  reload(): Promise<unknown>;
  stop(): Promise<unknown>;
  getState(): Promise<NavigationState>;
  openDevTools(): Promise<unknown>;

  captureStart(target?: CaptureTargetDescriptor): Promise<IpcResult>;
  captureStop(): Promise<IpcResult>;
  captureSetVideoMode(mode: string): Promise<IpcResult>;
  captureSetGapFill(enabled: boolean): Promise<IpcResult>;
  captureGetState(): Promise<CaptureStateSnapshot | null>;
  captureListTargets(): Promise<CaptureTargetList | null>;
  captureScan(target?: CaptureTargetDescriptor): Promise<CaptureScanResult>;
  captureSaveCandidates(
    candidates: unknown[],
    target?: CaptureTargetDescriptor
  ): Promise<CaptureSaveResult>;
  bridgeGetState(): Promise<BridgeHostState | null>;

  backendGetState(): Promise<BackendState | null>;
  backendGetInfo(): Promise<BackendInfo | null>;
  backendRequest(method: string, params?: Record<string, unknown>): Promise<BackendRequestResponse>;
  backendRestart(): Promise<BackendRestartResult>;

  openLibrary(): Promise<unknown>;
  download(url: string, filename?: string): Promise<unknown>;
  viewSwitch(view: 'page' | 'agent'): Promise<unknown>;

  tabsGetState(): Promise<TabsState>;
  tabCreate(url?: string | null): Promise<TabActionResult>;
  tabClose(tabId: string): Promise<TabActionResult>;
  tabActivate(tabId: string): Promise<TabActionResult>;

  permissionRespond(id: string, allowed: boolean): Promise<IpcResult>;
  findStart(query: string): Promise<FindActionResult>;
  findStop(): Promise<IpcResult>;
  findNext(query: string): Promise<FindActionResult>;
  findPrevious(query: string): Promise<FindActionResult>;

  zoomGet(): Promise<ZoomActionResult>;
  zoomSet(delta: number): Promise<ZoomActionResult>;
  zoomReset(): Promise<ZoomActionResult>;

  agentCheckProvider(): Promise<AgentProviderCheckResult>;
  agentConfigGet(): Promise<AgentConfigResult>;
  agentProviderSave(provider: AgentProviderDraft): Promise<AgentConfigResult>;
  agentProviderRemove(id: string): Promise<AgentConfigResult>;
  agentProviderSetActive(id: string): Promise<AgentConfigResult>;
  agentProviderSetSecret(id: string, secret: string): Promise<AgentConfigResult>;
  agentProviderTest(id: string): Promise<AgentProviderTestResult>;
  agentChatConfigSet(input: {
    personality?: AgentPersonalityState;
    workingDir?: string | null;
  }): Promise<AgentConfigResult>;
  agentPickWorkspace(): Promise<AgentWorkspacePickResult>;
  appGetPreferences(): Promise<AppPreferences>;
  setTheme(input: ThemeStateInput): Promise<IpcResult & { resolved?: 'light' | 'dark' }>;
  appSetLaunchAtLogin(enabled: boolean): Promise<LaunchAtLoginResult>;
  appSetPanelState(panel: 'chat' | 'capture', open: boolean): Promise<PanelActionResult>;
  appGetPanelState(): Promise<PanelStateResult>;
  setChromePopover(open: boolean): Promise<IpcResult>;

  sectionGetState(): Promise<SectionState>;
  sectionActivate(section: SectionId): Promise<SectionActionResult>;
  libraryToolbarGet(): Promise<LibraryToolbarState>;
  libraryToolbarPublish(state: LibraryToolbarState): Promise<IpcResult>;
  libraryToolbarCommand(command: LibraryToolbarCommand): Promise<IpcResult>;
  navSetCollapsed(collapsed: boolean): Promise<SectionActionResult>;
  getWindowChrome(): Promise<WindowChromeState>;
  getGlass(): Promise<GlassState>;
  toggleWindowZoom(): Promise<IpcResult>;

  omniboxQuery(input: OmniboxQueryInput): Promise<OmniboxQueryResult>;
  omniboxSnapshot(): Promise<OmniboxSnapshotResult>;
  omniboxAccept(input: OmniboxAcceptInput): Promise<IpcResult>;
  omniboxHighlight(index: number): Promise<IpcResult>;
  omniboxClose(): Promise<IpcResult>;
  omniboxRemoveHistory(url: string): Promise<OmniboxQueryResult>;
  omniboxClearHistory(): Promise<OmniboxQueryResult>;
  omniboxSetSearchEngine(engine: SearchEngineId): Promise<OmniboxPreferenceResult>;

  automationsList(): Promise<AutomationListResult>;
  automationsCreate(input: AutomationTaskInput): Promise<AutomationMutationResult>;
  automationsUpdate(id: string, patch: AutomationTaskPatch): Promise<AutomationMutationResult>;
  automationsDelete(id: string): Promise<AutomationMutationResult>;
  automationsRun(id: string): Promise<AutomationRunResult>;
  toolsList(): Promise<ToolCatalogResult>;
  toolsUpdate(disabledTools: string[]): Promise<ToolCatalogResult>;
  skillsList(): Promise<SkillCatalogResult>;
  skillsUpdate(disabledSkills: string[]): Promise<SkillCatalogResult>;
  skillsImport(kind: SkillImportKind, overwrite?: boolean): Promise<SkillImportResponse>;
  skillsRemove(path: string): Promise<SkillRemoveResponse>;

  copilotGetState(): Promise<CopilotState>;
  copilotSend(content: string, interrupt?: boolean): Promise<CopilotActionResult>;
  copilotControl(action: CopilotAction): Promise<CopilotActionResult>;
  copilotThreads(): Promise<CopilotThreadsResult>;
  copilotCreateThread(): Promise<CopilotActionResult>;
  copilotSwitchThread(id: string): Promise<CopilotActionResult>;
  copilotRenameThread(id: string, title: string): Promise<CopilotActionResult>;
  copilotPinThread(id: string, pinned: boolean): Promise<CopilotActionResult>;
  copilotListModels(): Promise<CopilotModelsResult>;
  copilotSetModel(providerId: string, modelId: string): Promise<CopilotActionResult>;
  copilotSetPermissionMode(mode: ChatPermissionMode): Promise<CopilotActionResult>;
  copilotResolveApproval(id: string, decision: ChatApprovalDecision): Promise<CopilotActionResult>;

  confirmRespond(id: string, allowed: boolean): Promise<IpcResult>;

  sessionGetInfo(): Promise<SessionInfo>;
  sessionSetProfile(profile: 'shared' | 'isolated'): Promise<SessionSetProfileResult>;
  clearSiteData(): Promise<ClearSiteDataResult>;

  agentGetState(): Promise<AgentPanelState>;
  agentStart(input: AgentStartInput): Promise<AgentActionResult>;
  agentPause(id?: string): Promise<AgentActionResult>;
  agentResume(id?: string): Promise<AgentActionResult>;
  agentStop(id?: string): Promise<AgentActionResult>;
  agentTakeover(id?: string): Promise<AgentActionResult>;
  agentGetEvents(runId: string, limit?: number): Promise<AgentEventsResult>;
  agentListRuns(limit?: number): Promise<AgentRunListResult>;
  agentGetRunDetail(runId: string): Promise<AgentRunDetailResult>;

  onState(callback: (state: NavigationState) => void): () => void;
  onFocusAddressBar(callback: () => void): () => void;
  onCaptureState(callback: (state: CaptureStateSnapshot) => void): () => void;
  onBackendState(callback: (state: BackendState) => void): () => void;
  onBridgeState(callback: (state: BridgeHostState) => void): () => void;
  onBackendEvent(callback: (event: BackendEvent) => void): () => void;
  onTabs(callback: (state: TabsState) => void): () => void;
  onPermissionRequest(callback: (request: PermissionRequestState) => void): () => void;
  onPermissionResolved(callback: (result: PermissionResolved) => void): () => void;
  onFindResult(callback: (result: FindResultState) => void): () => void;
  onFocusFind(callback: () => void): () => void;
  onZoom(callback: (zoom: ZoomState) => void): () => void;
  onPanels(callback: (state: PanelState) => void): () => void;
  onSection(callback: (state: SectionState) => void): () => void;
  onLibraryToolbar(callback: (state: LibraryToolbarState) => void): () => void;
  onLibraryToolbarCommand(callback: (command: LibraryToolbarCommand) => void): () => void;
  onWindowChrome(callback: (state: WindowChromeState) => void): () => void;
  onGlass(callback: (state: GlassState) => void): () => void;
  onOmniboxResults(callback: (results: OmniboxResults) => void): () => void;
  onOmniboxHighlight(callback: (index: number) => void): () => void;
  onOmniboxClosed(callback: () => void): () => void;
  onAutomations(callback: (payload: AutomationEventPayload) => void): () => void;
  onTools(callback: (payload: ToolsEventPayload) => void): () => void;
  onSkills(callback: (payload: SkillsEventPayload) => void): () => void;
  onCopilot(callback: (state: CopilotState) => void): () => void;
  onCopilotDelta(callback: (delta: string) => void): () => void;
  onCopilotThinkingDelta(callback: (delta: string) => void): () => void;
  onConfirmRequest(callback: (request: ConfirmRequestState) => void): () => void;
  onConfirmResolved(callback: (result: ConfirmResolved) => void): () => void;
  onAgentEvent(callback: (event: AgentRunEvent) => void): () => void;
  onAgentProvider(callback: (status: AgentProviderStatus) => void): () => void;
}

export function desktopApi(): DesktopApi {
  return window.desktop;
}
