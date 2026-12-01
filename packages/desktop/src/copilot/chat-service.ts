import { redactText } from '../diagnostics/redact';
import type {
  PiProviderConfig,
  PiWorkerTransport,
  PiWorkerTransportOptions,
  PiWorkerToMain,
} from '../agent/pi/protocol';
import type { ChatStore } from './chat-store';
import type { ChatTurn } from './types';

export const COPILOT_CHAT_SYSTEM_PROMPT = [
  'You are the Copilot for Capture Browser, a desktop browser app.',
  'This build supports normal conversation only. Do not use tools, do not claim to browse pages,',
  'and do not pretend to click, navigate, capture, or save media.',
  'If the user asks you to perform a browser task, briefly explain that execution mode is not enabled yet.',
  'Answer concisely in the user language, and maintain context across the conversation.',
].join(' ');

export interface PiChatServiceOptions {
  chat: ChatStore;
  createTransport: (options: PiWorkerTransportOptions) => PiWorkerTransport;
  workerPath: string;
  agentDir: string;
  provider: PiProviderConfig;
  modelId: string;
  env?: Record<string, string>;
  onDelta?: (delta: string) => void;
  onThinkingDelta?: (delta: string) => void;
  onUpdate?: () => void;
  onError?: (error: unknown, context: string) => void;
  timeoutMs?: number;
  now?: () => number;
}

export class ChatCancelledError extends Error {
  constructor() {
    super('chat-cancelled');
    this.name = 'ChatCancelledError';
  }
}

const DEFAULT_CHAT_TIMEOUT_MS = 120_000;
const MAX_HISTORY_MESSAGES = 20;

/**
 * A tools-disabled Pi session for ordinary conversation. Execution (browser
 * tools, runs, pause/takeover) remains disabled until the execution mode is
 * implemented; this service never starts AgentRunManager runs.
 */
export class PiChatService {
  private readonly chat: ChatStore;
  private readonly createTransport: PiChatServiceOptions['createTransport'];
  private readonly workerPath: string;
  private readonly agentDir: string;
  private readonly provider: PiProviderConfig;
  private readonly modelId: string;
  private readonly env: Record<string, string>;
  private readonly onDelta?: (delta: string) => void;
  private readonly onThinkingDelta?: (delta: string) => void;
  private readonly onUpdate?: () => void;
  private readonly onError: (error: unknown, context: string) => void;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private busy = false;
  private activeCancel: (() => void) | null = null;

  constructor(options: PiChatServiceOptions) {
    this.chat = options.chat;
    this.createTransport = options.createTransport;
    this.workerPath = options.workerPath;
    this.agentDir = options.agentDir;
    this.provider = options.provider;
    this.modelId = options.modelId;
    this.env = options.env ?? {};
    this.onDelta = options.onDelta;
    this.onThinkingDelta = options.onThinkingDelta;
    this.onUpdate = options.onUpdate;
    this.onError =
      options.onError ??
      ((error, context) => {
        console.error(`[copilot-chat] ${context}: ${redactText(String(error))}`);
      });
    this.timeoutMs = options.timeoutMs ?? DEFAULT_CHAT_TIMEOUT_MS;
    this.now = options.now ?? Date.now;
  }

  isBusy(): boolean {
    return this.busy;
  }

  cancel(): boolean {
    const cancel = this.activeCancel;
    if (!cancel) return false;
    cancel();
    return true;
  }

  async send(content: string): Promise<ChatTurn> {
    const text = content.trim();
    if (!text) throw new Error('message-required');
    if (this.busy) throw new Error('chat-busy');
    this.busy = true;

    const message = this.chat.appendMessage({ role: 'user', content: text });
    const turn = this.chat.createTurn({
      userMessageId: message.id,
      status: 'running',
    });
    this.emit();

    try {
      const history = this.chat
        .listMessages(MAX_HISTORY_MESSAGES + 1)
        .filter((entry) => entry.id !== message.id)
        .slice(-MAX_HISTORY_MESSAGES)
        .map((entry) => `${entry.role}: ${entry.content}`)
        .join('\n');
      const prompt = history
        ? `Conversation so far:\n${history}\n\nCurrent user message:\n${text}`
        : text;
      const reply = await this.runPrompt(turn.id, prompt);
      this.chat.appendMessage({
        role: 'assistant',
        content: reply.slice(0, 20_000) || '（Copilot 没有返回内容）',
        turnId: turn.id,
      });
      this.chat.updateTurn(turn.id, { status: 'answered', endedAt: this.now() });
      this.emit();
      return this.currentTurn(turn.id);
    } catch (error) {
      if (error instanceof ChatCancelledError) {
        this.chat.appendMessage({
          role: 'assistant',
          content: '已停止思考。',
          turnId: turn.id,
        });
        this.chat.updateTurn(turn.id, { status: 'stopped', endedAt: this.now() });
        this.emit();
        return this.currentTurn(turn.id);
      }
      const textError = redactText(String(error));
      this.chat.appendMessage({
        role: 'assistant',
        content: `对话失败：${textError}`,
        turnId: turn.id,
      });
      this.chat.updateTurn(turn.id, { status: 'failed', endedAt: this.now() });
      this.emit();
      throw error;
    } finally {
      this.busy = false;
      this.emit();
    }
  }

  private runPrompt(turnId: string, prompt: string): Promise<string> {
    const runId = `chat-${turnId}-${this.now()}`;
    const transport = this.createTransport({
      workerPath: this.workerPath,
      serviceName: 'capture-chat',
      env: this.env,
    });

    return new Promise<string>((resolve, reject) => {
      let settled = false;
      let ready = false;
      const timer = setTimeout(() => {
        finish(new Error('chat-timeout'));
      }, this.timeoutMs);
      const removeMessage = transport.onMessage((message: PiWorkerToMain) => {
        if (message.runId !== runId) return;
        if (message.type === 'ready' && !ready) {
          ready = true;
          transport.send({ type: 'prompt', runId, text: prompt });
          return;
        }
        if (message.type === 'text-delta') {
          this.onDelta?.(message.delta);
          return;
        }
        if (message.type === 'thinking-delta') {
          this.onThinkingDelta?.(message.delta);
          return;
        }
        if (message.type === 'agent-end') {
          finish(null, message.text);
          return;
        }
        if (message.type === 'error') {
          finish(new Error(message.message));
        }
      });
      const removeExit = transport.onExit((code) => {
        finish(new Error(`chat-worker-exit-${code ?? 'unknown'}`));
      });

      const cancelCurrent = (): void => {
        finish(new ChatCancelledError());
      };

      const finish = (error: Error | null, text?: string): void => {
        if (settled) return;
        settled = true;
        if (this.activeCancel === cancelCurrent) this.activeCancel = null;
        clearTimeout(timer);
        removeMessage();
        removeExit();
        transport.kill();
        if (error) reject(error);
        else resolve(text ?? '');
      };

      this.activeCancel = cancelCurrent;
      transport.send({
        type: 'init',
        config: {
          runId,
          mode: 'start',
          goal: prompt,
          targetUrl: null,
          resumeSessionFile: null,
          agentDir: this.agentDir,
          systemPrompt: COPILOT_CHAT_SYSTEM_PROMPT,
          provider: this.provider,
          modelId: this.modelId,
          tools: [],
        },
      });
    });
  }

  private currentTurn(id: string): ChatTurn {
    return this.chat.listTurns(200).find((turn) => turn.id === id) as ChatTurn;
  }

  private emit(): void {
    try {
      this.onUpdate?.();
    } catch (error) {
      this.onError(error, 'broadcast');
    }
  }
}
