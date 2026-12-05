import { ConfigProvider } from 'antd';
import React from 'react';
import type {
  ChatApprovalDecision,
  ChatMessage,
  ChatThread,
  ChatTurnView,
  CopilotState,
  GlassState,
} from 'desktop/ipc/contract';
import { api } from './api';
import ApprovalCard from './ApprovalCard';
import Composer from './Composer';
import HistoryDrawer from './HistoryDrawer';
import { ToolTimeline } from './ToolTimeline';
import { STARTERS, activeTurnOf } from './view-model';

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
  return (
    <header className="chat-header" data-testid="chat-header">
      <div className="chat-title">Copilot</div>
      <div className="chat-header-actions">
        <button
          type="button"
          className="chat-icon-button"
          data-testid="chat-new"
          aria-label="新对话"
          onClick={onNew}
        >
          <PlusIcon />
        </button>
        <button
          type="button"
          className={drawerOpen ? 'chat-icon-button active' : 'chat-icon-button'}
          data-testid="chat-history"
          aria-label="对话历史"
          onClick={onToggleHistory}
        >
          <HistoryIcon />
        </button>
      </div>
    </header>
  );
}

function StarterPrompts({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="chat-empty">
      <div className="chat-empty-title">你好，我是 Copilot</div>
      <div className="chat-empty-hint">用自然语言告诉我你想做什么，我会在这里回复。</div>
      <div className="chat-starters">
        {STARTERS.map((starter) => (
          <button type="button" key={starter.key} onClick={() => onPick(starter.label)}>
            {starter.label}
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
  return (
    <div className="chat-message assistant" data-testid="chat-message" data-role="assistant">
      {reasoning ? (
        <details className="chat-reasoning">
          <summary>思考过程</summary>
          <div>{reasoning}</div>
        </details>
      ) : null}
      <div className="chat-assistant-text">{message.content}</div>
      {turn ? <ToolTimeline turn={turn} /> : null}
    </div>
  );
}

function StreamingMessage({
  text,
  reasoning,
  turn,
}: {
  text: string;
  reasoning: string;
  turn: ChatTurnView | null;
}) {
  return (
    <div className="chat-message assistant streaming" data-testid="chat-streaming">
      {reasoning ? (
        <details className="chat-reasoning" open>
          <summary>思考过程</summary>
          <div>{reasoning}</div>
        </details>
      ) : null}
      {text ? (
        <div className="chat-assistant-text">{text}</div>
      ) : (
        <div className="chat-thinking">正在思考…</div>
      )}
      {turn ? <ToolTimeline turn={turn} /> : null}
    </div>
  );
}

function errorText(code: string | undefined, fallback: string): string {
  if (!code) return fallback;
  if (code === 'chat-unavailable') return 'Copilot 暂不可用，请检查模型配置。';
  if (code === 'message-required') return '请输入消息。';
  if (code === 'chat-timeout') return '回复超时，请重试。';
  return code;
}

function CopilotSurface() {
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
  const [models, setModels] = React.useState<string[]>([]);
  const [modelsLoading, setModelsLoading] = React.useState(true);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const stickToBottomRef = React.useRef(true);

  React.useEffect(() => {
    let active = true;
    const offCopilot = api.onCopilot((next) => {
      if (active) setState(next);
    });
    const offPanels = api.onPanels((next) => {
      if (active) setDock(next.chatDock);
    });
    const offDelta = api.onCopilotDelta((delta) => {
      if (active) setStreamingText((current) => current + delta);
    });
    const offThinking = api.onCopilotThinkingDelta((delta) => {
      if (active) setReasoningText((current) => current + delta);
    });
    const offGlass = api.onGlass((next) => {
      if (active) setGlass(next);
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
    };
  }, []);

  const messages = state?.messages ?? [];
  const turns = state?.turns ?? [];
  const turnById = new Map(turns.map((turn) => [turn.id, turn]));
  const turnByUserMessage = new Map(turns.map((turn) => [turn.userMessageId, turn]));
  const activeTurn = activeTurnOf(state);
  const available = Boolean(state?.available);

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
  }, [messages.length, streamingText, reasoningText, sending]);

  async function send(text = draft) {
    const content = text.trim();
    if (!content || sending || !available) return;
    stickToBottomRef.current = true;
    setDraft('');
    setSending(true);
    setStreamingText('');
    setReasoningText('');
    setLocalError('');
    try {
      const result = await api.copilotSend(content);
      if (!result?.ok) setLocalError(errorText(result?.error, '发送失败'));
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
        setLocalError(errorText(result?.error, '停止失败'));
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
      if (!result?.ok) setLocalError(errorText(result?.error, '新建对话失败'));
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
    setStreamingText('');
    setReasoningText('');
    try {
      const result = await api.copilotSwitchThread(id);
      if (!result?.ok) setLocalError(errorText(result?.error, '切换对话失败'));
    } catch (error) {
      setLocalError(String(error));
    }
  }

  async function pinThread(thread: ChatThread, pinned: boolean) {
    try {
      const result = await api.copilotPinThread(thread.id, pinned);
      if (!result?.ok) setLocalError(errorText(result?.error, '置顶失败'));
    } catch (error) {
      setLocalError(String(error));
    }
  }

  async function selectModel(modelId: string) {
    setLocalError('');
    try {
      const result = await api.copilotSetModel(modelId);
      if (!result?.ok) setLocalError(errorText(result?.error, '切换模型失败'));
    } catch (error) {
      setLocalError(String(error));
    }
  }

  async function selectPermissionMode(mode: 'auto' | 'ask' | 'full') {
    setLocalError('');
    try {
      const result = await api.copilotSetPermissionMode(mode);
      if (!result?.ok) setLocalError(errorText(result?.error, '切换模式失败'));
    } catch (error) {
      setLocalError(String(error));
    }
  }

  async function resolveApproval(id: string, decision: ChatApprovalDecision) {
    setLocalError('');
    try {
      const result = await api.copilotResolveApproval(id, decision);
      if (!result?.ok) setLocalError(errorText(result?.error, '审批失败'));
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
            <div className="chat-initializing">正在连接 Copilot…</div>
          ) : messages.length === 0 && !sending ? (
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
          {sending && (
            <StreamingMessage text={streamingText} reasoning={reasoningText} turn={activeTurn} />
          )}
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
        sending={sending}
        available={available}
        permissionMode={state?.permissionMode ?? 'auto'}
        onPermissionMode={(mode) => void selectPermissionMode(mode)}
        modelId={state?.modelId ?? null}
        models={models}
        modelsLoading={modelsLoading}
        onModel={(modelId) => void selectModel(modelId)}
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
