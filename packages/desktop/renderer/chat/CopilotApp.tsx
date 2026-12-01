import { Bubble, Prompts, Sender, Think, ThoughtChain, Welcome, XProvider } from '@ant-design/x';
import { Alert, Button, Collapse, ConfigProvider, Space, Spin, Typography, theme } from 'antd';
import React from 'react';
import { api } from './api';
import type {
  AgentRun,
  AgentRunDetail,
  ChatMessage,
  ChatToolCard,
  ChatTurnView,
  CopilotAction,
  CopilotState,
} from '../../src/ipc/contract';
import {
  STARTERS,
  activeTurnOf,
  contextText,
  toolDescription,
  toolStatus,
  turnStatusLine,
} from './view-model';

function thoughtItems(tools: ChatToolCard[]) {
  return tools.map((tool) => ({
    key: tool.id,
    title: `${tool.kind} · ${tool.title}`,
    description: toolDescription(tool) || tool.status,
    status: toolStatus(tool),
    collapsible: true,
    content:
      tool.data === null || tool.data === undefined ? null : (
        <pre className="copilot-tool-json">{JSON.stringify(tool.data, null, 2)}</pre>
      ),
  }));
}

function AnswerCard({
  reasoning,
  text,
  thinking,
  loadingReasoning = false,
}: {
  reasoning: string;
  text: string;
  thinking: boolean;
  loadingReasoning?: boolean;
}) {
  return (
    <div className="copilot-answer-card">
      {reasoning ? (
        <Think
          title="思考过程"
          loading={loadingReasoning}
          defaultExpanded
          data-testid="copilot-thinking-process"
        >
          <div className="copilot-thinking-text">{reasoning}</div>
        </Think>
      ) : thinking ? (
        <div className="copilot-thinking" data-testid="copilot-thinking">
          <Spin size="small" /> <span>思考中…</span>
        </div>
      ) : null}
      {text ? <div className="copilot-answer-text">{text}</div> : null}
    </div>
  );
}

function MessageBubble({
  message,
  turn,
  reasoning = '',
}: {
  message: ChatMessage;
  turn: ChatTurnView | null;
  reasoning?: string;
}) {
  const isUser = message.role === 'user';
  const content = reasoning ? (
    <AnswerCard reasoning={reasoning} text={message.content} thinking={false} />
  ) : (
    message.content
  );
  return (
    <div className="copilot-message-row" data-testid="copilot-message" data-role={message.role}>
      <Bubble
        placement={isUser ? 'end' : 'start'}
        content={content}
        variant={isUser ? 'filled' : 'outlined'}
      />
      {isUser && turn && turn.tools.length > 0 && (
        <div className="copilot-tools" data-testid="copilot-tool">
          <ThoughtChain items={thoughtItems(turn.tools)} />
        </div>
      )}
    </div>
  );
}

function LegacyRuns({
  open,
  onToggle,
  runs,
  details,
  loading,
  onLoadDetails,
}: {
  open: boolean;
  onToggle: () => void;
  runs: AgentRun[];
  details: Record<string, AgentRunDetail>;
  loading: boolean;
  onLoadDetails: (id: string) => void;
}) {
  return (
    <div className="copilot-legacy">
      <Button size="small" data-testid="copilot-legacy" onClick={onToggle}>
        历史
      </Button>
      {open && (
        <div className="copilot-legacy-list">
          {loading && <Typography.Text type="secondary">加载中…</Typography.Text>}
          <Collapse
            ghost
            size="small"
            onChange={(key) => {
              const id = Array.isArray(key) ? key[0] : key;
              if (typeof id === 'string') onLoadDetails(id);
            }}
            items={runs.map((run) => {
              const detail = details[run.id];
              return {
                key: run.id,
                label: `${run.status} · ${run.goal}`,
                children: (
                  <div className="copilot-legacy-detail">
                    <div>{run.targetUrl || '无目标网址'}</div>
                    <div>
                      步骤 {run.stepCount} · 保存 {run.savedCount} · 跳过 {run.skippedCount} · 失败{' '}
                      {run.failedCount}
                    </div>
                    {detail ? (
                      <div className="copilot-legacy-steps">
                        {detail.steps.map((step) => (
                          <div key={step.id}>
                            #{step.seq} {step.kind} · {step.title} · {step.status}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Typography.Text type="secondary">展开加载步骤…</Typography.Text>
                    )}
                  </div>
                ),
              };
            })}
          />
        </div>
      )}
    </div>
  );
}

function CopilotBody({ state, error }: { state: CopilotState | null; error: string }) {
  const [draft, setDraft] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [localError, setLocalError] = React.useState('');
  const [legacyOpen, setLegacyOpen] = React.useState(false);
  const [legacyRuns, setLegacyRuns] = React.useState<AgentRun[]>([]);
  const [legacyDetails, setLegacyDetails] = React.useState<Record<string, AgentRunDetail>>({});
  const [loadingLegacy, setLoadingLegacy] = React.useState(false);
  const [streamingText, setStreamingText] = React.useState('');
  const [reasoningText, setReasoningText] = React.useState('');
  const chatScrollRef = React.useRef<HTMLDivElement>(null);
  const stickToBottomRef = React.useRef(true);

  const messages = state?.messages ?? [];
  const turns = state?.turns ?? [];
  const turnByUser = new Map(turns.map((turn) => [turn.userMessageId, turn]));
  const activeTurn = activeTurnOf(state);
  const latestTurn = turns.length > 0 ? turns[turns.length - 1] : null;
  const responseComplete =
    latestTurn !== null && ['answered', 'stopped', 'failed'].includes(latestTurn.status);
  const showStreaming = Boolean(streamingText) && !responseComplete;
  const run = activeTurn?.run ?? null;
  const queued = state?.queuedCount ?? 0;
  const running = run?.status === 'running';
  const resumable =
    run?.status === 'paused' || run?.status === 'waiting_for_user' || run?.status === 'interrupted';
  const busy = sending || state === null;

  React.useEffect(() => {
    if (!stickToBottomRef.current) return;
    const frame = requestAnimationFrame(() => {
      const chat = chatScrollRef.current;
      if (chat) chat.scrollTop = chat.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [messages, turns, sending, streamingText, reasoningText, loadingLegacy]);

  React.useEffect(() => {
    const removeDelta = api.onCopilotDelta((delta) => {
      setStreamingText((current) => current + delta);
    });
    const removeThinking = api.onCopilotThinkingDelta((delta) => {
      setReasoningText((current) => current + delta);
    });
    return () => {
      removeDelta();
      removeThinking();
    };
  }, []);

  async function send(content = draft) {
    const text = content.trim();
    if (!text || sending || !state?.available) return;
    stickToBottomRef.current = true;
    setDraft('');
    setSending(true);
    setLocalError('');
    try {
      const result = await api.copilotSend(text);
      if (!result?.ok) setLocalError(result?.error || '发送失败');
    } catch (err) {
      setLocalError(String(err));
    } finally {
      setSending(false);
    }
  }

  async function cancelChat() {
    setLocalError('');
    try {
      const result = await api.copilotControl('stop');
      if (!result?.ok && result?.error !== 'chat-not-active') {
        setLocalError(result?.error || '停止失败');
      }
    } catch (err) {
      setLocalError(String(err));
    }
  }

  async function control(action: CopilotAction) {
    setLocalError('');
    try {
      const result = await api.copilotControl(action);
      if (!result?.ok) setLocalError(result?.error || '操作失败');
    } catch (err) {
      setLocalError(String(err));
    }
  }

  async function toggleLegacy() {
    if (legacyOpen) {
      setLegacyOpen(false);
      return;
    }
    setLegacyOpen(true);
    setLoadingLegacy(true);
    setLocalError('');
    try {
      const result = await api.agentListRuns(20);
      if (!result?.ok) setLocalError(result?.error || '读取旧运行失败');
      else setLegacyRuns(result.runs ?? []);
    } catch (err) {
      setLocalError(String(err));
    } finally {
      setLoadingLegacy(false);
    }
  }

  async function loadLegacyDetails(id: string) {
    if (legacyDetails[id]) return;
    try {
      const result = await api.agentGetRunDetail(id);
      if (result?.ok && result.detail) {
        setLegacyDetails((current) => ({ ...current, [id]: result.detail! }));
      }
    } catch {
      // Detail loading is best-effort.
    }
  }

  const statusText = turnStatusLine(activeTurn, queued);

  return (
    <div
      className="copilot-react"
      data-testid="copilot-root"
      ref={chatScrollRef}
      onScroll={() => {
        const chat = chatScrollRef.current;
        if (!chat) return;
        stickToBottomRef.current = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 40;
      }}
    >
      <div className="copilot-context" data-testid="copilot-context">
        {contextText(state)}
      </div>

      <div className="copilot-stream" data-testid="copilot-messages">
        {messages.length === 0 ? (
          <div className="copilot-welcome">
            <Welcome title="Copilot" description="告诉我想做什么，我会操作当前页面并汇报进度。" />
            <Prompts
              items={STARTERS}
              onItemClick={(info) => {
                const text = STARTERS.find((item) => item.key === info.data.key)?.label;
                if (text) void send(text);
              }}
            />
          </div>
        ) : (
          messages.map((message, index) => (
            <MessageBubble
              key={message.id}
              message={message}
              turn={turnByUser.get(message.id) ?? null}
              reasoning={
                responseComplete && message.role === 'assistant' && index === messages.length - 1
                  ? reasoningText
                  : ''
              }
            />
          ))
        )}
      </div>

      {sending && !responseComplete && (
        <div className="copilot-message-row" data-testid="copilot-streaming" data-role="assistant">
          <Bubble
            placement="start"
            variant="outlined"
            content={
              <AnswerCard
                reasoning={reasoningText}
                text={streamingText}
                thinking={!reasoningText && !streamingText}
                loadingReasoning={!streamingText}
              />
            }
          />
        </div>
      )}

      <LegacyRuns
        open={legacyOpen}
        onToggle={() => void toggleLegacy()}
        runs={legacyRuns}
        details={legacyDetails}
        loading={loadingLegacy}
        onLoadDetails={(id) => void loadLegacyDetails(id)}
      />

      {(activeTurn || queued > 0) && (
        <div className="copilot-status" data-testid="copilot-status">
          <div className="copilot-status-text" data-testid="copilot-status-text">
            {statusText}
          </div>
          <Space size={4} wrap>
            <Button
              size="small"
              data-testid="copilot-pause"
              disabled={!running}
              onClick={() => void control('pause')}
            >
              暂停
            </Button>
            <Button
              size="small"
              data-testid="copilot-resume"
              disabled={!resumable}
              onClick={() => void control('resume')}
            >
              恢复
            </Button>
            <Button
              size="small"
              data-testid="copilot-takeover"
              disabled={!running}
              onClick={() => void control('takeover')}
            >
              接管
            </Button>
          </Space>
        </div>
      )}

      {(error || localError) && (
        <div data-testid="copilot-error">
          <Alert type="error" showIcon className="copilot-error" message={localError || error} />
        </div>
      )}

      <div className="copilot-composer" data-testid="copilot-sender">
        <Sender
          value={draft}
          onChange={setDraft}
          onSubmit={(value) => void send(value)}
          loading={sending}
          disabled={busy || !state?.available}
          placeholder="告诉 Copilot 你想做什么…"
        />
        <div className="copilot-composer-row">
          {sending ? (
            <Button
              type="primary"
              danger
              size="small"
              data-testid="copilot-stop"
              onClick={() => void cancelChat()}
            >
              停止
            </Button>
          ) : (
            <Button
              type="primary"
              size="small"
              data-testid="copilot-send"
              disabled={busy || !state?.available || !draft.trim()}
              onClick={() => void send()}
            >
              发送
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CopilotApp() {
  const [state, setState] = React.useState<CopilotState | null>(null);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    let active = true;
    const unsubscribe = api.onCopilot((next) => {
      if (active) setState(next);
    });
    void api
      .copilotGetState()
      .then((next) => {
        if (active) setState(next);
      })
      .catch((err) => {
        if (active) setError(String(err));
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return (
    <ConfigProvider
      button={{ autoInsertSpace: false }}
      theme={{
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary: '#4f8cff',
          colorBgBase: '#111111',
          colorBgContainer: '#181818',
          colorBorder: '#2a2a2a',
          colorText: '#e8e8e8',
          colorTextSecondary: '#9aa0a6',
          borderRadius: 6,
        },
      }}
    >
      <XProvider>
        <CopilotBody state={state} error={error} />
      </XProvider>
    </ConfigProvider>
  );
}
