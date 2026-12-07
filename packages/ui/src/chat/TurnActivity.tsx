import { useI18n } from '../i18n';
import { ToolTimeline } from './ToolTimeline';
import { activityLabel, turnStatusLine, type TurnActivity } from './view-model';

interface TurnActivityBubbleProps {
  activity: TurnActivity | null;
  sending: boolean;
  text: string;
  reasoning: string;
  queuedCount: number;
}

export function TurnActivityBubble({
  activity,
  sending,
  text,
  reasoning,
  queuedCount,
}: TurnActivityBubbleProps) {
  const { t } = useI18n();
  if (!activity && !sending) return null;
  const turn = activity?.kind === 'live' ? activity.turn : null;
  const liveText = activity?.kind === 'live' ? text : '';
  const liveReasoning = activity?.kind === 'live' ? reasoning : '';
  const mode = activity
    ? activity.kind === 'queued'
      ? 'queued'
      : activity.turn.status
    : 'sending';
  const label = activity ? activityLabel(activity, t) : t('chat.activity.sending');
  const status = turn ? turnStatusLine(turn, queuedCount, t) : '';
  return (
    <div
      className="chat-message assistant streaming"
      data-testid="chat-streaming"
      data-activity={mode}
    >
      {liveReasoning ? (
        <details className="chat-reasoning" open>
          <summary>{t('chat.reasoning')}</summary>
          <div>{liveReasoning}</div>
        </details>
      ) : null}
      {liveText ? (
        <div className="chat-assistant-text">{liveText}</div>
      ) : (
        <div className="chat-thinking">{label}</div>
      )}
      {turn ? <ToolTimeline turn={turn} /> : null}
      {status ? <div className="chat-status-line">{status}</div> : null}
    </div>
  );
}
