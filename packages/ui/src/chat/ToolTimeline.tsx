import React from 'react';
import type { ChatTurnView } from 'desktop/ipc/contract';
import {
  isTerminalTurn,
  toolArgsLine,
  toolArgsText,
  toolResultText,
  toolStatus,
} from './view-model';

const STATUS_LABEL: Record<string, string> = {
  success: '完成',
  error: '失败',
  loading: '运行中',
  abort: '跳过',
};

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={open ? 'chat-chevron open' : 'chat-chevron'}
      viewBox="0 0 12 12"
      width="12"
      height="12"
    >
      <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function StatusDot({ status }: { status: string }) {
  return <span className={`chat-tool-dot chat-tool-${status}`} aria-label={STATUS_LABEL[status]} />;
}

/**
 * Collapsible tool timeline for one turn. The group is expanded while the turn
 * is live and collapses at a terminal status unless the user overrides it.
 */
export function ToolTimeline({ turn }: { turn: ChatTurnView }) {
  const [overrides, setOverrides] = React.useState<Record<string, boolean>>({});
  if (turn.tools.length === 0) return null;
  const expanded = overrides[turn.id] ?? !isTerminalTurn(turn);
  const toggle = (): void => {
    setOverrides((current) => ({ ...current, [turn.id]: !expanded }));
  };
  return (
    <div className="chat-timeline" data-testid="chat-timeline">
      <button
        type="button"
        className="chat-timeline-head"
        onClick={toggle}
        aria-expanded={expanded}
      >
        <Chevron open={expanded} />
        <span>运行了 {turn.tools.length} 个工具</span>
      </button>
      {expanded && (
        <div className="chat-timeline-rows">
          {turn.tools.map((tool) => {
            const status = toolStatus(tool);
            const args = toolArgsText(tool);
            const result = toolResultText(tool);
            return (
              <details className="chat-tool-row" key={tool.id} data-testid="chat-tool-row">
                <summary>
                  <StatusDot status={status} />
                  <span className="chat-tool-name">{tool.title || tool.kind}</span>
                  <span className="chat-tool-args">
                    {args || toolArgsLine(tool) || tool.status}
                  </span>
                </summary>
                <div className="chat-tool-detail">
                  <div className="chat-tool-label">参数</div>
                  <pre>{args || '—'}</pre>
                  <div className="chat-tool-label">结果</div>
                  <pre>{result || tool.reason || '—'}</pre>
                </div>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
