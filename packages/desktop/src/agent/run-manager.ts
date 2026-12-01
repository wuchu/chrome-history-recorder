import type { AgentProfile } from '../session/profiles';
import { redactEvent, redactText, redactUrl } from '../diagnostics/redact';
import {
  AgentRunLimitError,
  AgentRunNotFoundError,
  AgentRunTransitionError,
  type AgentRunStore,
} from './run-store';
import {
  agentRunElapsedMs,
  isTerminalRunStatus,
  type AgentRun,
  type AgentRunCounts,
  type AgentRunEventRecord,
  type AgentRunLimit,
  type AgentRunLimits,
  type AgentStep,
  type CreateAgentStepInput,
  type ListAgentRunsOptions,
  type UpdateAgentStepInput,
} from './types';

export type AgentRunDriverOperation = 'start' | 'pause' | 'resume' | 'stop' | 'takeover';

/**
 * The driver starts or observes the actual agent. `start` must return once the
 * agent is ready (not when the whole run completes).
 */
export interface AgentRunDriver {
  start(run: AgentRun): void | Promise<void>;
  pause(run: AgentRun): void | Promise<void>;
  resume(run: AgentRun): void | Promise<void>;
  stop(run: AgentRun): void | Promise<void>;
  takeover?(run: AgentRun): void | Promise<void>;
}

export interface AgentRunScheduler {
  setTimeout(callback: () => void | Promise<void>, delayMs: number): unknown;
  clearTimeout(handle: unknown): void;
}

export type AgentRunEvent =
  | { type: 'run-started'; run: AgentRun }
  | { type: 'run-paused'; run: AgentRun }
  | { type: 'run-resumed'; run: AgentRun }
  | { type: 'run-stopped'; run: AgentRun }
  | { type: 'run-completed'; run: AgentRun }
  | { type: 'run-failed'; run: AgentRun; error: string }
  | { type: 'run-limit'; run: AgentRun; limit: AgentRunLimit }
  | { type: 'run-updated'; run: AgentRun }
  | { type: 'takeover-requested'; run: AgentRun }
  | { type: 'step-recorded'; run: AgentRun; step: AgentStep }
  | { type: 'step-updated'; run: AgentRun; step: AgentStep };

export interface StartAgentRunInput {
  goal: string;
  targetUrl?: string | null;
  profile?: AgentProfile;
  limits?: Partial<AgentRunLimits>;
  metadata?: Record<string, unknown> | null;
}

export interface AgentRunManagerOptions {
  store: AgentRunStore;
  driver?: AgentRunDriver;
  onEvent?: (event: AgentRunEvent) => void;
  onError?: (error: unknown, context: string) => void;
  now?: () => number;
  scheduler?: AgentRunScheduler;
}

export class AgentRunConflictError extends Error {
  readonly activeRun: AgentRun;

  constructor(activeRun: AgentRun) {
    super(`Agent run ${activeRun.id} is still ${activeRun.status}`);
    this.name = 'AgentRunConflictError';
    this.activeRun = activeRun;
  }
}

export class AgentRunNoActiveError extends Error {
  constructor() {
    super('No active agent run');
    this.name = 'AgentRunNoActiveError';
  }
}

export class AgentRunDriverError extends Error {
  readonly operation: AgentRunDriverOperation;

  constructor(operation: AgentRunDriverOperation, cause: unknown) {
    super(`Agent run driver ${operation} failed`, { cause });
    this.name = 'AgentRunDriverError';
    this.operation = operation;
  }
}

const defaultScheduler: AgentRunScheduler = {
  setTimeout: (callback, delayMs) =>
    setTimeout(() => {
      void callback();
    }, delayMs),
  clearTimeout: (handle) => {
    if (handle !== null && handle !== undefined) {
      clearTimeout(handle as NodeJS.Timeout);
    }
  },
};

function driverErrorMessage(error: unknown): string {
  if (error instanceof AgentRunDriverError) {
    if (error.cause instanceof Error) return error.cause.message;
    if (typeof error.cause === 'string') return error.cause;
  }
  return error instanceof Error ? error.message : String(error);
}

/**
 * Owns the lifecycle of agent runs: one blocking run, explicit pause/resume, and
 * step/duration limits. The actual agent is provided through `AgentRunDriver`;
 * P6.3 will implement that driver with Pi.
 */
export class AgentRunManager {
  private readonly store: AgentRunStore;
  private driver?: AgentRunDriver;
  private readonly onEvent?: (event: AgentRunEvent) => void;
  private readonly onError: (error: unknown, context: string) => void;
  private readonly now: () => number;
  private readonly scheduler: AgentRunScheduler;
  private timer: unknown | null = null;

  constructor(options: AgentRunManagerOptions) {
    this.store = options.store;
    this.driver = options.driver;
    this.onEvent = options.onEvent;
    this.onError =
      options.onError ??
      ((error, context) => {
        console.error(`[agent] ${context}: ${redactText(String(error))}`);
      });
    this.now = options.now ?? Date.now;
    this.scheduler = options.scheduler ?? defaultScheduler;
  }

  async start(input: StartAgentRunInput): Promise<AgentRun> {
    const blocking = this.store.getBlockingRun();
    if (blocking) throw new AgentRunConflictError(blocking);

    const created = this.store.createRun({ ...input, status: 'queued' });
    let running: AgentRun;
    try {
      running = this.store.startRun(created.id);
    } catch (error) {
      this.store.deleteRun(created.id);
      throw error;
    }

    this.emit({ type: 'run-started', run: running });
    this.scheduleDurationLimit(running);

    try {
      await this.callDriver('start', running);
    } catch (error) {
      this.clearTimer();
      const current = this.store.getRun(created.id);
      if (current && !isTerminalRunStatus(current.status)) {
        this.fail(created.id, driverErrorMessage(error));
      }
      throw error;
    }

    return this.store.getRun(created.id) ?? running;
  }

  async pause(id?: string, reason = 'user-paused'): Promise<AgentRun> {
    const run = this.requireRun(id);
    if (run.status === 'paused') return run;

    this.clearTimer();
    const paused = this.store.pauseRun(run.id, reason);
    this.emit({ type: 'run-paused', run: paused });
    await this.callDriver('pause', paused);
    return paused;
  }

  async resume(id?: string): Promise<AgentRun> {
    const run = this.requireRun(id);
    if (run.status === 'running') return run;

    if (
      run.status !== 'paused' &&
      run.status !== 'waiting_for_user' &&
      run.status !== 'interrupted'
    ) {
      throw new AgentRunTransitionError(run.status, 'running');
    }

    const blocking = this.store.getBlockingRun();
    if (blocking && blocking.id !== run.id) {
      throw new AgentRunConflictError(blocking);
    }

    if (run.stepCount >= run.limits.maxSteps) {
      await this.stopForLimit(run, 'step');
      throw new AgentRunLimitError('step', run.id);
    }
    if (agentRunElapsedMs(run, this.now()) >= run.limits.maxDurationMs) {
      await this.stopForLimit(run, 'duration');
      throw new AgentRunLimitError('duration', run.id);
    }

    const resumed = this.store.resumeRun(run.id);
    this.scheduleDurationLimit(resumed);
    this.emit({ type: 'run-resumed', run: resumed });
    await this.callDriver('resume', resumed);
    return this.store.getRun(run.id) ?? resumed;
  }

  async stop(id?: string, reason = 'user-stopped'): Promise<AgentRun> {
    const run = this.requireRun(id);
    if (isTerminalRunStatus(run.status)) return run;

    this.clearTimer();
    const stopped = this.store.stopRun(run.id, reason);
    this.emit({ type: 'run-stopped', run: stopped });
    await this.callDriver('stop', stopped);
    return stopped;
  }

  async requestTakeover(id?: string, reason = 'user-takeover'): Promise<AgentRun> {
    const run = this.requireRun(id);
    if (run.status === 'waiting_for_user') return run;
    if (run.status !== 'running') {
      throw new AgentRunTransitionError(run.status, 'waiting_for_user');
    }

    this.clearTimer();
    const waiting = this.store.requestTakeover(run.id, reason);
    this.emit({ type: 'takeover-requested', run: waiting });

    if (this.driver?.takeover) {
      try {
        await this.driver.takeover(waiting);
      } catch (error) {
        throw new AgentRunDriverError('takeover', error);
      }
    } else {
      await this.callDriver('pause', waiting);
    }

    return waiting;
  }

  complete(id?: string, reason?: string): AgentRun {
    const run = this.requireRun(id);
    if (isTerminalRunStatus(run.status)) return run;

    this.clearTimer();
    const completed = this.store.completeRun(run.id, reason);
    this.emit({ type: 'run-completed', run: completed });
    return completed;
  }

  fail(id: string, error: string): AgentRun {
    const run = this.requireRun(id);
    if (isTerminalRunStatus(run.status)) return run;

    this.clearTimer();
    const message = redactText(error);
    if (run.status === 'running') {
      try {
        this.store.recordStep({
          runId: run.id,
          kind: 'system',
          title: 'Run failed',
          status: 'failed',
          reason: message,
          payload: { error: message },
        });
      } catch {
        // A step limit or validation can prevent the terminal step; the run
        // record still carries lastError/terminalReason.
      }
    }
    const failed = this.store.failRun(run.id, message);
    this.emit({ type: 'run-failed', run: failed, error: message });
    return failed;
  }

  async recordStep(input: CreateAgentStepInput): Promise<AgentStep> {
    const run = this.store.getRun(input.runId);
    if (!run) throw new AgentRunNotFoundError(input.runId);

    try {
      const step = this.store.recordStep({
        ...input,
        title: redactText(input.title),
        url: input.url === null || input.url === undefined ? input.url : redactUrl(input.url),
        reason:
          input.reason === null || input.reason === undefined
            ? input.reason
            : redactText(input.reason),
        payload: input.payload === undefined ? undefined : redactEvent(input.payload),
      });
      const updated = this.store.getRun(input.runId) ?? run;
      this.emit({ type: 'step-recorded', run: updated, step });
      return step;
    } catch (error) {
      if (error instanceof AgentRunLimitError) {
        const current = this.store.getRun(input.runId);
        if (current && current.status === 'running') {
          await this.stopForLimit(current, error.limit);
        }
      }
      throw error;
    }
  }

  updateStep(id: string, patch: UpdateAgentStepInput): AgentStep | null {
    const step = this.store.updateStep(id, {
      ...patch,
      ...(patch.title !== undefined ? { title: redactText(patch.title) } : {}),
      ...(patch.url !== undefined && patch.url !== null ? { url: redactUrl(patch.url) } : {}),
      ...(patch.reason !== undefined && patch.reason !== null
        ? { reason: redactText(patch.reason) }
        : {}),
      ...(patch.payload !== undefined ? { payload: redactEvent(patch.payload) } : {}),
    });
    if (step) {
      const run = this.store.getRun(step.runId);
      if (run) this.emit({ type: 'step-updated', run, step });
    }
    return step;
  }

  incrementCounts(id: string, counts: AgentRunCounts): AgentRun {
    const run = this.store.incrementRunCounts(id, counts);
    this.emit({ type: 'run-updated', run });
    return run;
  }

  setPiSessionFile(id: string, file: string | null): AgentRun {
    const run = this.store.setPiSessionFile(id, file);
    this.emit({ type: 'run-updated', run });
    return run;
  }

  /** Attach the agent implementation, for example the Pi utilityProcess host. */
  setDriver(driver: AgentRunDriver | undefined): void {
    this.driver = driver;
  }

  getRun(id: string): AgentRun | null {
    return this.store.getRun(id);
  }

  getActiveRun(): AgentRun | null {
    return this.store.getBlockingRun() ?? this.store.getActiveRun();
  }

  getBlockingRun(): AgentRun | null {
    return this.store.getBlockingRun();
  }

  listRuns(options: ListAgentRunsOptions = {}): AgentRun[] {
    return this.store.listRuns(options);
  }

  listSteps(runId: string, options: { limit?: number; offset?: number } = {}): AgentStep[] {
    return this.store.listSteps(runId, options);
  }

  listEvents(
    runId: string,
    options: { limit?: number; offset?: number } = {}
  ): AgentRunEventRecord[] {
    return this.store.listEvents(runId, options);
  }

  getLatestStep(runId: string): AgentStep | null {
    return this.store.getLatestStep(runId);
  }

  dispose(): void {
    this.clearTimer();
  }

  private requireRun(id?: string): AgentRun {
    if (id !== undefined) {
      const run = this.store.getRun(id);
      if (!run) throw new AgentRunNotFoundError(id);
      return run;
    }

    const blocking = this.store.getBlockingRun();
    if (blocking) return blocking;

    const active = this.store.getActiveRun();
    if (!active) throw new AgentRunNoActiveError();
    return active;
  }

  private scheduleDurationLimit(run: AgentRun): void {
    this.clearTimer();
    const elapsed = agentRunElapsedMs(run, this.now());
    const remaining = Math.max(0, run.limits.maxDurationMs - elapsed);
    this.timer = this.scheduler.setTimeout(() => this.handleDurationLimit(run.id), remaining);
  }

  private async handleDurationLimit(runId: string): Promise<void> {
    this.timer = null;
    const run = this.store.getRun(runId);
    if (!run || run.status !== 'running') return;

    if (agentRunElapsedMs(run, this.now()) < run.limits.maxDurationMs) {
      this.scheduleDurationLimit(run);
      return;
    }

    try {
      await this.stopForLimit(run, 'duration');
    } catch (error) {
      this.onError(error, 'duration limit');
    }
  }

  private async stopForLimit(run: AgentRun, limit: AgentRunLimit): Promise<AgentRun> {
    this.clearTimer();
    const current = this.store.getRun(run.id);
    if (!current || current.status !== 'running') return current ?? run;

    const reason = limit === 'step' ? 'step-limit' : 'duration-limit';
    const stopped = this.store.stopRun(current.id, reason);
    this.emit({ type: 'run-limit', run: stopped, limit });
    this.emit({ type: 'run-stopped', run: stopped });

    try {
      await this.callDriver('stop', stopped);
    } catch (error) {
      this.onError(error, `${limit} limit`);
    }

    return stopped;
  }

  private async callDriver(
    operation: 'start' | 'pause' | 'resume' | 'stop',
    run: AgentRun
  ): Promise<void> {
    const driver = this.driver;
    if (!driver) return;

    const method = driver[operation];
    try {
      await method.call(driver, run);
    } catch (error) {
      throw new AgentRunDriverError(operation, error);
    }
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      this.scheduler.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private emit(event: AgentRunEvent): void {
    try {
      this.persistEvent(event);
    } catch (error) {
      this.onError(error, 'persist agent event');
    }
    if (!this.onEvent) return;
    try {
      this.onEvent(event);
    } catch (error) {
      this.onError(error, 'event handler');
    }
  }

  private persistEvent(event: AgentRunEvent): void {
    const run = event.run;
    const step = 'step' in event ? event.step : null;
    const data = {
      status: run.status,
      statusReason: run.statusReason,
      terminalReason: run.terminalReason,
      stepCount: run.stepCount,
      savedCount: run.savedCount,
      skippedCount: run.skippedCount,
      failedCount: run.failedCount,
      activeMs: run.activeMs,
      ...(step
        ? {
            step: {
              id: step.id,
              seq: step.seq,
              kind: step.kind,
              status: step.status,
              title: step.title,
              url: step.url,
              candidateId: step.candidateId,
              decision: step.decision,
              reason: step.reason,
              confidence: step.confidence,
            },
          }
        : {}),
      ...(event.type === 'run-limit' ? { limit: event.limit } : {}),
      ...(event.type === 'run-failed' ? { error: event.error } : {}),
    };
    const message =
      event.type === 'run-failed'
        ? event.error
        : (step?.title ?? run.statusReason ?? run.terminalReason);

    this.store.appendEvent({
      runId: run.id,
      type: event.type,
      stepId: step?.id ?? null,
      message: message ? redactText(message) : null,
      data: redactEvent(data),
    });
  }
}
