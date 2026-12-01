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
 */
export class ChatStore {
  private readonly store: AgentRunStore;
  readonly threadId: string;

  constructor(store: AgentRunStore, threadId = 'main') {
    this.store = store;
    this.threadId = threadId;
  }

  ensureThread(): ChatThread {
    return this.store.ensureChatThread(this.threadId);
  }

  appendMessage(input: AppendChatMessageInput): ChatMessage {
    return this.store.appendChatMessage({ ...input, threadId: this.threadId });
  }

  listMessages(limit = 100, before?: number | null): ChatMessage[] {
    return this.store.listChatMessages(this.threadId, { limit, before });
  }

  createTurn(input: CreateChatTurnInput): ChatTurn {
    return this.store.createChatTurn({ ...input, threadId: this.threadId });
  }

  updateTurn(id: string, patch: UpdateChatTurnInput): ChatTurn {
    return this.store.updateChatTurn(id, patch);
  }

  listTurns(limit = 50): ChatTurn[] {
    return this.store.listChatTurns(this.threadId, limit);
  }

  turnForRun(runId: string): ChatTurn | null {
    return this.store.getChatTurnByRunId(runId);
  }

  snapshot(messageLimit = 100, turnLimit = 50): ChatSnapshot {
    return this.store.getChatSnapshot({ messageLimit, turnLimit });
  }
}
