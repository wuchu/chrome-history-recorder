import { randomUUID } from 'node:crypto';
import { READ_ONLY_AGENT_TOOL_NAMES } from '../agent/policy';
import type { PiToolApprovalDecision, PiToolApprovalRequest } from '../agent/pi/host';
import type { ChatApprovalState, ChatApprovalDecision, ChatPermissionMode } from '../ipc/contract';

/** Planning/progress tools never need approval; they do not act on the page. */
const ALWAYS_SILENT_AGENT_TOOL_NAMES = new Set(['report_step']);

const MAX_ARGUMENT_CHARS = 4000;

export type ParsedApprovalResolution =
  | { ok: true; id: string; decision: ChatApprovalDecision }
  | { ok: false; error: 'invalid-input' | 'invalid-id' | 'invalid-decision' };

export function parseApprovalResolution(raw: unknown): ParsedApprovalResolution {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'invalid-input' };
  }
  const record = raw as Record<string, unknown>;
  if (typeof record.id !== 'string' || !record.id) return { ok: false, error: 'invalid-id' };
  if (record.decision !== 'allow' && record.decision !== 'deny') {
    return { ok: false, error: 'invalid-decision' };
  }
  return { ok: true, id: record.id, decision: record.decision };
}

export interface CopilotApprovalBrokerOptions {
  getMode: () => ChatPermissionMode;
  resolveThreadForRun: (runId: string) => string | null;
  onChange?: () => void;
  onError?: (error: unknown, context: string) => void;
}

interface PendingApproval {
  state: ChatApprovalState;
  threadId: string;
  runId: string;
  settle: (decision: PiToolApprovalDecision) => void;
}

function formatArguments(args: unknown): string {
  let text: string;
  try {
    text = typeof args === 'string' ? args : JSON.stringify(args, null, 2);
  } catch {
    text = String(args);
  }
  return text.length > MAX_ARGUMENT_CHARS ? `${text.slice(0, MAX_ARGUMENT_CHARS)}…` : text;
}

/**
 * Gates copilot tool calls behind the chat permission mode and a single
 * in-memory approval request. Callers must only route copilot runs here.
 */
export class CopilotApprovalBroker {
  private readonly options: CopilotApprovalBrokerOptions;
  private pending: PendingApproval | null = null;

  constructor(options: CopilotApprovalBrokerOptions) {
    this.options = options;
  }

  async gate(request: PiToolApprovalRequest): Promise<PiToolApprovalDecision> {
    const mode = this.options.getMode();
    if (mode === 'full') return { allow: true };
    if (mode === 'auto') {
      return READ_ONLY_AGENT_TOOL_NAMES.has(request.toolName)
        ? { allow: true }
        : { allow: false, reason: `工具 ${request.toolName} 在当前权限模式下不可执行` };
    }
    if (ALWAYS_SILENT_AGENT_TOOL_NAMES.has(request.toolName)) return { allow: true };
    if (request.signal.aborted) return { allow: false, reason: '审批已取消' };
    return this.enqueue(request);
  }

  resolve(id: string, decision: ChatApprovalDecision): boolean {
    const pending = this.pending;
    if (!pending || pending.state.id !== id) return false;
    pending.settle(
      decision === 'allow' ? { allow: true } : { allow: false, reason: '用户拒绝执行该工具' }
    );
    return true;
  }

  pendingForThread(threadId: string | null): ChatApprovalState | null {
    if (!this.pending || !threadId) return null;
    return this.pending.threadId === threadId ? this.pending.state : null;
  }

  dropAll(reason: string): void {
    this.pending?.settle({ allow: false, reason });
  }

  private enqueue(request: PiToolApprovalRequest): Promise<PiToolApprovalDecision> {
    if (this.pending) {
      return Promise.resolve({ allow: false, reason: '另一个工具调用正在等待审批' });
    }
    const threadId = this.options.resolveThreadForRun(request.runId);
    if (!threadId) return Promise.resolve({ allow: true });

    const state: ChatApprovalState = {
      id: randomUUID(),
      title: '工具调用需要确认',
      source: 'Copilot',
      toolName: request.toolName,
      arguments: formatArguments(request.args),
    };

    return new Promise<PiToolApprovalDecision>((resolve) => {
      const onAbort = (): void => {
        settle({ allow: false, reason: '审批已取消（运行已停止或连接已关闭）' });
      };

      const settle = (decision: PiToolApprovalDecision): void => {
        if (this.pending?.state.id !== state.id) return;
        this.pending = null;
        request.signal.removeEventListener('abort', onAbort);
        resolve(decision);
        this.emit();
      };

      this.pending = { state, threadId, runId: request.runId, settle };
      request.signal.addEventListener('abort', onAbort, { once: true });
      this.emit();
    });
  }

  private emit(): void {
    try {
      this.options.onChange?.();
    } catch (error) {
      this.options.onError?.(error, 'approval broadcast');
    }
  }
}
