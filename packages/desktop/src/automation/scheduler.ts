import {
  AUTOMATION_EVENT_NAME,
  type CapturedFileTrigger,
  type CapturedTriggerContext,
} from './types';
import type { AutomationService } from './service';
import type { AutomationTaskStore } from './task-store';
import { nt } from '../native-i18n';

interface CapturedEventBatch {
  taskId: string;
  files: CapturedFileTrigger[];
  /** Every unique hash in the window, including files beyond the batch cap. */
  seen: Set<string>;
  createdAt: number;
  timer: unknown;
}

interface AutomationPendingBatch {
  taskId: string;
  trigger: 'schedule' | 'event';
  createdAt: number;
  context: CapturedTriggerContext | null;
}

interface AutomationSchedulerOptions {
  store: AutomationTaskStore;
  service: AutomationService;
  now?: () => number;
  tickMs?: number;
  debounceMs?: number;
  pendingTtlMs?: number;
  batchLimit?: number;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

function parseCapturedFile(data: unknown): CapturedFileTrigger | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const record = data as Record<string, unknown>;
  if (typeof record.hash !== 'string' || record.hash.length === 0) return null;
  const mimeType = typeof record.mimeType === 'string' ? record.mimeType : null;
  const size =
    typeof record.size === 'number' && Number.isFinite(record.size) && record.size >= 0
      ? record.size
      : null;
  const sourceDomain = typeof record.sourceDomain === 'string' ? record.sourceDomain : null;
  const capturedAt = typeof record.capturedAt === 'string' ? record.capturedAt : null;
  return { hash: record.hash, mimeType, size, sourceDomain, capturedAt };
}

function buildTriggerContext(batch: CapturedEventBatch): CapturedTriggerContext {
  return {
    event: AUTOMATION_EVENT_NAME,
    total: batch.seen.size,
    files: batch.files,
  };
}

export class AutomationScheduler {
  private readonly store: AutomationTaskStore;
  private readonly service: AutomationService;
  private readonly now: () => number;
  private readonly tickMs: number;
  private readonly debounceMs: number;
  private readonly pendingTtlMs: number;
  private readonly batchLimit: number;
  private readonly setTimer: (callback: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly batches = new Map<string, CapturedEventBatch>();
  private readonly pending = new Map<string, AutomationPendingBatch>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(options: AutomationSchedulerOptions) {
    this.store = options.store;
    this.service = options.service;
    this.now = options.now ?? Date.now;
    this.tickMs = options.tickMs ?? 30_000;
    this.debounceMs = options.debounceMs ?? 10_000;
    this.pendingTtlMs = options.pendingTtlMs ?? 30 * 60_000;
    this.batchLimit = options.batchLimit ?? 50;
    this.setTimer = options.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
    this.clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle as NodeJS.Timeout));
  }

  start(): void {
    if (this.timer) return;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), this.tickMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    for (const batch of this.batches.values()) {
      if (batch.timer !== null) this.clearTimer(batch.timer);
    }
    this.batches.clear();
    this.pending.clear();
  }

  pendingFor(taskId: string): AutomationPendingBatch | null {
    return this.pending.get(taskId) ?? null;
  }

  async tick(now = this.now()): Promise<void> {
    await this.expirePending(now);

    for (const task of this.store.listDue(now)) {
      if (this.pending.has(task.id)) continue;
      if (!task.enabled) continue;

      if (this.service.isAgentBusy()) {
        this.mergePending(task.id, {
          trigger: 'schedule',
          createdAt: now,
          context: null,
        });
        continue;
      }

      this.store.advanceNextRun(task.id, now);
      const outcome = await this.service.run(task.id, 'schedule');
      if (outcome.reason === 'busy' || outcome.reason === 'already-running') {
        this.mergePending(task.id, {
          trigger: 'schedule',
          createdAt: now,
          context: null,
        });
      } else if (outcome.reason === 'provider-unavailable') {
        this.service.recordSkip(
          task,
          nt('automation.providerUnavailable', { reason: outcome.error ?? 'unknown' })
        );
      } else if (outcome.reason === 'disabled' || outcome.reason === 'not-found') {
        this.pending.delete(task.id);
      }
    }
  }

  handleBackendEvent(event: { event: string; data: unknown }): void {
    if (event.event !== AUTOMATION_EVENT_NAME) return;
    const file = parseCapturedFile(event.data);
    if (!file) return;

    const now = this.now();
    for (const task of this.store.list()) {
      if (!task.enabled) continue;
      if (!this.store.hasEventTrigger(task)) continue;

      const batch = this.batches.get(task.id) ?? {
        taskId: task.id,
        files: [],
        seen: new Set<string>(),
        createdAt: now,
        timer: null,
      };
      batch.seen.add(file.hash);
      if (
        batch.files.length < this.batchLimit &&
        !batch.files.some((item) => item.hash === file.hash)
      ) {
        batch.files.push(file);
      }
      if (batch.timer !== null) this.clearTimer(batch.timer);
      batch.timer = this.setTimer(() => void this.flushBatch(task.id), this.debounceMs);
      this.batches.set(task.id, batch);
    }
  }

  /** Test hook: flush every debounce window immediately. */
  async flushEventBatches(): Promise<void> {
    for (const taskId of [...this.batches.keys()]) {
      await this.flushBatch(taskId);
    }
  }

  private async flushBatch(taskId: string): Promise<void> {
    const batch = this.batches.get(taskId);
    if (!batch) return;
    this.batches.delete(taskId);
    if (batch.timer !== null) this.clearTimer(batch.timer);

    const task = this.store.get(taskId);
    if (!task || !task.enabled) return;
    const context = buildTriggerContext(batch);

    if (this.service.isAgentBusy()) {
      this.mergePending(taskId, {
        trigger: 'event',
        createdAt: this.now(),
        context,
      });
      return;
    }

    const outcome = await this.service.run(taskId, 'event', context);
    if (outcome.reason === 'busy' || outcome.reason === 'already-running') {
      this.mergePending(taskId, {
        trigger: 'event',
        createdAt: this.now(),
        context,
      });
    }
  }

  private mergePending(taskId: string, next: Omit<AutomationPendingBatch, 'taskId'>): void {
    const existing = this.pending.get(taskId);
    if (!existing) {
      this.pending.set(taskId, { taskId, ...next });
      return;
    }
    if (!next.context) return;
    if (!existing.context) {
      existing.context = next.context;
      return;
    }
    const seen = new Set(existing.context.files.map((file) => file.hash));
    for (const file of next.context.files) {
      if (!seen.has(file.hash)) {
        seen.add(file.hash);
        if (existing.context.files.length < this.batchLimit) existing.context.files.push(file);
      }
    }
    existing.context.total = Math.max(existing.context.total, next.context.total, seen.size);
  }

  private async expirePending(now: number): Promise<void> {
    for (const [taskId, pending] of [...this.pending.entries()]) {
      const task = this.store.get(taskId);
      if (!task || !task.enabled) {
        this.pending.delete(taskId);
        continue;
      }
      if (now - pending.createdAt > this.pendingTtlMs) {
        this.pending.delete(taskId);
        if (pending.trigger === 'schedule') this.store.advanceNextRun(taskId, now);
        this.service.recordSkip(task, nt('automation.pendingExpired'));
        continue;
      }
      if (this.service.isAgentBusy()) continue;

      this.pending.delete(taskId);
      if (pending.trigger === 'schedule') this.store.advanceNextRun(taskId, now);
      const outcome = await this.service.run(taskId, pending.trigger, pending.context);
      if (outcome.reason === 'busy' || outcome.reason === 'already-running') {
        this.pending.set(taskId, pending);
      }
    }
  }
}
