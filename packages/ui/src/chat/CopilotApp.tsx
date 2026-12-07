import { ConfigProvider } from 'antd';
import React from 'react';
import type {
  ChatApprovalDecision,
  ChatMessage,
  ChatThread,
  ChatTurnView,
  CopilotModelOption,
  CopilotState,
  GlassState,
} from 'desktop/ipc/contract';
import { api } from './api';
import ApprovalCard from './ApprovalCard';
import Composer from './Composer';
import HistoryDrawer from './HistoryDrawer';
import { ToolTimeline } from './ToolTimeline';
import { TurnActivityBubble } from './TurnActivity';
import { STARTERS, activityOf, type Translate } from './view-model';
import { useI18n } from '../i18n';

function PlusIcon() {
  return (
    <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
      <path d="M7 2.5v9M2.5 7h9" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function HistoryIcon() {
  return (
    <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true">
      <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M7 4v3.2l2.2 1.3" fill="none" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

function ChatHeader({
  drawerOpen,
  onNew,
  onToggleHistory,
}: {
  drawerOpen: boolean;
  onNew: () => void;
  onToggleHistory: () => void;
}) {
  const { t } = useI18n();
  return (
    <header className="chat-header" data-testid="chat-header">
      <div className="chat-title">Copilot</div>
      <div className="chat-header-actions">
        <button
          type="button"
          className="chat-icon-button"
          data-testid="chat-new"
          aria-label={t('chat.newThread')}
          onClick={onNew}
        >
          <PlusIcon />
        </button>
        <button
          type="button"
          className={drawerOpen ? 'chat-icon-button active' : 'chat-icon-button'}
          data-testid="chat-history"
          aria-label={t('chat.history')}
          onClick={onToggleHistory}
        >
          <HistoryIcon />
        </button>
      </div>
    </header>
  );
}

function StarterPrompts({ onPick }: { onPick: (text: string) => void }) {
  const { t } = useI18n();
  return (
    <div className="chat-empty">
      <div className="chat-empty-title">{t('chat.emptyTitle')}</div>
      <div className="chat-empty-hint">{t('chat.emptyHint')}</div>
      <div className="chat-starters">
        {STARTERS.map((starter) => (
          <button type="button" key={starter.key} onClick={() => onPick(t(starter.labelKey))}>
            {t(starter.labelKey)}
          </button>
        ))}
      </div>
    </div>
  );
}

function UserMessage({ message }: { message: ChatMessage }) {
  return (
    <div className="chat-message user" data-testid="chat-message" data-role="user">
      <div className="chat-user-bubble">{message.content}</div>
    </div>
  );
}

function AssistantMessage({
  message,
  turn,
  reasoning,
}: {
  message: ChatMessage;
  turn: ChatTurnView | null;
  reasoning: string;
}) {
  const { t } = useI18n();
  return (
    <div className="chat-message assistant" data-testid="chat-message" data-role="assistant">
      {reasoning ? (
        <details className="chat-reasoning">
          <summary>{t('chat.reasoning')}</summary>
          <div>{reasoning}</div>
        </details>
      ) : null}
      <div className="chat-assistant-text">{message.content}</div>
      {turn ? <ToolTimeline turn={turn} /> : null}
    </div>
  );
}

function errorText(code: string | undefined, fallback: string, t: Translate): string {
  if (!code) return fallback;
  if (code === 'chat-unavailable') return t('chat.error.unavailable');
  if (code === 'message-required') return t('chat.error.messageRequired');
  if (code === 'chat-timeout') return t('chat.error.timeout');
  return code;
}

function CopilotSurface() {
  const { t } = useI18n();
  const [state, setState] = React.useState<CopilotState | null>(null);
  const [loadError, setLoadError] = React.useState('');
  const [localError, setLocalError] = React.useState('');
  const [dock, setDock] = React.useState<'off' | 'floating' | 'docked'>('floating');
  const [glass, setGlass] = React.useState<GlassState | null>(null);
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [draft, setDraft] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [streamingText, setStreamingText] = React.useState('');
  const [reasoningText, setReasoningText] = React.useState('');
  const [models, setModels] = React.useState<CopilotModelOption[]>([]);
  const [modelsLoading, setModelsLoading] = React.useState(true);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const stickToBottomRef = React.useRef(true);
  const liveTurnIdRef = React.useRef<string | null>(null);
  const streamTurnRef = React.useRef<string | null>(null);
  const thinkTurnRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    let active = true;
    const offCopilot = api.onCopilot((next) => {
      if (active) setState(next);
    });
    const offPanels = api.onPanels((next) => {
      if (active) setDock(next.chatDock);
    });
    const offDelta = api.onCopilotDelta((delta) => {
      if (!active) return;
      const turnId = liveTurnIdRef.current;
      if (streamTurnRef.current !== turnId) {
        streamTurnRef.current = turnId;
        setStreamingText(delta);
        return;
      }
      setStreamingText((current) => current + delta);
    });
    const offThinking = api.onCopilotThinkingDelta((delta) => {
      if (!active) return;
      const turnId = liveTurnIdRef.current;
      if (thinkTurnRef.current !== turnId) {
        thinkTurnRef.current = turnId;
        setReasoningText(delta);
        return;
      }
      setReasoningText((current) => current + delta);
    });
    const offGlass = api.onGlass((next) => {
      if (active) setGlass(next);
    });
    const offProvider = api.onAgentProvider(() => {
      void api
        .copilotListModels()
        .then((result) => {
          if (active && result?.ok && Array.isArray(result.models)) setModels(result.models);
        })
        .catch(() => undefined);
    });
    void api
      .getGlass()
      .then((next) => {
        if (active && next) setGlass(next);
      })
      .catch(() => undefined);
    void api
      .copilotGetState()
      .then((next) => {
        if (active) setState(next);
      })
      .catch((error) => {
        if (active) setLoadError(String(error));
      });
    void api
      .appGetPanelState()
      .then((result) => {
        if (active && result?.ok && result.panels) setDock(result.panels.chatDock);
      })
      .catch(() => undefined);
    void api
      .copilotListModels()
      .then((result) => {
        if (!active) return;
        if (result?.ok && Array.isArray(result.models)) setModels(result.models);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setModelsLoading(false);
      });
    return () => {
      active = false;
      offCopilot();
      offPanels();
      offDelta();
      offThinking();
      offGlass();
      offProvider();
    };
  }, []);

  const messages = state?.messages ?? [];
  const turns = state?.turns ?? [];
  const turnById = new Map(turns.map((turn) => [turn.id, turn]));
  const turnByUserMessage = new Map(turns.map((turn) => [turn.userMessageId, turn]));
  const activity = activityOf(state);
  const queuedCount = state?.queuedCount ?? turns.filter((turn) => turn.status === 'queued').length;
  const available = Boolean(state?.available);
  const liveTurnId = activity?.kind === 'live' ? activity.turn.id : null;
  liveTurnIdRef.current = liveTurnId;
  const streamedText =
    liveTurnId !== null && streamTurnRef.current === liveTurnId ? streamingText : '';
  const streamedReasoning =
    liveTurnId !== null && thinkTurnRef.current === liveTurnId ? reasoningText : '';
  const activityKey = activity
    ? `${activity.kind}:${activity.turn.id}:${activity.turn.status}`
    : 'none';

  React.useEffect(() => {
    document.body.classList.toggle('chat-glass', glass?.active === true);
  }, [glass]);

  React.useEffect(() => {
    if (!stickToBottomRef.current) return;
    const frame = requestAnimationFrame(() => {
      const scroll = scrollRef.current;
      if (scroll) scroll.scrollTop = scroll.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [messages.length, streamingText, reasoningText, sending, activityKey, queuedCount]);

  async function send(text = draft) {
    const content = text.trim();
    if (!content || sending || !available) return;
    stickToBottomRef.current = true;
    setDraft('');
    setSending(true);
    streamTurnRef.current = null;
    thinkTurnRef.current = null;
    setStreamingText('');
    setReasoningText('');
    setLocalError('');
    try {
      const result = await api.copilotSend(content);
      if (!result?.ok) setLocalError(errorText(result?.error, t('chat.error.send'), t));
    } catch (error) {
      setLocalError(String(error));
    } finally {
      setSending(false);
    }
  }

  async function stop() {
    setLocalError('');
    try {
      const result = await api.copilotControl('stop');
      if (!result?.ok && result?.error !== 'chat-not-active') {
        setLocalError(errorText(result?.error, t('chat.error.stop'), t));
      }
    } catch (error) {
      setLocalError(String(error));
    }
  }

  async function createThread() {
    setLocalError('');
    setDrawerOpen(false);
    try {
      const result = await api.copilotCreateThread();
      if (!result?.ok) setLocalError(errorText(result?.error, t('chat.error.createThread'), t));
    } catch (error) {
      setLocalError(String(error));
    }
  }

  async function switchThread(id: string) {
    if (id === state?.thread.id) {
      setDrawerOpen(false);
      return;
    }
    setLocalError('');
    setDrawerOpen(false);
    streamTurnRef.current = null;
    thinkTurnRef.current = null;
    setStreamingText('');
    setReasoningText('');
    try {
      const result = await api.copilotSwitchThread(id);
      if (!result?.ok) setLocalError(errorText(result?.error, t('chat.error.switchThread'), t));
    } catch (error) {
      setLocalError(String(error));
    }
  }

  async function pinThread(thread: ChatThread, pinned: boolean) {
    try {
      const result = await api.copilotPinThread(thread.id, pinned);
      if (!result?.ok) setLocalError(errorText(result?.error, t('chat.error.pin'), t));
    } catch (error) {
      setLocalError(String(error));
    }
  }

  async function selectModel(providerId: string, modelId: string) {
    setLocalError('');
    try {
      const result = await api.copilotSetModel(providerId, modelId);
      if (!result?.ok) setLocalError(errorText(result?.error, t('chat.error.model'), t));
    } catch (error) {
      setLocalError(String(error));
    }
  }

  async function selectPermissionMode(mode: 'auto' | 'ask' | 'full') {
    setLocalError('');
    try {
      const result = await api.copilotSetPermissionMode(mode);
      if (!result?.ok) setLocalError(errorText(result?.error, t('chat.error.mode'), t));
    } catch (error) {
      setLocalError(String(error));
    }
  }

  async function resolveApproval(id: string, decision: ChatApprovalDecision) {
    setLocalError('');
    try {
      const result = await api.copilotResolveApproval(id, decision);
      if (!result?.ok) setLocalError(errorText(result?.error, t('chat.error.approval'), t));
    } catch (error) {
      setLocalError(String(error));
    }
  }

  const lastAssistantIndex = (() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index].role === 'assistant') return index;
    }
    return -1;
  })();

  return (
    <div
      className="chat-root"
      data-dock={dock}
      data-glass={glass?.active ? 'true' : 'false'}
      data-testid="chat-root"
    >
      <ChatHeader
        drawerOpen={drawerOpen}
        onNew={() => void createThread()}
        onToggleHistory={() => setDrawerOpen((open) => !open)}
      />
      <div
        className="chat-scroll"
        data-testid="chat-messages"
        ref={scrollRef}
        onScroll={() => {
          const scroll = scrollRef.current;
          if (!scroll) return;
          stickToBottomRef.current =
            scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 48;
        }}
      >
        <div className="chat-list">
          {state === null && !loadError ? (
            <div className="chat-initializing">{t('chat.initializing')}</div>
          ) : messages.length === 0 && !sending && !activity ? (
            <StarterPrompts onPick={(text) => void send(text)} />
          ) : (
            messages.map((message, index) => {
              if (message.role === 'user') {
                return <UserMessage key={message.id} message={message} />;
              }
              if (message.role !== 'assistant') return null;
              const turn =
                (message.turnId ? turnById.get(message.turnId) : null) ??
                turnByUserMessage.get(message.id) ??
                null;
              return (
                <AssistantMessage
                  key={message.id}
                  message={message}
                  turn={turn}
                  reasoning={index === lastAssistantIndex ? reasoningText : ''}
                />
              );
            })
          )}
          <TurnActivityBubble
            activity={activity}
            sending={sending}
            text={streamedText}
            reasoning={streamedReasoning}
            queuedCount={queuedCount}
          />
        </div>
      </div>
      {state?.pendingApproval ? (
        <ApprovalCard approval={state.pendingApproval} onResolve={resolveApproval} />
      ) : null}
      {(loadError || localError) && (
        <div className="chat-error" data-testid="chat-error">
          {localError || loadError}
        </div>
      )}
      <Composer
        draft={draft}
        onDraft={setDraft}
        onSend={() => void send()}
        onStop={() => void stop()}
        busy={sending || activity?.kind === 'live'}
        available={available}
        permissionMode={state?.permissionMode ?? 'auto'}
        onPermissionMode={(mode) => void selectPermissionMode(mode)}
        providerId={state?.providerId ?? null}
        modelId={state?.modelId ?? null}
        models={models}
        modelsLoading={modelsLoading}
        onModel={(providerId, modelId) => void selectModel(providerId, modelId)}
      />
      <HistoryDrawer
        open={drawerOpen}
        threads={state?.threads ?? []}
        activeThreadId={state?.thread.id ?? ''}
        onClose={() => setDrawerOpen(false)}
        onSwitch={(id) => void switchThread(id)}
        onPin={(id, pinned) => {
          const thread = state?.threads.find((entry) => entry.id === id);
          if (thread) void pinThread(thread, pinned);
        }}
        onNew={() => void createThread()}
      />
    </div>
  );
}

export default function CopilotApp() {
  return (
    <ConfigProvider button={{ autoInsertSpace: false }}>
      <CopilotSurface />
    </ConfigProvider>
  );
}
