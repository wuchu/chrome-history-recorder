import type { ChatThread, ChatToolCard, ChatTurnView, CopilotState } from 'desktop/ipc/contract';
import type { MessageKey, MessageParams } from 'i18n';
import { PROVIDER_REASON_KEYS } from '../i18n/provider-reason';

export type Translate = (key: MessageKey, params?: MessageParams) => string;

const TURN_LABELS: Record<string, MessageKey> = {
  queued: 'chat.turn.queued',
  running: 'chat.turn.running',
  paused: 'chat.turn.paused',
  waiting_for_user: 'chat.turn.waitingForUser',
  completed: 'chat.turn.completed',
  failed: 'chat.turn.failed',
  stopped: 'chat.turn.stopped',
  interrupted: 'chat.turn.interrupted',
  answered: 'chat.turn.answered',
};

export const PERMISSION_LABELS: Record<string, MessageKey> = {
  auto: 'chat.permission.auto',
  ask: 'chat.permission.ask',
  full: 'chat.permission.full',
};

export const STARTERS: Array<{ key: string; labelKey: MessageKey }> = [
  { key: 'observe', labelKey: 'chat.starter.observe' },
  { key: 'media', labelKey: 'chat.starter.media' },
  { key: 'tabs', labelKey: 'chat.starter.tabs' },
];

type ThreadGroupKey = 'pinned' | 'today' | 'yesterday' | 'week' | 'earlier';

interface ThreadGroup {
  key: ThreadGroupKey;
  label: string;
  threads: ChatThread[];
}

const THREAD_GROUP_LABELS: Record<ThreadGroupKey, MessageKey> = {
  pinned: 'chat.group.pinned',
  today: 'chat.group.today',
  yesterday: 'chat.group.yesterday',
  week: 'chat.group.week',
  earlier: 'chat.group.earlier',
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
export function groupThreads(threads: ChatThread[], t: Translate, now = Date.now()): ThreadGroup[] {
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
    .map((key) => ({ key, label: t(THREAD_GROUP_LABELS[key]), threads: buckets[key] }));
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

export type TurnActivity =
  | { kind: 'live'; turn: ChatTurnView }
  | { kind: 'queued'; turn: ChatTurnView; count: number };

function isLiveTurn(turn: ChatTurnView): boolean {
  return (
    turn.status === 'running' || turn.status === 'paused' || turn.status === 'waiting_for_user'
  );
}

/**
 * Resolve the turn the chat should show activity for: the blocking turn first,
 * then the newest live turn, then the newest queued turn. Terminal statuses,
 * including restart-recovered `interrupted`, never produce activity.
 */
export function activityOf(state: CopilotState | null): TurnActivity | null {
  if (!state) return null;
  const turns = state.turns;
  const direct = state.activeTurnId
    ? turns.find((turn) => turn.id === state.activeTurnId)
    : undefined;
  if (direct && isLiveTurn(direct)) return { kind: 'live', turn: direct };
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    if (isLiveTurn(turns[index])) return { kind: 'live', turn: turns[index] };
  }
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    if (turns[index].status !== 'queued') continue;
    const count =
      state.queuedCount > 0
        ? state.queuedCount
        : turns.filter((turn) => turn.status === 'queued').length;
    return { kind: 'queued', turn: turns[index], count };
  }
  return null;
}

export function activityLabel(activity: TurnActivity, t: Translate): string {
  if (activity.kind === 'queued') {
    return activity.count > 1
      ? `${t('chat.activity.queued')} · ${t('chat.status.queued', { count: activity.count })}`
      : t('chat.activity.queued');
  }
  if (activity.turn.status === 'paused') return t('chat.activity.paused');
  if (activity.turn.status === 'waiting_for_user') return t('chat.activity.waiting');
  return t('chat.activity.thinking');
}

export function contextText(state: CopilotState | null, t: Translate): string {
  if (!state) return t('chat.context.connecting');
  const active = state.activeTab;
  const provider = state.provider;
  const providerName = state.providerName ?? provider?.providerName ?? 'AI';
  const providerText = provider
    ? provider.degraded
      ? t('chat.context.degraded', {
          reason: provider.reason
            ? t(PROVIDER_REASON_KEYS[provider.reason])
            : t('chat.context.modelUnavailable'),
        })
      : `${providerName}${state.modelId ? ` · ${state.modelId}` : ''}`
    : '';
  const parts: string[] = [];
  if (!active) {
    parts.push(t('chat.context.noPage'));
  } else {
    parts.push(t('chat.context.active', { title: active.title || t('chat.context.newTab') }));
    if (active.owner === 'agent') parts.push(t('chat.context.controlling'));
    parts.push(t('chat.context.tabCount', { count: state.tabs.length }));
    if (state.agentTargetTab && state.agentTargetTab.id !== active.id) {
      parts.push(
        t('chat.context.agentTarget', {
          title: state.agentTargetTab.title || t('chat.context.pageFallback'),
        })
      );
    }
  }
  if (providerText) parts.push(providerText);
  return parts.join(' · ');
}

export function toolStatus(tool: ChatToolCard): 'success' | 'error' | 'loading' | 'abort' {
  if (tool.status === 'failed') return 'error';
  if (tool.status === 'started') return 'loading';
  if (tool.status === 'completed') return 'success';
  return 'abort';
}

export function toolDescription(tool: ChatToolCard, t: Translate): string {
  return [
    tool.decision ? t('chat.tool.decision', { decision: tool.decision }) : '',
    tool.reason ? t('chat.tool.reason', { reason: tool.reason }) : '',
    typeof tool.confidence === 'number'
      ? t('chat.tool.confidence', { confidence: tool.confidence })
      : '',
    tool.url ? t('chat.tool.url', { url: tool.url }) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function turnStatusLine(
  turn: ChatTurnView | null,
  queuedCount: number,
  t: Translate
): string {
  if (!turn && queuedCount === 0) return '';
  const run = turn?.run ?? null;
  const labelKey = turn ? TURN_LABELS[turn.status] : undefined;
  const label = labelKey ? t(labelKey) : turn ? turn.status : t('chat.turn.queued');
  const parts = [label];
  if (run) {
    parts.push(
      t('chat.status.counts', {
        saved: run.savedCount,
        skipped: run.skippedCount,
        failed: run.failedCount,
      })
    );
  }
  if (queuedCount) parts.push(t('chat.status.queued', { count: queuedCount }));
  if (run?.status === 'waiting_for_user') parts.push(t('chat.status.takeover'));
  return parts.join(' · ');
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
