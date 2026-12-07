import { describe, expect, it } from 'vitest';
import { SOURCE_LOCALE, translate, type MessageKey, type MessageParams } from 'i18n';
import {
  activeTurnOf,
  activityLabel,
  activityOf,
  contextText,
  groupThreads,
  toolDescription,
  toolStatus,
  turnStatusLine,
} from '../src/chat/view-model';
import type { ChatThread, ChatToolCard, ChatTurnView, CopilotState } from 'desktop/ipc/contract';

const t = (key: MessageKey, params?: MessageParams) => translate(SOURCE_LOCALE, key, params);

function tool(status: string): ChatToolCard {
  return {
    id: 'tool-1',
    stepId: 'step-1',
    kind: 'capture',
    title: 'Saved cat',
    status,
    decision: 'save',
    reason: 'matches goal',
    confidence: 0.9,
    url: 'https://example.com/cat.jpg',
    message: null,
    createdAt: 1,
    data: null,
  };
}

function state(overrides: Partial<CopilotState> = {}): CopilotState {
  return {
    available: true,
    thread: { id: 'main', title: 'Copilot', pinned: false, createdAt: 1, updatedAt: 1 },
    threads: [],
    messages: [],
    turns: [],
    activeTurnId: null,
    provider: {
      providerId: 'ollama',
      providerName: 'Ollama',
      modelId: 'mock',
      baseUrl: 'http://localhost:11434/v1',
      local: true,
      available: true,
      degraded: false,
      reason: null,
      checkedAt: 1,
    },
    activeTab: {
      id: 'tab-1',
      title: 'Example',
      url: 'https://example.com/',
      loading: false,
      canGoBack: false,
      canGoForward: false,
      error: null,
      active: true,
      closable: false,
      owner: 'user',
      capturing: false,
    },
    agentTargetTab: null,
    tabs: [],
    queuedCount: 0,
    modelId: 'mock',
    providerId: 'ollama',
    providerName: 'Ollama',
    selection: { providerId: 'ollama', modelId: 'mock' },
    permissionMode: 'auto',
    pendingApproval: null,
    ...overrides,
  };
}

describe('groupThreads', () => {
  function thread(id: string, updatedAt: number, pinned = false): ChatThread {
    return { id, title: id, pinned, createdAt: updatedAt, updatedAt };
  }

  const local = (year: number, month: number, day: number, hour = 12): number =>
    new Date(year, month, day, hour).getTime();

  it('buckets unpinned threads by local day and keeps pinned first', () => {
    const groups = groupThreads(
      [
        thread('earlier', local(2025, 10, 20)),
        thread('week', local(2026, 0, 10)),
        thread('yesterday', local(2026, 0, 14, 18)),
        thread('today', local(2026, 0, 15, 9)),
        thread('pinned-old', local(2025, 9, 1), true),
      ],
      t,
      local(2026, 0, 15, 12)
    );

    expect(groups.map((group) => group.key)).toEqual([
      'pinned',
      'today',
      'yesterday',
      'week',
      'earlier',
    ]);
    expect(groups.map((group) => group.label)).toEqual(['置顶', '今天', '昨天', '7 天', '更早']);
    expect(groups[0]?.threads.map((entry) => entry.id)).toEqual(['pinned-old']);
    expect(groups[1]?.threads.map((entry) => entry.id)).toEqual(['today']);
    expect(groups[4]?.threads.map((entry) => entry.id)).toEqual(['earlier']);
  });

  it('treats the seven-day boundary as the first day of the week bucket', () => {
    const groups = groupThreads(
      [thread('edge', local(2026, 0, 9)), thread('just-outside', local(2026, 0, 8))],
      t,
      local(2026, 0, 15, 12)
    );

    expect(groups.find((group) => group.key === 'week')?.threads.map((entry) => entry.id)).toEqual([
      'edge',
    ]);
    expect(
      groups.find((group) => group.key === 'earlier')?.threads.map((entry) => entry.id)
    ).toEqual(['just-outside']);
  });

  it('returns no groups without threads', () => {
    expect(groupThreads([], t, Date.now())).toEqual([]);
  });
});

describe('copilot view model', () => {
  function chatTurn(overrides: Partial<ChatTurnView> = {}): ChatTurnView {
    return {
      id: 'turn-1',
      threadId: 'main',
      userMessageId: 'msg-1',
      runId: null,
      status: 'queued',
      createdAt: 1,
      endedAt: null,
      run: null,
      tools: [],
      ...overrides,
    } as ChatTurnView;
  }

  function run(status: string) {
    return {
      status,
      savedCount: 0,
      skippedCount: 0,
      failedCount: 0,
    } as unknown as ChatTurnView['run'];
  }

  it('maps tool status/description safely', () => {
    expect(toolStatus(tool('failed'))).toBe('error');
    expect(toolStatus(tool('started'))).toBe('loading');
    expect(toolStatus(tool('completed'))).toBe('success');
    expect(toolStatus(tool('skipped'))).toBe('abort');
    expect(toolDescription(tool('completed'), t)).toContain('matches goal');
    expect(toolDescription(tool('completed'), t)).toContain('0.9');
  });

  it('selects the active turn or the latest non-terminal run', () => {
    const running = {
      id: 'turn-1',
      threadId: 'main',
      userMessageId: 'm1',
      runId: 'run-1',
      status: 'running',
      createdAt: 1,
      endedAt: null,
      run: { status: 'running', savedCount: 1, skippedCount: 0, failedCount: 0 },
      tools: [],
    } as unknown as ChatTurnView;
    const completed = {
      ...running,
      id: 'turn-2',
      run: { status: 'completed', savedCount: 2, skippedCount: 0, failedCount: 0 },
    } as ChatTurnView;
    expect(activeTurnOf(state({ turns: [completed, running] }))?.id).toBe('turn-1');
    expect(activeTurnOf(state({ turns: [completed], activeTurnId: 'turn-2' }))?.id).toBe('turn-2');
  });

  it('builds context and status text', () => {
    const base = state();
    expect(contextText(base, t)).toContain('Example');
    expect(contextText(base, t)).toContain('Ollama');
    const backgroundState = state({
      activeTab: { ...base.activeTab!, id: 'tab-2', title: '媒体库' },
      agentTargetTab: { ...base.activeTab!, title: 'Example' },
    });
    expect(contextText(backgroundState, t)).toContain('AI 目标：Example');

    const turn = {
      id: 'turn-1',
      threadId: 'main',
      userMessageId: 'm1',
      runId: 'run-1',
      status: 'running',
      createdAt: 1,
      endedAt: null,
      run: {
        status: 'running',
        savedCount: 3,
        skippedCount: 1,
        failedCount: 0,
      },
      tools: [],
    } as unknown as ChatTurnView;
    expect(turnStatusLine(turn, 2, t)).toContain('运行中');
    expect(turnStatusLine(turn, 2, t)).toContain('保存 3');
    expect(turnStatusLine(turn, 2, t)).toContain('排队 2');
  });

  it('derives live activity from the active or newest live turn', () => {
    const running = chatTurn({ status: 'running', runId: 'run-1', run: run('running') });
    expect(activityOf(state({ turns: [running], activeTurnId: running.id }))).toEqual({
      kind: 'live',
      turn: running,
    });

    const paused = chatTurn({ id: 'turn-2', status: 'paused', runId: 'run-2', run: run('paused') });
    expect(activityOf(state({ turns: [running, paused] }))).toEqual({ kind: 'live', turn: paused });

    const waiting = chatTurn({
      id: 'turn-3',
      status: 'waiting_for_user',
      runId: 'run-3',
      run: run('waiting_for_user'),
    });
    expect(activityOf(state({ turns: [waiting] }))?.turn.status).toBe('waiting_for_user');
  });

  it('falls back to the newest queued turn and reports the queued count', () => {
    const first = chatTurn({ id: 'turn-1' });
    const second = chatTurn({ id: 'turn-2' });
    const activity = activityOf(state({ turns: [first, second], queuedCount: 2 }));
    expect(activity).toMatchObject({ kind: 'queued', count: 2 });
    expect(activity?.kind === 'queued' ? activity.turn.id : '').toBe('turn-2');

    const live = chatTurn({ status: 'running', runId: 'run-1', run: run('running') });
    expect(
      activityOf(state({ turns: [live, second], activeTurnId: live.id, queuedCount: 1 }))
    ).toMatchObject({ kind: 'live' });
  });

  it('ignores terminal turns, including restart-recovered interrupts', () => {
    expect(activityOf(null)).toBeNull();
    expect(activityOf(state({ turns: [] }))).toBeNull();
    const interrupted = chatTurn({
      status: 'interrupted',
      runId: 'run-1',
      run: run('interrupted'),
    });
    const completed = chatTurn({ status: 'completed', runId: 'run-2', run: run('completed') });
    expect(activityOf(state({ turns: [completed, interrupted] }))).toBeNull();
  });

  it('labels queued and live activity', () => {
    expect(activityLabel({ kind: 'queued', turn: chatTurn(), count: 1 }, t)).toBe(
      '已排队，等待当前任务完成…'
    );
    expect(activityLabel({ kind: 'queued', turn: chatTurn(), count: 3 }, t)).toContain('排队 3');
    expect(activityLabel({ kind: 'live', turn: chatTurn({ status: 'paused' }) }, t)).toBe('已暂停');
    expect(activityLabel({ kind: 'live', turn: chatTurn({ status: 'waiting_for_user' }) }, t)).toBe(
      '等待你接管页面…'
    );
    expect(activityLabel({ kind: 'live', turn: chatTurn({ status: 'running' }) }, t)).toBe(
      '正在思考…'
    );
  });
});
