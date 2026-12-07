import type { AgentProfile } from '../session/profiles';
import type { AgentRunEvent, AgentRunManager } from '../agent/run-manager';
import { isTerminalRunStatus, type AgentRun } from '../agent/types';
import type { ChatMessage, ChatSnapshot, ChatTurn } from './types';
import type { ChatStore } from './chat-store';
import { nt } from '../native-i18n';

interface CopilotPrepareRun {
  targetUrl: string | null;
  profile: AgentProfile;
}

interface CopilotManagerOptions {
  chat: ChatStore;
  manager: AgentRunManager;
  prepareRun: () => Promise<CopilotPrepareRun | { error: string }>;
  onUpdate?: () => void;
  onError?: (error: unknown, context: string) => void;
  now?: () => number;
}

interface QueuedMessage {
  message: ChatMessage;
  turn: ChatTurn;
  threadId: string;
}

const NEUTRAL_COMPLETION = (): string => nt('copilot.neutralCompletion');

/**
 * Chat-first orchestration above AgentRunManager. One global thread, one
 * blocking run; messages sent while a run is active are queued unless the
 * caller explicitly interrupts.
 */
export class CopilotManager {
  private readonly chat: ChatStore;
  private readonly manager: AgentRunManager;
  private readonly prepareRun: CopilotManagerOptions['prepareRun'];
  private readonly onUpdate?: () => void;
  private readonly onError: (error: unknown, context: string) => void;
  private readonly now: () => number;
  private readonly queue: QueuedMessage[] = [];
  private readonly assistantTexts = new Map<string, string>();
  private readonly finishedTurns = new Set<string>();
  private startingTurnId: string | null = null;

  constructor(options: CopilotManagerOptions) {
    this.chat = options.chat;
    this.manager = options.manager;
    this.prepareRun = options.prepareRun;
    this.onUpdate = options.onUpdate;
    this.onError =
      options.onError ??
      ((error, context) => {
        console.error(`[copilot] ${context}: ${String(error)}`);
      });
    this.now = options.now ?? Date.now;
    this.chat.ensureThread();
  }

  snapshot(): ChatSnapshot {
    return this.chat.snapshot();
  }

  queuedCount(): number {
    return this.queue.length;
  }

  async sendMessage(content: string, options: { interrupt?: boolean } = {}): Promise<ChatTurn> {
    const text = content.trim();
    if (!text) throw new Error('message is required');
    // Interrupted and paused runs stay resumable but do not occupy the agent.
    const blocking = this.manager.getBlockingRun();
    if (options.interrupt && blocking) {
      this.cancelQueued(nt('copilot.interruptedQueue'));
      await this.manager.stop(blocking.id, 'user-interrupt');
    }

    const threadId = this.chat.threadId;
    const message = this.chat.appendMessage({ role: 'user', content: text }, threadId);
    const turn = this.chat.createTurn({ userMessageId: message.id, status: 'queued' }, threadId);
    this.emit();

    if (this.manager.getBlockingRun()) {
      this.queue.push({ message, turn, threadId });
      return this.chat.listTurns(50, threadId).find((entry) => entry.id === turn.id) ?? turn;
    }

    return this.startTurn(message, turn, threadId);
  }

  /**
   * Starts a turn in a specific thread without switching the active thread and
   * without entering the interactive queue. Callers (automation) own deferral
   * when the agent is busy.
   */
  async sendMessageToThread(
    threadId: string,
    content: string,
    metadata: Record<string, unknown>
  ): Promise<ChatTurn> {
    const text = content.trim();
    if (!text) throw new Error('message is required');
    if (!this.chat.getThread(threadId)) throw new Error(`chat-thread-not-found:${threadId}`);
    if (this.manager.getBlockingRun()) throw new Error('agent-busy');

    const message = this.chat.appendMessage({ role: 'user', content: text }, threadId);
    const turn = this.chat.createTurn({ userMessageId: message.id, status: 'queued' }, threadId);
    this.emit();
    return this.startTurn(message, turn, threadId, metadata);
  }

  async pause(): Promise<void> {
    const active = this.manager.getActiveRun();
    if (active) await this.manager.pause(active.id);
  }

  async resume(): Promise<void> {
    const active = this.manager.getActiveRun();
    if (active) await this.manager.resume(active.id);
  }

  async stop(): Promise<void> {
    const active = this.manager.getActiveRun();
    if (active) await this.manager.stop(active.id);
  }

  async takeover(): Promise<void> {
    const active = this.manager.getActiveRun();
    if (active) await this.manager.requestTakeover(active.id);
  }

  handleAssistantText(runId: string, text: string): void {
    const value = text.trim();
    if (value) this.assistantTexts.set(runId, value);
  }

  handleRunEvent(event: AgentRunEvent): void {
    const run = event.run;
    const turn = this.turnForRun(run);
    if (turn && !isTerminalRunStatus(run.status)) {
      const status = run.status;
      if (
        (status === 'running' ||
          status === 'paused' ||
          status === 'waiting_for_user' ||
          status === 'interrupted') &&
        turn.status !== status
      ) {
        this.chat.updateTurn(turn.id, { runId: run.id, status });
      }
    }

    if (event.type === 'run-completed') {
      this.finishTurn(run, 'completed', this.assistantTexts.get(run.id) ?? NEUTRAL_COMPLETION());
    } else if (event.type === 'run-failed') {
      this.finishTurn(run, 'failed', nt('copilot.runFailed', { error: event.error }));
    } else if (event.type === 'run-stopped') {
      this.finishTurn(run, 'stopped', nt('copilot.runStopped'));
      this.cancelQueued(nt('copilot.queuedNotRun'));
    } else if (event.type === 'run-limit') {
      this.finishTurn(
        run,
        'completed',
        nt('copilot.runLimit', {
          limit: event.limit,
          saved: run.savedCount,
          skipped: run.skippedCount,
        })
      );
    }
    this.emit();
  }

  recoverInterrupted(): void {
    const blocking = this.manager.getBlockingRun();
    for (const thread of this.chat.listThreads()) {
      for (const turn of this.chat.listTurns(200, thread.id)) {
        if (turn.status === 'running' || turn.status === 'paused' || turn.status === 'queued') {
          if (blocking?.id === turn.runId) continue;
          this.chat.updateTurn(turn.id, { status: 'interrupted' });
        }
      }
    }
    this.queue.splice(0);
    this.emit();
  }

  private async startTurn(
    message: ChatMessage,
    turn: ChatTurn,
    threadId: string,
    metadata?: Record<string, unknown>
  ): Promise<ChatTurn> {
    this.startingTurnId = turn.id;
    try {
      const prepared = await this.prepareRun();
      if ('error' in prepared) {
        this.chat.updateTurn(turn.id, { status: 'failed' });
        this.chat.appendMessage(
          {
            role: 'assistant',
            content: nt('copilot.startFailed', { error: prepared.error }),
            turnId: turn.id,
          },
          threadId
        );
        this.emit();
        return this.currentTurn(turn.id, threadId);
      }
      const history = this.chat
        .listMessages(12, null, threadId)
        .filter((entry) => entry.id !== message.id)
        .slice(-8)
        .map((entry) => `${entry.role}: ${entry.content}`)
        .join('\n');
      const goal = history
        ? `Conversation so far:\n${history}\n\nCurrent request: ${message.content}`
        : message.content;
      const run = await this.manager.start({
        goal,
        targetUrl: prepared.targetUrl,
        profile: prepared.profile,
        metadata: {
          turnId: turn.id,
          chatThreadId: threadId,
          origin: 'copilot',
          ...metadata,
        },
      });
      if (!this.finishedTurns.has(turn.id)) {
        this.chat.updateTurn(turn.id, { runId: run.id, status: 'running' });
      }
      this.emit();
      return this.currentTurn(turn.id, threadId);
    } catch (error) {
      if (this.finishedTurns.has(turn.id)) {
        return this.currentTurn(turn.id, threadId);
      }
      const text = String(error);
      this.chat.updateTurn(turn.id, { status: 'failed' });
      this.chat.appendMessage(
        {
          role: 'assistant',
          content: nt('copilot.startFailed', { error: text }),
          turnId: turn.id,
        },
        threadId
      );
      this.emit();
      return this.currentTurn(turn.id, threadId);
    } finally {
      this.startingTurnId = null;
    }
  }

  private turnForRun(run: AgentRun): ChatTurn | null {
    const linked = this.chat.turnForRun(run.id);
    if (linked) return linked;
    if (this.startingTurnId) {
      return this.chat.turnById(this.startingTurnId);
    }
    const turnId = run.metadata?.turnId;
    if (typeof turnId === 'string') {
      return this.chat.turnById(turnId);
    }
    return null;
  }

  private finishTurn(run: AgentRun, status: ChatTurn['status'], assistantText: string): void {
    const turn = this.turnForRun(run);
    if (!turn || this.finishedTurns.has(turn.id)) return;
    this.finishedTurns.add(turn.id);
    this.chat.updateTurn(turn.id, { runId: run.id, status, endedAt: this.now() });
    this.chat.appendMessage(
      {
        role: 'assistant',
        content: assistantText.slice(0, 20_000),
        turnId: turn.id,
      },
      turn.threadId
    );
    this.assistantTexts.delete(run.id);
    this.emit();
    if (status === 'completed' || status === 'failed') {
      void this.startNextQueued();
    }
  }

  private cancelQueued(reason: string): void {
    for (const entry of this.queue.splice(0)) {
      this.chat.updateTurn(entry.turn.id, { status: 'stopped', endedAt: this.now() });
      this.chat.appendMessage(
        {
          role: 'assistant',
          content: reason,
          turnId: entry.turn.id,
        },
        entry.threadId
      );
    }
  }

  private async startNextQueued(): Promise<void> {
    if (this.manager.getBlockingRun()) return;
    const next = this.queue.shift();
    if (!next) return;
    await this.startTurn(next.message, next.turn, next.threadId);
  }

  private currentTurn(id: string, threadId: string): ChatTurn {
    return this.chat.listTurns(200, threadId).find((turn) => turn.id === id) as ChatTurn;
  }

  private emit(): void {
    try {
      this.onUpdate?.();
    } catch (error) {
      this.onError(error, 'broadcast');
    }
  }
}
