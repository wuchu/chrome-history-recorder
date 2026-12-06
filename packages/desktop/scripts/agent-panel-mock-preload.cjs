const { contextBridge } = require('electron');

const navigation = {
  url: 'https://example.com/',
  title: 'Example',
  loading: false,
  canGoBack: false,
  canGoForward: false,
  error: null,
  view: 'page',
};
const session = {
  view: 'page',
  profile: 'shared',
  sharedPartition: 'persist:web',
  agentPartition: 'persist:web',
};
let copilotCounter = 0;
const copilotMessages = [
  {
    id: 'chat-u1',
    threadId: 'main',
    role: 'user',
    content: '保存猫图',
    turnId: 'chat-turn-1',
    createdAt: Date.now() - 2000,
  },
  {
    id: 'chat-a1',
    threadId: 'main',
    role: 'assistant',
    content: '已完成：保存 1，跳过 0，失败 0。',
    turnId: 'chat-turn-1',
    createdAt: Date.now() - 1000,
  },
];
const copilotTurns = [
  {
    id: 'chat-turn-1',
    threadId: 'main',
    userMessageId: 'chat-u1',
    runId: null,
    status: 'completed',
    createdAt: Date.now() - 2000,
    endedAt: Date.now() - 1000,
    run: null,
    tools: [
      {
        id: 'tool-1',
        stepId: 'tool-1',
        kind: 'capture',
        title: 'Saved cat image',
        status: 'completed',
        decision: 'save',
        reason: 'matches goal',
        confidence: 0.9,
        url: null,
        message: null,
        createdAt: Date.now() - 1500,
        data: { tool: 'save_candidates' },
      },
    ],
  },
];

let run = null;
let timer = null;
let runCounter = 0;
let eventSeq = 0;
const events = [];
const allRuns = [];
const listeners = new Set();
const stateListeners = new Set();
const providerListeners = new Set();
const tabListeners = new Set();
const copilotListeners = new Set();
const copilotDeltaListeners = new Set();
const copilotThinkingListeners = new Set();
const confirmListeners = new Set();
const panelListeners = new Set();
const downloadListeners = new Set();
const permissionRequestListeners = new Set();
const permissionResolvedListeners = new Set();
const findResultListeners = new Set();
const focusFindListeners = new Set();
const zoomListeners = new Set();
let zoomState = { level: 0, percent: 100 };
let appPreferences = { launchAtLogin: false, chatOpen: true, captureOpen: false };
let downloads = [
  {
    id: 'dl-1',
    filename: 'sample.mp4',
    url: 'https://example.com/sample.mp4',
    mimeType: 'video/mp4',
    status: 'progressing',
    receivedBytes: 512,
    totalBytes: 1024,
    savePath: '/tmp/sample.mp4',
    startedAt: Date.now(),
    completedAt: null,
    error: null,
  },
];
let activeTabId = 'tab-page-1';
let tabCounter = 1;
const tabs = [
  {
    id: 'tab-page-1',
    kind: 'page',
    title: 'Example',
    url: 'https://example.com/',
    loading: false,
    canGoBack: false,
    canGoForward: false,
    error: null,
  },
];
let provider = {
  providerId: 'ollama',
  providerName: 'Ollama',
  modelId: 'mock-model',
  baseUrl: 'http://localhost:11434/v1',
  local: true,
  available: true,
  degraded: false,
  reason: null,
  checkedAt: Date.now(),
};
let state = { available: true, activeRun: null, currentRun: null, runs: [], provider };

function notifyNavigation() {
  for (const listener of stateListeners) listener(navigation);
}

function notifyProvider() {
  for (const listener of providerListeners) listener(provider);
  notifyCopilot();
}

function tabsSnapshot() {
  const pageCount = tabs.filter((tab) => tab.kind === 'page').length;
  return {
    activeTabId,
    tabs: tabs.map((tab) => ({
      ...tab,
      active: tab.id === activeTabId,
      closable: tab.kind === 'app' ? tabs.length > 1 : pageCount > 1,
      owner: tab.owner ?? 'user',
      appRoute: tab.appRoute ?? null,
    })),
  };
}

function notifyTabs() {
  const snapshotTabs = tabsSnapshot();
  for (const listener of tabListeners) listener(snapshotTabs);
  notifyCopilot();
}

function buildCopilotState() {
  const snapshotTabs = tabsSnapshot();
  const thread = {
    id: 'main',
    title: copilotMessages[0]?.content ?? 'Copilot',
    pinned: false,
    createdAt: Date.now() - 3000,
    updatedAt: Date.now(),
  };
  return {
    available: true,
    thread,
    threads: [thread],
    messages: copilotMessages.map((message) => ({ ...message })),
    turns: copilotTurns.map((turn) => ({
      ...turn,
      tools: turn.tools.map((tool) => ({ ...tool })),
    })),
    activeTurnId: copilotTurns.find((turn) => turn.status === 'running' && turn.run)?.id ?? null,
    provider,
    activeTab: snapshotTabs.tabs.find((tab) => tab.active) ?? null,
    agentTargetTab:
      snapshotTabs.tabs.find((tab) => tab.kind === 'page' && tab.active) ??
      snapshotTabs.tabs.find((tab) => tab.kind === 'page') ??
      null,
    tabs: snapshotTabs.tabs,
    queuedCount: 0,
    modelId: provider.modelId,
    providerId: provider.providerId,
    providerName: provider.providerName,
    selection: { providerId: provider.providerId, modelId: provider.modelId },
    permissionMode: 'auto',
    pendingApproval: null,
  };
}

function notifyCopilot() {
  const copilot = buildCopilotState();
  for (const listener of copilotListeners) listener(copilot);
}

function downloadsSnapshot() {
  return { items: downloads.map((item) => ({ ...item })) };
}

function notifyDownloads() {
  const snapshotDownloads = downloadsSnapshot();
  for (const listener of downloadListeners) listener(snapshotDownloads);
}

function activeTab() {
  return tabs.find((tab) => tab.id === activeTabId) ?? null;
}

function snapshot() {
  return JSON.parse(JSON.stringify(state));
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTerminal(status) {
  return status === 'completed' || status === 'failed' || status === 'stopped';
}

function runSummary() {
  return {
    status: run?.status ?? null,
    statusReason: run?.statusReason ?? null,
    terminalReason: run?.terminalReason ?? null,
    stepCount: run?.stepCount ?? 0,
    savedCount: run?.savedCount ?? 0,
    skippedCount: run?.skippedCount ?? 0,
    failedCount: run?.failedCount ?? 0,
    activeMs: run?.activeMs ?? 0,
  };
}

function addEvent(type, data, message = null, stepId = null) {
  events.push({
    id: `mock-event-${run.id}-${++eventSeq}`,
    runId: run.id,
    seq: eventSeq,
    type,
    stepId,
    message,
    data,
    createdAt: Date.now(),
  });
}

function upsertRun(value) {
  const index = allRuns.findIndex((item) => item.id === value.id);
  if (index >= 0) allRuns[index] = value;
  else allRuns.push(value);
}

function publish(type, statusReason = undefined) {
  if (!run) return;
  if (statusReason !== undefined) run = { ...run, statusReason };
  run = { ...run, updatedAt: Date.now() };
  upsertRun(run);
  state = {
    available: true,
    activeRun: isTerminal(run.status) ? null : run,
    currentRun: run,
    runs: [run],
    provider,
  };
  addEvent(type, runSummary(), type === 'run-failed' ? run.lastError : null);
  const payload = { type, run };
  for (const listener of listeners) listener(payload);
}

function scheduleCompletion() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    if (!run || run.status !== 'running') return;
    const step = {
      id: 'mock-step-1',
      seq: 1,
      kind: 'capture',
      status: 'completed',
      title: 'Saved cat image',
      url: null,
      candidateId: 'cat-1',
      decision: 'save',
      reason: 'matches goal',
      confidence: 0.9,
    };
    run = { ...run, stepCount: 2, savedCount: 1 };
    addEvent('step-updated', { ...runSummary(), step }, 'Saved cat image', 'mock-step-1');
    run = {
      ...run,
      status: 'completed',
      statusReason: 'goal-reached',
      terminalReason: 'goal-reached',
      endedAt: Date.now(),
      activeSince: null,
      activeMs: 1500,
    };
    publish('run-completed');
  }, 1500);
}

function pauseRun() {
  if (!run || run.status !== 'running') return { ok: false, error: 'not-running' };
  if (timer) clearTimeout(timer);
  run = {
    ...run,
    status: 'paused',
    statusReason: 'user-paused',
    activeMs: (run.activeMs || 0) + (run.activeSince ? Date.now() - run.activeSince : 0),
    activeSince: null,
  };
  publish('run-paused');
  return { ok: true, run };
}

function resumeRun() {
  if (!run || !['paused', 'waiting_for_user', 'interrupted'].includes(run.status)) {
    return { ok: false, error: 'not-resumable' };
  }
  run = { ...run, status: 'running', statusReason: null, activeSince: Date.now() };
  publish('run-resumed');
  scheduleCompletion();
  return { ok: true, run };
}

function stopRun(reason = 'user-stopped') {
  if (!run) return { ok: false, error: 'no-run' };
  if (timer) clearTimeout(timer);
  run = {
    ...run,
    status: 'stopped',
    statusReason: reason,
    terminalReason: reason,
    endedAt: Date.now(),
    activeSince: null,
  };
  publish('run-stopped');
  return { ok: true, run };
}

const noop = () => undefined;
const unsubscribe = () => noop;

const api = {
  navigate: async () => ({ ok: true }),
  back: async () => ({ ok: true }),
  forward: async () => ({ ok: true }),
  reload: async () => ({ ok: true }),
  stop: async () => ({ ok: true }),
  getState: async () => navigation,
  openDevTools: async () => ({ ok: true }),
  captureStart: async () => ({ ok: true }),
  captureStop: async () => ({ ok: true }),
  captureSetVideoMode: async () => ({ ok: true }),
  captureSetGapFill: async () => ({ ok: true }),
  captureGetState: async () => null,
  captureScan: async () => ({ ok: true, result: { candidates: [] } }),
  captureSaveCandidates: async () => ({ ok: true, result: {} }),
  backendGetState: async () => null,
  backendGetInfo: async () => null,
  backendRequest: async () => ({ ok: false, error: 'mock-backend' }),
  backendRestart: async () => ({ ok: true }),
  openLibrary: async () => ({ ok: true }),
  download: async () => ({ ok: false, error: 'mock-download' }),
  viewSwitch: async (view) => {
    if (view === 'agent') return { ok: false, error: 'agent-view-removed' };
    navigation.view = 'page';
    session.view = 'page';
    const target = tabs.find((tab) => tab.kind === 'page');
    if (target) activeTabId = target.id;
    notifyNavigation();
    notifyTabs();
    return { ok: true, info: session };
  },
  tabsGetState: async () => tabsSnapshot(),
  tabCreate: async () => {
    const next = {
      id: `tab-page-${++tabCounter}`,
      kind: 'page',
      title: '新标签页',
      url: '',
      owner: 'user',
      loading: false,
      canGoBack: false,
      canGoForward: false,
      error: null,
    };
    tabs.push(next);
    activeTabId = next.id;
    navigation.view = 'page';
    session.view = 'page';
    notifyNavigation();
    notifyTabs();
    return { ok: true, state: tabsSnapshot(), info: session };
  },
  tabActivate: async (tabId) => {
    const target = tabs.find((tab) => tab.id === tabId);
    if (!target) return { ok: false, error: 'tab-not-found' };
    activeTabId = target.id;
    navigation.view = 'page';
    navigation.url = target.kind === 'app' ? '' : target.url || '';
    navigation.title = target.title || '';
    session.view = 'page';
    notifyNavigation();
    notifyTabs();
    return { ok: true, state: tabsSnapshot(), info: session };
  },
  tabClose: async (tabId) => {
    const index = tabs.findIndex((tab) => tab.id === tabId);
    if (index < 0) return { ok: false, error: 'tab-not-found' };
    const target = tabs[index];
    const pageCount = tabs.filter((tab) => tab.kind === 'page').length;
    if (target.kind === 'agent') return { ok: false, error: 'agent-tab-pinned' };
    if (pageCount <= 1) return { ok: false, error: 'last-tab' };
    tabs.splice(index, 1);
    if (activeTabId === tabId) {
      const next = tabs[Math.min(index, tabs.length - 1)];
      activeTabId = next?.id ?? tabs[0]?.id ?? null;
    }
    const active = activeTab();
    navigation.view = active?.kind ?? 'page';
    session.view = navigation.view;
    notifyNavigation();
    notifyTabs();
    return { ok: true, state: tabsSnapshot(), info: session };
  },
  sessionGetInfo: async () => session,
  sessionSetProfile: async () => ({ ok: true, info: session }),
  clearSiteData: async () => ({ ok: true }),
  onState: (callback) => {
    stateListeners.add(callback);
    return () => stateListeners.delete(callback);
  },
  onFocusAddressBar: unsubscribe,
  onCaptureState: unsubscribe,
  onBackendState: unsubscribe,
  onBackendEvent: unsubscribe,

  agentGetState: async () => snapshot(),
  agentGetEvents: async (runId, limit = 100) => ({
    ok: true,
    events: events.filter((event) => event.runId === runId).slice(-limit),
  }),
  agentListRuns: async (limit = 50) => ({
    ok: true,
    runs: [...allRuns].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit),
    activeRunId: state.activeRun?.id ?? null,
  }),
  agentGetRunDetail: async (runId) => {
    const found = allRuns.find((item) => item.id === runId);
    if (!found) return { ok: false, error: 'run-not-found' };
    const runEvents = events.filter((event) => event.runId === runId);
    const steps = [];
    if (found.status === 'completed' && runEvents.some((event) => event.type === 'step-updated')) {
      steps.push({
        id: 'mock-step-1',
        runId: found.id,
        seq: 1,
        kind: 'capture',
        status: 'completed',
        title: 'Saved cat image',
        url: null,
        candidateId: 'cat-1',
        decision: 'save',
        reason: 'matches goal',
        confidence: 0.9,
        startedAt: found.startedAt,
        endedAt: found.endedAt,
        payload: null,
      });
    }
    return { ok: true, detail: { run: found, steps, events: runEvents } };
  },
  agentStart: async (input) => {
    if (state.activeRun) return { ok: false, error: 'conflict' };
    await delay(120);
    const now = Date.now();
    runCounter += 1;
    eventSeq = 0;
    run = {
      id: `mock-run-${runCounter}`,
      goal: String(input?.goal || ''),
      targetUrl: input?.targetUrl ?? null,
      profile: 'shared',
      status: 'running',
      statusReason: null,
      createdAt: now,
      updatedAt: now,
      startedAt: now,
      endedAt: null,
      currentStepId: null,
      stepCount: 1,
      savedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      activeMs: 0,
      activeSince: now,
      limits: { maxSteps: 10, maxDurationMs: 3600000 },
      terminalReason: null,
      lastError: null,
      piSessionFile: null,
      metadata: null,
    };
    state = { available: true, activeRun: run, currentRun: run, runs: [run], provider };
    upsertRun(run);
    publish('run-started');
    scheduleCompletion();
    return { ok: true, run };
  },
  agentPause: async () => {
    await delay(120);
    return pauseRun();
  },
  agentResume: async () => {
    await delay(120);
    return resumeRun();
  },
  agentStop: async () => {
    await delay(120);
    return stopRun();
  },
  agentTakeover: async () => {
    await delay(120);
    if (!run || run.status !== 'running') return { ok: false, error: 'not-running' };
    if (timer) clearTimeout(timer);
    run = { ...run, status: 'waiting_for_user', statusReason: 'user-takeover', activeSince: null };
    publish('takeover-requested');
    navigation.view = 'agent';
    session.view = 'agent';
    activeTabId = tabs[0]?.id ?? null;
    notifyNavigation();
    notifyTabs();
    return { ok: true, run };
  },
  onAgentEvent: (callback) => {
    listeners.add(callback);
    return () => listeners.delete(callback);
  },
  onAgentProvider: (callback) => {
    providerListeners.add(callback);
    return () => providerListeners.delete(callback);
  },
  downloadsGetState: async () => downloadsSnapshot(),
  downloadCancel: async (id) => {
    const item = downloads.find((entry) => entry.id === id);
    if (!item) return { ok: false, error: 'download-not-found' };
    item.status = 'cancelled';
    item.completedAt = Date.now();
    notifyDownloads();
    return { ok: true, state: downloadsSnapshot() };
  },
  downloadOpen: async () => ({ ok: true }),
  downloadShow: async () => ({ ok: true }),
  downloadClear: async () => {
    downloads = downloads.filter((item) => item.status === 'progressing');
    notifyDownloads();
    return { ok: true, state: downloadsSnapshot() };
  },
  onDownloads: (callback) => {
    downloadListeners.add(callback);
    return () => downloadListeners.delete(callback);
  },
  onTabs: (callback) => {
    tabListeners.add(callback);
    return () => tabListeners.delete(callback);
  },
  permissionRespond: async (id, allowed) => {
    for (const listener of permissionResolvedListeners) listener({ id, allowed });
    return { ok: true };
  },
  onPermissionRequest: (callback) => {
    permissionRequestListeners.add(callback);
    return () => permissionRequestListeners.delete(callback);
  },
  onPermissionResolved: (callback) => {
    permissionResolvedListeners.add(callback);
    return () => permissionResolvedListeners.delete(callback);
  },
  agentTestPermission: async () => {
    const request = {
      id: 'perm-1',
      permission: 'media',
      origin: 'https://example.com',
      requestingUrl: 'https://example.com/',
    };
    for (const listener of permissionRequestListeners) listener(request);
    return { ok: true, request };
  },
  findStart: async () => ({ ok: true }),
  findStop: async () => ({ ok: true }),
  findNext: async () => ({ ok: true }),
  findPrevious: async () => ({ ok: true }),
  onFindResult: (callback) => {
    findResultListeners.add(callback);
    return () => findResultListeners.delete(callback);
  },
  onFocusFind: (callback) => {
    focusFindListeners.add(callback);
    return () => focusFindListeners.delete(callback);
  },
  agentTestFind: async () => {
    for (const listener of focusFindListeners) listener();
    for (const listener of findResultListeners) {
      listener({
        activeTabId,
        requestId: 1,
        matches: 2,
        activeMatchOrdinal: 1,
        finalUpdate: true,
      });
    }
    return { ok: true };
  },
  zoomGet: async () => ({ ok: true, zoom: zoomState }),
  zoomSet: async (delta) => {
    const level = Math.max(-5, Math.min(5, zoomState.level + delta));
    zoomState = {
      level,
      percent: Math.round(Math.pow(1.2, level) * 100),
    };
    for (const listener of zoomListeners) listener(zoomState);
    return { ok: true, zoom: zoomState };
  },
  zoomReset: async () => {
    zoomState = { level: 0, percent: 100 };
    for (const listener of zoomListeners) listener(zoomState);
    return { ok: true, zoom: zoomState };
  },
  onZoom: (callback) => {
    zoomListeners.add(callback);
    return () => zoomListeners.delete(callback);
  },
  copilotGetState: async () => buildCopilotState(),
  copilotSend: async (content, interrupt) => {
    void interrupt;
    const turnId = `chat-turn-${++copilotCounter + 1}`;
    const user = {
      id: `chat-u-${copilotCounter}`,
      threadId: 'main',
      role: 'user',
      content,
      turnId,
      createdAt: Date.now(),
    };
    copilotMessages.push(user);
    const turn = {
      id: turnId,
      threadId: 'main',
      userMessageId: user.id,
      runId: null,
      status: 'running',
      createdAt: Date.now(),
      endedAt: null,
      run: null,
      tools: [],
    };
    copilotTurns.push(turn);
    notifyCopilot();
    await delay(50);
    for (const listener of copilotThinkingListeners) listener('正在组织回答…');
    await delay(50);
    const partial = `已完成：${content.slice(0, 2)}`;
    for (const listener of copilotDeltaListeners) listener(partial);
    await delay(200);
    turn.status = 'answered';
    turn.endedAt = Date.now();
    copilotMessages.push({
      id: `chat-a-${copilotCounter}`,
      threadId: 'main',
      role: 'assistant',
      content: `已完成：${content}`,
      turnId,
      createdAt: Date.now(),
    });
    notifyCopilot();
    return { ok: true, state: buildCopilotState() };
  },
  copilotControl: async () => ({ ok: true, state: buildCopilotState() }),
  copilotThreads: async () => ({ ok: true, threads: buildCopilotState().threads }),
  copilotCreateThread: async () => ({ ok: true, state: buildCopilotState() }),
  copilotSwitchThread: async () => ({ ok: true, state: buildCopilotState() }),
  copilotRenameThread: async () => ({ ok: true, state: buildCopilotState() }),
  copilotPinThread: async () => ({ ok: true, state: buildCopilotState() }),
  copilotListModels: async () => ({
    ok: true,
    models: [
      {
        providerId: provider.providerId,
        providerName: provider.providerName,
        modelId: provider.modelId,
        label: `${provider.providerName} · ${provider.modelId}`,
      },
    ],
    selection: { providerId: provider.providerId, modelId: provider.modelId },
  }),
  copilotSetModel: async () => ({ ok: true, state: buildCopilotState() }),
  copilotSetPermissionMode: async () => ({ ok: true, state: buildCopilotState() }),
  copilotResolveApproval: async () => ({ ok: true, state: buildCopilotState() }),
  agentConfigGet: async () => ({
    ok: true,
    config: {
      providers: [
        {
          id: 'ollama',
          name: 'Ollama',
          preset: 'ollama',
          api: 'openai-completions',
          baseUrl: 'http://localhost:11434/v1',
          models: [{ id: 'mock-model' }],
          consentGranted: false,
          active: true,
          local: true,
          hasSecret: false,
          available: true,
          reason: null,
        },
      ],
      activeProviderId: 'ollama',
      chatSelection: { providerId: 'ollama', modelId: 'mock-model' },
      chat: {
        personality: { presetId: 'assistant', instructions: null },
        workingDir: null,
        defaultWorkingDir: '/tmp/mock-ai-workspace',
        agentsMdPresent: false,
      },
    },
  }),
  agentProviderSave: async () => ({ ok: true }),
  agentProviderRemove: async () => ({ ok: true }),
  agentProviderSetActive: async () => ({ ok: true }),
  agentProviderSetSecret: async () => ({ ok: true }),
  agentProviderTest: async () => ({ ok: true, reachable: true, status: 200, models: [] }),
  agentChatConfigSet: async () => ({ ok: true }),
  agentPickWorkspace: async () => ({ ok: true, path: null }),
  confirmRespond: async () => ({ ok: true }),
  onConfirmRequest: (callback) => {
    confirmListeners.add(callback);
    return () => confirmListeners.delete(callback);
  },
  agentTestConfirm: async () => {
    const request = {
      id: 'confirm-1',
      title: 'AI 请求关闭用户标签',
      message: '关闭“Example”？',
      confirmLabel: '关闭标签',
      denyLabel: '保留标签',
    };
    for (const listener of confirmListeners) listener(request);
    return { ok: true };
  },
  onCopilot: (callback) => {
    copilotListeners.add(callback);
    return () => copilotListeners.delete(callback);
  },
  onCopilotDelta: (callback) => {
    copilotDeltaListeners.add(callback);
    return () => copilotDeltaListeners.delete(callback);
  },
  onCopilotThinkingDelta: (callback) => {
    copilotThinkingListeners.add(callback);
    return () => copilotThinkingListeners.delete(callback);
  },
  appGetPreferences: async () => ({ ...appPreferences }),
  appSetLaunchAtLogin: async (enabled) => {
    appPreferences = { ...appPreferences, launchAtLogin: enabled };
    return { ok: true, preferences: { ...appPreferences } };
  },
  appSetPanelState: async (panel, open) => {
    appPreferences = {
      ...appPreferences,
      [panel === 'chat' ? 'chatOpen' : 'captureOpen']: open,
    };
    const panels = {
      chatOpen: appPreferences.chatOpen,
      captureOpen: appPreferences.captureOpen,
    };
    for (const listener of panelListeners) listener(panels);
    return { ok: true, panels, preferences: { ...appPreferences } };
  },
  appShowMenu: async () => ({ ok: true }),
  appOpenTab: async (route) => {
    const titles = {
      library: '媒体库',
      'ai-settings': 'AI 设置',
      downloads: '下载',
      'desktop-settings': '桌面设置',
    };
    const title = titles[route] || route;
    let target = tabs.find((tab) => tab.kind === 'app' && tab.appRoute === route);
    if (!target) {
      target = {
        id: `app-${route}`,
        kind: 'app',
        title,
        url: '',
        owner: 'user',
        appRoute: route,
        loading: false,
        canGoBack: false,
        canGoForward: false,
        error: null,
      };
      tabs.push(target);
    }
    activeTabId = target.id;
    navigation.view = 'page';
    navigation.url = '';
    navigation.title = title;
    notifyNavigation();
    notifyTabs();
    return { ok: true, state: tabsSnapshot(), info: session };
  },
  onPanels: (callback) => {
    panelListeners.add(callback);
    return () => panelListeners.delete(callback);
  },
  agentTestDegrade: async () => {
    provider = {
      ...provider,
      providerId: null,
      providerName: null,
      available: false,
      degraded: true,
      reason: 'Ollama 模型不可用',
      checkedAt: Date.now(),
    };
    state = { ...state, provider };
    notifyProvider();
    return { ok: true };
  },
  agentCheckProvider: async () => {
    provider = {
      ...provider,
      providerId: 'ollama',
      providerName: 'Ollama',
      available: true,
      degraded: false,
      reason: null,
      checkedAt: Date.now(),
    };
    state = { ...state, provider };
    notifyProvider();
    return { ok: true, provider };
  },
};

contextBridge.exposeInMainWorld('desktop', api);
