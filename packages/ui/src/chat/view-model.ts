import type { ChatThread, ChatToolCard, ChatTurnView, CopilotState } from 'desktop/ipc/contract';

export const TURN_LABELS: Record<string, string> = {
  queued: '排队中',
  running: '运行中',
  paused: '已暂停',
  waiting_for_user: '等待接管',
  completed: '已完成',
  failed: '失败',
  stopped: '已停止',
  interrupted: '已中断',
  answered: '已回复',
};

export const PERMISSION_LABELS: Record<string, string> = {
  auto: '自动（只读）',
  ask: '每次询问',
  full: '完全放行',
};

export const STARTERS = [
  { key: 'observe', label: '总结当前页面' },
  { key: 'media', label: '找出并保存当前页面的媒体' },
  { key: 'tabs', label: '列出所有页面标签' },
];

export type ThreadGroupKey = 'pinned' | 'today' | 'yesterday' | 'week' | 'earlier';

export interface ThreadGroup {
  key: ThreadGroupKey;
  label: string;
  threads: ChatThread[];
}

const THREAD_GROUP_LABELS: Record<ThreadGroupKey, string> = {
  pinned: '置顶',
  today: '今天',
  yesterday: '昨天',
  week: '7 天',
  earlier: '更早',
};

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/**
 * Group threads for the history drawer: pinned first, then local-calendar
 * recency buckets. Pinned threads never appear in a recency bucket.
 */
export function groupThreads(threads: ChatThread[], now = Date.now()): ThreadGroup[] {
  const today = startOfDay(now);
  const yesterday = startOfDay(today - 24 * 60 * 60 * 1000);
  const week = startOfDay(today - 6 * 24 * 60 * 60 * 1000);
  const buckets: Record<ThreadGroupKey, ChatThread[]> = {
    pinned: [],
    today: [],
    yesterday: [],
    week: [],
    earlier: [],
  };
  for (const thread of threads) {
    if (thread.pinned) {
      buckets.pinned.push(thread);
      continue;
    }
    if (thread.updatedAt >= today) buckets.today.push(thread);
    else if (thread.updatedAt >= yesterday) buckets.yesterday.push(thread);
    else if (thread.updatedAt >= week) buckets.week.push(thread);
    else buckets.earlier.push(thread);
  }
  const order: ThreadGroupKey[] = ['pinned', 'today', 'yesterday', 'week', 'earlier'];
  return order
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({ key, label: THREAD_GROUP_LABELS[key], threads: buckets[key] }));
}

export function activeTurnOf(state: CopilotState | null): ChatTurnView | null {
  if (!state) return null;
  const direct = state.turns.find((turn) => turn.id === state.activeTurnId);
  if (direct) return direct;
  return (
    [...state.turns]
      .reverse()
      .find((turn) => turn.run && !['completed', 'failed', 'stopped'].includes(turn.run.status)) ??
    null
  );
}

export function contextText(state: CopilotState | null): string {
  if (!state) return '正在连接 Copilot…';
  const active = state.activeTab;
  const provider = state.provider;
  const providerText = provider
    ? provider.degraded
      ? `AI 降级：${provider.reason || '模型不可用'}`
      : `${provider.activeProvider === 'ollama' ? 'Ollama' : provider.activeProvider === 'cloud' ? 'Cloud' : '规则'} · ${provider.modelId || ''}`
    : '';
  if (!active) return providerText ? `无页面 · ${providerText}` : '无页面';
  const target =
    state.agentTargetTab && state.agentTargetTab.id !== active.id
      ? ` · AI 目标：${state.agentTargetTab.title || '页面标签'}`
      : '';
  return `上下文：${active.title || '新标签页'}${active.owner === 'agent' ? ' · AI 控制中' : ''} · ${state.tabs.length} 个标签${target}${providerText ? ` · ${providerText}` : ''}`;
}

export function toolStatus(tool: ChatToolCard): 'success' | 'error' | 'loading' | 'abort' {
  if (tool.status === 'failed') return 'error';
  if (tool.status === 'started') return 'loading';
  if (tool.status === 'completed') return 'success';
  return 'abort';
}

export function toolDescription(tool: ChatToolCard): string {
  return [
    tool.decision ? `决策 ${tool.decision}` : '',
    tool.reason ? `理由：${tool.reason}` : '',
    typeof tool.confidence === 'number' ? `置信度 ${tool.confidence}` : '',
    tool.url ? `URL：${tool.url}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function turnStatusLine(turn: ChatTurnView | null, queuedCount: number): string {
  if (!turn && queuedCount === 0) return '';
  const run = turn?.run ?? null;
  const label = turn ? TURN_LABELS[turn.status] || turn.status : '排队中';
  const counts = run
    ? ` · 保存 ${run.savedCount} · 跳过 ${run.skippedCount} · 失败 ${run.failedCount}`
    : '';
  const takeover = run?.status === 'waiting_for_user' ? ' · 请在当前页面完成登录/验证后恢复' : '';
  return `${label}${counts}${queuedCount ? ` · 排队 ${queuedCount}` : ''}${takeover}`;
}

function readRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function compactJson(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** First-line argument preview for a collapsed timeline row. */
export function toolArgsLine(tool: ChatToolCard): string {
  const data = readRecord(tool.data);
  if (data) {
    for (const key of ['arguments', 'args', 'input', 'params', 'value']) {
      if (data[key] !== undefined) return compactJson(data[key]).slice(0, 160);
    }
  }
  return tool.reason || tool.url || tool.decision || '';
}

/** Pretty arguments for an expanded timeline row. */
export function toolArgsText(tool: ChatToolCard): string {
  const data = readRecord(tool.data);
  if (data) {
    for (const key of ['arguments', 'args', 'input', 'params', 'value']) {
      if (data[key] !== undefined) {
        return typeof data[key] === 'string'
          ? (data[key] as string)
          : JSON.stringify(data[key], null, 2);
      }
    }
  }
  return tool.reason || tool.url || '';
}

/** Pretty result for an expanded timeline row. */
export function toolResultText(tool: ChatToolCard): string {
  const data = readRecord(tool.data);
  if (data && data.result !== undefined) return JSON.stringify(data.result, null, 2);
  if (tool.message) return tool.message;
  if (tool.data !== null && tool.data !== undefined) return JSON.stringify(tool.data, null, 2);
  return '';
}

export function isTerminalTurn(turn: ChatTurnView): boolean {
  return (
    turn.status === 'completed' ||
    turn.status === 'failed' ||
    turn.status === 'stopped' ||
    turn.status === 'interrupted' ||
    turn.status === 'answered'
  );
}
