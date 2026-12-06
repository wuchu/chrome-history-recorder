import type { AgentRunStore } from '../agent/run-store';
import type {
  AppendChatMessageInput,
  ChatMessage,
  ChatSnapshot,
  ChatThread,
  ChatTurn,
  CreateChatTurnInput,
  UpdateChatTurnInput,
} from './types';

/**
 * Domain facade over the chat tables owned by AgentRunStore. Keeping one
 * SQLite connection avoids two `user_version` writers on agent-runs.db.
 *
 * The active thread is mutable. Pass an explicit `threadId` for work that must
 * stay bound to the thread it started in (a running turn never follows a
 * switch).
 */
export class ChatStore {
  private readonly store: AgentRunStore;
  private activeThreadId: string;

  constructor(store: AgentRunStore, threadId = 'main') {
    this.store = store;
    this.activeThreadId = threadId;
  }

  get threadId(): string {
    return this.activeThreadId;
  }

  ensureThread(): ChatThread {
    return this.store.ensureChatThread(this.activeThreadId);
  }

  listThreads(): ChatThread[] {
    return this.store.listChatThreads();
  }

  getThread(threadId: string): ChatThread | null {
    return this.store.getChatThread(threadId);
  }

  switchThread(threadId: string): ChatThread {
    const thread = this.store.getChatThread(threadId);
    if (!thread) throw new Error(`chat-thread-not-found:${threadId}`);
    this.activeThreadId = thread.id;
    return thread;
  }

  /**
   * Create an empty thread and make it active. A previous thread with no
   * messages is abandoned so repeated "new conversation" clicks do not leave
   * empty entries in the history drawer.
   */
  createThread(title?: string): ChatThread {
    if (this.store.countChatMessages(this.activeThreadId) === 0) {
      this.store.deleteChatThread(this.activeThreadId);
    }
    const thread = this.store.createChatThread({ title });
    this.activeThreadId = thread.id;
    return thread;
  }

  renameThread(threadId: string, title: string): ChatThread {
    return this.store.renameChatThread(threadId, title);
  }

  pinThread(threadId: string, pinned: boolean): ChatThread {
    return this.store.pinChatThread(threadId, pinned);
  }

  appendMessage(input: AppendChatMessageInput, threadId = this.activeThreadId): ChatMessage {
    return this.store.appendChatMessage({ ...input, threadId });
  }

  listMessages(limit = 100, before?: number | null, threadId = this.activeThreadId): ChatMessage[] {
    return this.store.listChatMessages(threadId, { limit, before });
  }

  createTurn(input: CreateChatTurnInput, threadId = this.activeThreadId): ChatTurn {
    return this.store.createChatTurn({ ...input, threadId });
  }

  updateTurn(id: string, patch: UpdateChatTurnInput): ChatTurn {
    return this.store.updateChatTurn(id, patch);
  }

  listTurns(limit = 50, threadId = this.activeThreadId): ChatTurn[] {
    return this.store.listChatTurns(threadId, limit);
  }

  turnForRun(runId: string): ChatTurn | null {
    return this.store.getChatTurnByRunId(runId);
  }

  turnById(id: string): ChatTurn | null {
    return this.store.getChatTurn(id);
  }

  snapshot(messageLimit = 100, turnLimit = 50): ChatSnapshot {
    return this.store.getChatSnapshot({
      messageLimit,
      turnLimit,
      threadId: this.activeThreadId,
    });
  }
}
