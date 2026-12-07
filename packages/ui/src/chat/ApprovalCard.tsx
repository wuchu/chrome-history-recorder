import React from 'react';
import type { ChatApprovalDecision, ChatApprovalState } from 'desktop/ipc/contract';
import { useI18n } from '../i18n';

interface ApprovalCardProps {
  approval: ChatApprovalState | null;
  onResolve: (id: string, decision: ChatApprovalDecision) => Promise<unknown> | void;
}

/**
 * Pending tool-approval card. Arguments stay inside a closed disclosure; the
 * allow/deny actions resolve the request through the desktop bridge.
 */
export function ApprovalCard({ approval, onResolve }: ApprovalCardProps) {
  const { t } = useI18n();
  const [resolving, setResolving] = React.useState(false);

  React.useEffect(() => {
    setResolving(false);
  }, [approval?.id]);

  if (!approval) return null;

  const resolve = async (decision: ChatApprovalDecision): Promise<void> => {
    if (resolving) return;
    setResolving(true);
    try {
      await onResolve(approval.id, decision);
    } finally {
      setResolving(false);
    }
  };

  return (
    <div className="chat-approval" data-testid="chat-approval">
      <div className="chat-approval-title">{approval.title}</div>
      <div className="chat-approval-meta">
        <span>{approval.source}</span>
        <span className="chat-approval-tool">{approval.toolName}</span>
      </div>
      <details className="chat-approval-args">
        <summary>{t('chat.tool.params')}</summary>
        <pre>{approval.arguments}</pre>
      </details>
      <div className="chat-approval-actions">
        <button
          type="button"
          className="chat-allow"
          data-testid="chat-approval-allow"
          disabled={resolving}
          onClick={() => void resolve('allow')}
        >
          {t('chat.approval.allow')}
        </button>
        <button
          type="button"
          className="chat-deny"
          data-testid="chat-approval-deny"
          disabled={resolving}
          onClick={() => void resolve('deny')}
        >
          {t('chat.approval.deny')}
        </button>
      </div>
    </div>
  );
}

export default ApprovalCard;
