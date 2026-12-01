import type { ChatToolCard, ChatTurnView, CopilotState } from '../../src/ipc/contract';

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

export const STARTERS = [
  { key: 'observe', label: '总结当前页面' },
  { key: 'media', label: '找出并保存当前页面的媒体' },
  { key: 'tabs', label: '列出所有页面标签' },
];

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
