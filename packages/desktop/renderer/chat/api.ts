import type {
  AgentRun,
  AgentRunDetail,
  AgentRunDetailResult,
  ChatToolCard,
  CopilotAction,
  CopilotState,
} from '../../src/ipc/contract';

export interface CopilotDesktopApi {
  copilotGetState(): Promise<CopilotState>;
  copilotSend(
    content: string,
    interrupt?: boolean
  ): Promise<{ ok: boolean; state?: CopilotState; error?: string }>;
  copilotControl(
    action: CopilotAction
  ): Promise<{ ok: boolean; state?: CopilotState; error?: string }>;
  onCopilot(callback: (state: CopilotState) => void): () => void;
  onCopilotDelta(callback: (delta: string) => void): () => void;
  onCopilotThinkingDelta(callback: (delta: string) => void): () => void;
  agentListRuns(limit?: number): Promise<{
    ok: boolean;
    runs?: AgentRun[];
    activeRunId?: string | null;
    error?: string;
  }>;
  agentGetRunDetail(runId: string): Promise<AgentRunDetailResult>;
}

declare global {
  interface Window {
    desktop: CopilotDesktopApi;
  }
}

export const api = window.desktop;
export type { ChatToolCard };
