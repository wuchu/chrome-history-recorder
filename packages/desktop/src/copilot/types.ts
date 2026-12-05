export type ChatMessageRole = 'user' | 'assistant' | 'system';

export type ChatTurnStatus =
  | 'queued'
  | 'running'
  | 'paused'
  | 'waiting_for_user'
  | 'completed'
  | 'failed'
  | 'stopped'
  | 'interrupted'
  | 'answered';

export interface ChatThread {
  id: string;
  title: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  threadId: string;
  role: ChatMessageRole;
  content: string;
  turnId: string | null;
  createdAt: number;
}

export interface ChatTurn {
  id: string;
  threadId: string;
  userMessageId: string;
  runId: string | null;
  status: ChatTurnStatus;
  createdAt: number;
  endedAt: number | null;
}

export interface ChatToolCard {
  id: string;
  stepId: string | null;
  kind: string;
  title: string;
  status: string;
  decision: string | null;
  reason: string | null;
  confidence: number | null;
  url: string | null;
  message: string | null;
  createdAt: number;
  data: unknown;
}

export interface ChatTurnView extends ChatTurn {
  run: import('../agent/types').AgentRun | null;
  tools: ChatToolCard[];
}

export interface ChatSnapshot {
  thread: ChatThread;
  threads: ChatThread[];
  messages: ChatMessage[];
  turns: ChatTurnView[];
  activeTurnId: string | null;
}

export interface AppendChatMessageInput {
  threadId?: string;
  role: ChatMessageRole;
  content: string;
  turnId?: string | null;
}

export interface CreateChatTurnInput {
  threadId?: string;
  userMessageId: string;
  runId?: string | null;
  status?: ChatTurnStatus;
}

export interface UpdateChatTurnInput {
  runId?: string | null;
  status?: ChatTurnStatus;
  endedAt?: number | null;
}
