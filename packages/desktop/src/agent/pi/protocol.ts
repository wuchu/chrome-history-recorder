import type { AgentStepKind } from '../types';

export type PiRunMode = 'start' | 'resume';

export interface PiProviderModel {
  id: string;
  name?: string;
  input?: Array<'text' | 'image'>;
  contextWindow?: number;
  maxTokens?: number;
}

export interface PiProviderConfig {
  id: string;
  name?: string;
  baseUrl: string;
  api: string;
  apiKeyEnv: string;
  models: PiProviderModel[];
  headers?: Record<string, string>;
  authHeader?: boolean;
  compat?: Record<string, unknown>;
}

export interface PiToolManifest {
  name: string;
  label: string;
  description: string;
  /** JSON Schema passed to Pi's TypeBox tool validator. */
  parameters: Record<string, unknown>;
  kind?: AgentStepKind;
  promptSnippet?: string;
  promptGuidelines?: string[];
}

export type PiToolContent =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string };

export interface PiToolResult {
  content: PiToolContent[];
  details?: unknown;
}

export interface PiToolContext {
  runId: string;
  toolCallId: string;
  signal: AbortSignal;
}

export type PiToolHandler = (
  args: unknown,
  context: PiToolContext
) => PiToolResult | Promise<PiToolResult>;

export interface PiAgentInitConfig {
  runId: string;
  mode: PiRunMode;
  goal: string;
  targetUrl: string | null;
  resumeSessionFile: string | null;
  agentDir: string;
  systemPrompt: string;
  provider: PiProviderConfig;
  modelId: string;
  tools: PiToolManifest[];
}

export type PiMainToWorker =
  | { type: 'init'; config: PiAgentInitConfig }
  | { type: 'prompt'; runId: string; text: string }
  | { type: 'pause'; runId: string }
  | { type: 'stop'; runId: string }
  | {
      type: 'tool-result';
      runId: string;
      callId: string;
      ok: boolean;
      result?: PiToolResult;
      error?: string;
    }
  | { type: 'shutdown' };

export type PiWorkerStatus = 'paused' | 'stopped' | 'resumed';

export type PiWorkerToMain =
  | {
      type: 'ready';
      runId: string;
      sessionFile: string | null;
      restored: boolean;
      systemPromptPreview: string;
    }
  | { type: 'text-delta'; runId: string; delta: string }
  | { type: 'thinking-delta'; runId: string; delta: string }
  | { type: 'tool-start'; runId: string; callId: string; toolName: string; args: unknown }
  | {
      type: 'tool-end';
      runId: string;
      callId: string;
      toolName: string;
      result: unknown;
      isError: boolean;
      durationMs?: number;
    }
  | { type: 'tool-invoke'; runId: string; callId: string; toolName: string; args: unknown }
  | { type: 'agent-end'; runId: string; text: string; sessionFile: string | null }
  | { type: 'status'; runId: string; status: PiWorkerStatus }
  | { type: 'error'; runId: string; message: string };

export interface PiWorkerTransportOptions {
  workerPath: string;
  serviceName: string;
  env?: Record<string, string>;
}

export interface PiWorkerTransport {
  send(message: PiMainToWorker): void;
  onMessage(listener: (message: PiWorkerToMain) => void): () => void;
  onExit(listener: (code: number | null) => void): () => void;
  kill(): void;
}
