import path from 'node:path';
import { redactText } from '../../diagnostics/redact';
import { AgentTerminalError } from '../errors';
import type { AgentRunManager } from '../run-manager';
import type { AgentRun, AgentStep, UpdateAgentStepInput } from '../types';
import { CAPTURE_AGENT_SYSTEM_PROMPT, startPrompt, resumePrompt } from './prompt';
import { nt } from '../../native-i18n';
import {
  createDefaultPiToolHandlers,
  DEFAULT_PI_TOOLS,
  normalizeToolResult,
  toolStepCandidateId,
  toolStepKind,
  toolStepPatch,
  toolStepTitle,
  toolStepUrl,
} from './tools';
import type {
  PiMainToWorker,
  PiProviderConfig,
  PiRunMode,
  PiToolHandler,
  PiToolManifest,
  PiToolResult,
  PiWorkerStatus,
  PiWorkerToMain,
  PiWorkerTransport,
  PiWorkerTransportOptions,
} from './protocol';

type ReadyMessage = Extract<PiWorkerToMain, { type: 'ready' }>;
type ToolStartMessage = Extract<PiWorkerToMain, { type: 'tool-start' }>;
type ToolEndMessage = Extract<PiWorkerToMain, { type: 'tool-end' }>;
type ToolInvokeMessage = Extract<PiWorkerToMain, { type: 'tool-invoke' }>;

interface PiRunConfigOverride {
  systemPrompt?: string;
  modelId?: string;
  agentDirSuffix?: string;
  provider?: PiProviderConfig;
  env?: Record<string, string>;
  tools?: PiToolManifest[];
}

export interface PiToolApprovalRequest {
  runId: string;
  toolCallId: string;
  toolName: string;
  args: unknown;
  signal: AbortSignal;
}

export type PiToolApprovalDecision = { allow: true } | { allow: false; reason: string };

export interface PiAgentHostOptions {
  manager: AgentRunManager;
  createTransport: (options: PiWorkerTransportOptions) => PiWorkerTransport;
  workerPath: string;
  agentDir: string;
  provider: PiProviderConfig;
  modelId: string;
  systemPrompt?: string;
  tools?: PiToolManifest[];
  toolHandlers?: Record<string, PiToolHandler>;
  toolGuard?: (toolName: string, args: unknown) => void;
  toolApproval?: (
    request: PiToolApprovalRequest
  ) => Promise<PiToolApprovalDecision> | PiToolApprovalDecision;
  resolveRunConfig?: (run: AgentRun) => PiRunConfigOverride | null | undefined;
  env?: Record<string, string>;
  onText?: (event: { runId: string; delta: string }) => void;
  onAgentEnd?: (event: { runId: string; text: string }) => void;
  onError?: (error: unknown, context: string) => void;
  readyTimeoutMs?: number;
  statusTimeoutMs?: number;
  toolTimeoutMs?: number;
}

interface PendingReady {
  resolve: (message: ReadyMessage) => void;
  reject: (error: unknown) => void;
  timer: NodeJS.Timeout;
}

interface PendingStatus {
  expected: PiWorkerStatus;
  resolve: () => void;
  reject: (error: unknown) => void;
  timer: NodeJS.Timeout;
}

interface PiConnection {
  runId: string;
  transport: PiWorkerTransport;
  steps: Map<string, Promise<AgentStep | null>>;
  toolErrors: Map<string, string>;
  tools: Map<string, PiToolManifest>;
  pendingToolCalls: Map<string, AbortController>;
  pendingReady: PendingReady | null;
  pendingStatus: PendingStatus | null;
  removeMessage: () => void;
  removeExit: () => void;
  closed: boolean;
}

const DEFAULT_READY_TIMEOUT_MS = 30_000;
const DEFAULT_STATUS_TIMEOUT_MS = 15_000;
const DEFAULT_TOOL_TIMEOUT_MS = 120_000;

/**
 * Runs Pi in an app-owned utilityProcess and exposes it as an AgentRunDriver.
 * The worker sends tool calls back here; browser/media/capture handlers stay in
 * the host process. A session is re-opened from its JSONL file after pause.
 */
export class PiAgentHost {
  private readonly manager: AgentRunManager;
  private readonly createTransport: (options: PiWorkerTransportOptions) => PiWorkerTransport;
  private readonly workerPath: string;
  private readonly agentDir: string;
  private readonly provider: PiProviderConfig;
  private readonly modelId: string;
  private readonly systemPrompt: string;
  private readonly tools: PiToolManifest[];
  private readonly toolHandlers: Record<string, PiToolHandler>;
  private readonly toolGuard?: (toolName: string, args: unknown) => void;
  private readonly toolApproval?: PiAgentHostOptions['toolApproval'];
  private readonly resolveRunConfig?: PiAgentHostOptions['resolveRunConfig'];
  private readonly env: Record<string, string>;
  private readonly onText?: (event: { runId: string; delta: string }) => void;
  private readonly onAgentEnd?: (event: { runId: string; text: string }) => void;
  private readonly onError: (error: unknown, context: string) => void;
  private readonly readyTimeoutMs: number;
  private readonly statusTimeoutMs: number;
  private readonly toolTimeoutMs: number;
  private readonly connections = new Map<string, PiConnection>();
  private readonly pausedRuns = new Set<string>();
  private readonly stoppedRuns = new Set<string>();
  private disposed = false;

  constructor(options: PiAgentHostOptions) {
    this.manager = options.manager;
    this.createTransport = options.createTransport;
    this.workerPath = options.workerPath;
    this.agentDir = options.agentDir;
    this.provider = options.provider;
    this.modelId = options.modelId;
    this.systemPrompt = options.systemPrompt ?? CAPTURE_AGENT_SYSTEM_PROMPT;
    this.tools = options.tools ?? DEFAULT_PI_TOOLS;
    this.toolHandlers = {
      ...createDefaultPiToolHandlers(),
      ...options.toolHandlers,
    };
    this.toolGuard = options.toolGuard;
    this.toolApproval = options.toolApproval;
    this.resolveRunConfig = options.resolveRunConfig;
    this.env = options.env ?? {};
    this.onText = options.onText;
    this.onAgentEnd = options.onAgentEnd;
    this.onError =
      options.onError ??
      ((error, context) => {
        console.error(`[agent] ${context}: ${redactText(String(error))}`);
      });
    this.readyTimeoutMs = options.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS;
    this.statusTimeoutMs = options.statusTimeoutMs ?? DEFAULT_STATUS_TIMEOUT_MS;
    this.toolTimeoutMs = options.toolTimeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS;
  }

  async start(run: AgentRun): Promise<void> {
    this.assertOpen();
    this.pausedRuns.delete(run.id);
    this.stoppedRuns.delete(run.id);

    const { conn } = await this.openConnection(run, 'start', null);
    try {
      this.sendPrompt(conn, startPrompt(run));
    } catch (error) {
      this.closeConnection(conn);
      throw error;
    }
  }

  async resume(run: AgentRun): Promise<void> {
    this.assertOpen();
    this.pausedRuns.delete(run.id);
    this.stoppedRuns.delete(run.id);

    const existing = this.connections.get(run.id);
    if (existing && !existing.closed) {
      try {
        this.sendPrompt(existing, resumePrompt(run));
      } catch (error) {
        this.closeConnection(existing);
        throw error;
      }
      return;
    }

    const sessionFile = run.piSessionFile;
    const { conn, restored } = await this.openConnection(
      run,
      sessionFile ? 'resume' : 'start',
      sessionFile
    );
    try {
      this.sendPrompt(conn, restored ? resumePrompt(run) : startPrompt(run));
    } catch (error) {
      this.closeConnection(conn);
      throw error;
    }
  }

  async pause(run: AgentRun): Promise<void> {
    this.pausedRuns.add(run.id);
    const conn = this.connections.get(run.id);
    if (!conn) return;

    try {
      await this.requestStatus(conn, 'pause', 'paused');
    } catch (error) {
      this.report(error, 'pause');
    } finally {
      this.closeConnection(conn);
    }
  }

  async takeover(run: AgentRun): Promise<void> {
    await this.pause(run);
  }

  async stop(run: AgentRun): Promise<void> {
    this.stoppedRuns.add(run.id);
    const conn = this.connections.get(run.id);
    if (!conn) return;

    try {
      await this.requestStatus(conn, 'stop', 'stopped');
    } catch (error) {
      this.report(error, 'stop');
    } finally {
      this.closeConnection(conn);
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const conn of [...this.connections.values()]) {
      this.closeConnection(conn);
    }
    this.pausedRuns.clear();
    this.stoppedRuns.clear();
  }

  getActiveRunId(): string | null {
    return [...this.connections.keys()][0] ?? null;
  }

  private assertOpen(): void {
    if (this.disposed) throw new Error('PiAgentHost is disposed');
  }

  private async openConnection(
    run: AgentRun,
    mode: PiRunMode,
    resumeSessionFile: string | null
  ): Promise<{ conn: PiConnection; restored: boolean }> {
    const previous = this.connections.get(run.id);
    if (previous) this.closeConnection(previous);

    const runtime = this.resolveRunConfig?.(run) ?? {};
    const agentDir = runtime.agentDirSuffix
      ? path.join(this.agentDir, runtime.agentDirSuffix)
      : this.agentDir;
    const tools = runtime.tools ?? this.tools;

    const transport = this.createTransport({
      workerPath: this.workerPath,
      serviceName: `pi-agent-${run.id}`,
      env: {
        ...this.env,
        ...(runtime.env ?? {}),
        PI_CODING_AGENT_DIR: agentDir,
      },
    });

    const conn: PiConnection = {
      runId: run.id,
      transport,
      steps: new Map(),
      toolErrors: new Map(),
      tools: new Map(tools.map((tool) => [tool.name, tool])),
      pendingToolCalls: new Map(),
      pendingReady: null,
      pendingStatus: null,
      removeMessage: () => undefined,
      removeExit: () => undefined,
      closed: false,
    };
    this.connections.set(run.id, conn);
    conn.removeMessage = transport.onMessage((message) => {
      void this.handleMessage(conn, message);
    });
    conn.removeExit = transport.onExit((code) => this.handleExit(conn, code));

    const ready = new Promise<ReadyMessage>((resolve, reject) => {
      const timer = setTimeout(() => {
        const pending = conn.pendingReady;
        if (!pending) return;
        conn.pendingReady = null;
        pending.reject(new Error('Pi worker did not become ready'));
      }, this.readyTimeoutMs);

      conn.pendingReady = { resolve, reject, timer };
    });

    const init: PiMainToWorker = {
      type: 'init',
      config: {
        runId: run.id,
        mode,
        goal: run.goal,
        targetUrl: run.targetUrl,
        resumeSessionFile,
        agentDir,
        systemPrompt: runtime.systemPrompt ?? this.systemPrompt,
        provider: runtime.provider ?? this.provider,
        modelId: runtime.modelId ?? this.modelId,
        tools,
      },
    };

    try {
      transport.send(init);
      const message = await ready;
      if (message.sessionFile) {
        try {
          this.manager.setPiSessionFile(run.id, message.sessionFile);
        } catch (error) {
          this.report(error, 'persist Pi session');
        }
      }
      return { conn, restored: message.restored };
    } catch (error) {
      this.closeConnection(conn);
      throw error;
    }
  }

  private sendPrompt(conn: PiConnection, text: string): void {
    if (conn.closed) throw new Error('Pi worker is not running');
    conn.transport.send({ type: 'prompt', runId: conn.runId, text });
  }

  private requestStatus(
    conn: PiConnection,
    action: 'pause' | 'stop',
    expected: PiWorkerStatus
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (conn.pendingStatus) {
        const previous = conn.pendingStatus;
        conn.pendingStatus = null;
        clearTimeout(previous.timer);
        previous.reject(new Error('Superseded by another status request'));
      }

      const timer = setTimeout(() => {
        if (!conn.pendingStatus) return;
        conn.pendingStatus = null;
        reject(new Error(`Pi worker did not acknowledge ${action}`));
      }, this.statusTimeoutMs);

      conn.pendingStatus = { expected, resolve, reject, timer };
      try {
        conn.transport.send({ type: action, runId: conn.runId });
      } catch (error) {
        clearTimeout(timer);
        conn.pendingStatus = null;
        reject(error);
      }
    });
  }

  private async handleMessage(conn: PiConnection, message: PiWorkerToMain): Promise<void> {
    if (conn.closed) return;

    try {
      await this.dispatchMessage(conn, message);
    } catch (error) {
      this.report(error, 'handle worker message');
    }
  }

  private async dispatchMessage(conn: PiConnection, message: PiWorkerToMain): Promise<void> {
    switch (message.type) {
      case 'ready': {
        const pending = conn.pendingReady;
        if (!pending) return;
        clearTimeout(pending.timer);
        conn.pendingReady = null;
        pending.resolve(message);
        return;
      }
      case 'text-delta':
        try {
          this.onText?.({ runId: message.runId, delta: message.delta });
        } catch (error) {
          this.report(error, 'text handler');
        }
        return;
      case 'tool-start':
        void this.ensureStep(conn, message);
        return;
      case 'tool-invoke':
        void this.handleToolInvoke(conn, message);
        return;
      case 'tool-end':
        await this.handleToolEnd(conn, message);
        return;
      case 'agent-end':
        this.handleAgentEnd(conn, message.runId, message.text);
        return;
      case 'status': {
        const pending = conn.pendingStatus;
        if (pending && pending.expected === message.status) {
          clearTimeout(pending.timer);
          conn.pendingStatus = null;
          pending.resolve();
        }
        return;
      }
      case 'error':
        this.handleWorkerError(conn, message.message);
        return;
      default:
        return;
    }
  }

  private ensureStep(
    conn: PiConnection,
    message: ToolStartMessage | ToolInvokeMessage
  ): Promise<AgentStep | null> {
    const existing = conn.steps.get(message.callId);
    if (existing) return existing;

    const manifest = conn.tools.get(message.toolName);
    const promise = (async () => {
      try {
        return await this.manager.recordStep({
          runId: conn.runId,
          kind: toolStepKind(message.toolName, manifest, message.args),
          title: toolStepTitle(message.toolName, manifest, message.args),
          url: toolStepUrl(message.args),
          candidateId: toolStepCandidateId(message.args),
          payload: { tool: message.toolName, args: message.args },
        });
      } catch (error) {
        this.report(error, 'record tool step');
        return null;
      }
    })();

    conn.steps.set(message.callId, promise);
    return promise;
  }

  private async handleToolInvoke(conn: PiConnection, message: ToolInvokeMessage): Promise<void> {
    await this.ensureStep(conn, message);
    if (!conn.tools.has(message.toolName)) {
      const error = `Tool ${message.toolName} is not available for this run`;
      conn.toolErrors.set(message.callId, error);
      this.sendToolResult(conn, message.callId, false, undefined, error);
      return;
    }
    const handler = this.toolHandlers[message.toolName];
    if (!handler) {
      const error = `No handler for tool ${message.toolName}`;
      conn.toolErrors.set(message.callId, error);
      this.sendToolResult(conn, message.callId, false, undefined, error);
      return;
    }

    try {
      this.toolGuard?.(message.toolName, message.args);
    } catch (error) {
      const text = redactText(error instanceof Error ? error.message : String(error));
      conn.toolErrors.set(message.callId, text);
      this.sendToolResult(conn, message.callId, false, undefined, text);
      return;
    }

    const controller = new AbortController();
    conn.pendingToolCalls.set(message.callId, controller);

    if (this.toolApproval) {
      let decision: PiToolApprovalDecision;
      try {
        decision = await this.toolApproval({
          runId: conn.runId,
          toolCallId: message.callId,
          toolName: message.toolName,
          args: message.args,
          signal: controller.signal,
        });
      } catch (error) {
        decision = {
          allow: false,
          reason: redactText(error instanceof Error ? error.message : String(error)),
        };
      }
      if (conn.closed || controller.signal.aborted || !decision.allow) {
        conn.pendingToolCalls.delete(message.callId);
        const reason = decision.allow ? nt('copilot.approvalAborted') : decision.reason;
        conn.toolErrors.set(message.callId, reason);
        this.sendToolResult(conn, message.callId, false, undefined, reason);
        return;
      }
    }

    try {
      let timer: NodeJS.Timeout | null = null;
      const result = await Promise.race([
        Promise.resolve(
          handler(message.args, {
            runId: conn.runId,
            toolCallId: message.callId,
            signal: controller.signal,
          })
        ),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            controller.abort(new Error('Tool timed out'));
            reject(new Error(`Tool ${message.toolName} timed out`));
          }, this.toolTimeoutMs);
        }),
      ]);
      if (timer) clearTimeout(timer);
      this.sendToolResult(conn, message.callId, true, normalizeToolResult(result));
    } catch (error) {
      const messageText = redactText(error instanceof Error ? error.message : String(error));
      conn.toolErrors.set(message.callId, messageText);
      this.sendToolResult(conn, message.callId, false, undefined, messageText);
      if (error instanceof AgentTerminalError) {
        try {
          this.manager.fail(conn.runId, messageText);
        } catch (failError) {
          // The run may already be terminal.
          console.warn('[agent:pi] fail transition ignored', failError);
        }
        this.closeConnection(conn);
      }
    } finally {
      conn.pendingToolCalls.delete(message.callId);
    }
  }

  private async handleToolEnd(conn: PiConnection, message: ToolEndMessage): Promise<void> {
    const stepPromise = conn.steps.get(message.callId);
    const error = conn.toolErrors.get(message.callId);
    conn.steps.delete(message.callId);
    conn.toolErrors.delete(message.callId);
    if (!stepPromise) return;

    const step = await stepPromise.catch(() => null);
    if (!step) return;

    const patch: UpdateAgentStepInput = toolStepPatch({
      toolName: message.toolName,
      result: message.result,
      isError: message.isError,
      errorMessage: error,
      durationMs: message.durationMs,
    });
    try {
      this.manager.updateStep(step.id, patch);
    } catch (updateError) {
      this.report(updateError, 'update tool step');
    }
  }

  private sendToolResult(
    conn: PiConnection,
    callId: string,
    ok: boolean,
    result?: PiToolResult,
    error?: string
  ): void {
    if (conn.closed) return;
    try {
      conn.transport.send({
        type: 'tool-result',
        runId: conn.runId,
        callId,
        ok,
        ...(result ? { result } : {}),
        ...(error ? { error } : {}),
      });
    } catch (sendError) {
      this.report(sendError, 'send tool result');
    }
  }

  private handleAgentEnd(conn: PiConnection, runId: string, text: string): void {
    if (this.pausedRuns.has(runId) || this.stoppedRuns.has(runId)) {
      return;
    }
    try {
      this.onAgentEnd?.({ runId, text });
    } catch (error) {
      this.report(error, 'assistant text');
    }

    const run = this.manager.getRun(runId);
    if (run && run.status === 'running') {
      try {
        this.manager.complete(runId, 'goal-reached');
      } catch (error) {
        this.report(error, 'complete run');
      }
    }
    this.closeConnection(conn);
  }

  private handleWorkerError(conn: PiConnection, rawMessage: string): void {
    const message = redactText(rawMessage);
    this.report(new Error(message), 'worker');
    const initializing = conn.pendingReady !== null;
    const run = this.manager.getRun(conn.runId);
    if (
      !initializing &&
      run &&
      run.status === 'running' &&
      !this.pausedRuns.has(run.id) &&
      !this.stoppedRuns.has(run.id)
    ) {
      this.manager.fail(run.id, message);
    }
    this.closeConnection(conn);
  }

  private handleExit(conn: PiConnection, code: number | null): void {
    if (conn.closed) return;
    const initializing = conn.pendingReady !== null;
    const run = this.manager.getRun(conn.runId);
    if (
      !initializing &&
      run &&
      run.status === 'running' &&
      !this.pausedRuns.has(run.id) &&
      !this.stoppedRuns.has(run.id)
    ) {
      this.manager.fail(run.id, `Pi worker exited (${code ?? 'unknown'})`);
    }
    this.closeConnection(conn);
  }

  private closeConnection(conn: PiConnection): void {
    if (conn.closed) return;
    conn.closed = true;
    if (this.connections.get(conn.runId) === conn) {
      this.connections.delete(conn.runId);
    }

    conn.removeMessage();
    conn.removeExit();

    if (conn.pendingReady) {
      clearTimeout(conn.pendingReady.timer);
      conn.pendingReady.reject(new Error('Pi worker closed'));
      conn.pendingReady = null;
    }
    if (conn.pendingStatus) {
      clearTimeout(conn.pendingStatus.timer);
      conn.pendingStatus.reject(new Error('Pi worker closed'));
      conn.pendingStatus = null;
    }

    for (const controller of conn.pendingToolCalls.values()) {
      controller.abort(new Error('Pi worker closed'));
    }
    conn.pendingToolCalls.clear();
    conn.steps.clear();
    conn.toolErrors.clear();

    try {
      conn.transport.kill();
    } catch (killError) {
      // The process may already be gone.
      console.warn('[agent:pi] transport kill failed', killError);
    }
  }

  private report(error: unknown, context: string): void {
    try {
      this.onError(error, context);
    } catch (reportError) {
      // An error reporter must not take down the host.
      console.warn('[agent:pi] error reporter threw', reportError);
    }
  }
}
