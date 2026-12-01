import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AgentRunConflictError,
  AgentRunDriverError,
  AgentRunManager,
  type AgentRunDriver,
  type AgentRunEvent,
  type AgentRunScheduler,
} from '../src/agent/run-manager';
import { AgentRunLimitError, AgentRunStore } from '../src/agent/run-store';
import type { AgentRun } from '../src/agent/types';

class ManualScheduler implements AgentRunScheduler {
  private nextId = 1;
  private readonly tasks = new Map<number, { at: number; callback: () => void | Promise<void> }>();

  constructor(readonly clock: { now: number }) {}

  setTimeout(callback: () => void | Promise<void>, delayMs: number): unknown {
    const id = this.nextId++;
    this.tasks.set(id, { at: this.clock.now + delayMs, callback });
    return id;
  }

  clearTimeout(handle: unknown): void {
    if (typeof handle === 'number') this.tasks.delete(handle);
  }

  async advance(ms: number): Promise<void> {
    this.clock.now += ms;
    while (true) {
      const due = [...this.tasks.entries()]
        .filter(([, task]) => task.at <= this.clock.now)
        .sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) return;
      this.tasks.delete(due[0]);
      await due[1].callback();
    }
  }
}

class FakeDriver implements AgentRunDriver {
  calls: string[] = [];
  failStart = false;

  async start(run: AgentRun): Promise<void> {
    this.calls.push(`start:${run.id}`);
    if (this.failStart) throw new Error('driver start failed');
  }

  async pause(run: AgentRun): Promise<void> {
    this.calls.push(`pause:${run.id}`);
  }

  async resume(run: AgentRun): Promise<void> {
    this.calls.push(`resume:${run.id}`);
  }

  async stop(run: AgentRun): Promise<void> {
    this.calls.push(`stop:${run.id}`);
  }

  async takeover(run: AgentRun): Promise<void> {
    this.calls.push(`takeover:${run.id}`);
  }
}

const noopScheduler: AgentRunScheduler = {
  setTimeout: () => null,
  clearTimeout: () => undefined,
};

const stores: AgentRunStore[] = [];
const managers: AgentRunManager[] = [];
const tempDirs: string[] = [];

function setup(options: { driver?: AgentRunDriver; withDriver?: boolean } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-manager-'));
  tempDirs.push(dir);
  const clock = { now: 1_700_000_000_000 };
  const scheduler = new ManualScheduler(clock);
  let nextId = 0;

  const store = new AgentRunStore({
    databasePath: path.join(dir, 'agent-runs.db'),
    Database,
    now: () => clock.now,
    idFactory: () => `run-${++nextId}`,
  });
  stores.push(store);

  const events: AgentRunEvent[] = [];
  const driver = options.driver ?? (options.withDriver === false ? undefined : new FakeDriver());
  const manager = new AgentRunManager({
    store,
    driver,
    now: () => clock.now,
    scheduler,
    onEvent: (event) => events.push(event),
  });
  managers.push(manager);

  return {
    dir,
    clock,
    scheduler,
    store,
    manager,
    events,
    driver: driver as FakeDriver | undefined,
  };
}

afterEach(() => {
  for (const manager of managers.splice(0)) {
    manager.dispose();
  }
  for (const store of stores.splice(0)) {
    try {
      store.close();
    } catch {
      // Ignore double-close.
    }
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('AgentRunManager', () => {
  it('starts, pauses, resumes, and stops a run', async () => {
    const { manager, driver, events } = setup();

    const run = await manager.start({
      goal: 'save cat videos',
      targetUrl: 'https://example.com/cats',
      limits: { maxSteps: 10, maxDurationMs: 60_000 },
    });

    expect(run.status).toBe('running');
    expect(manager.getActiveRun()?.id).toBe(run.id);
    expect(driver?.calls).toEqual([`start:${run.id}`]);
    expect(events.map((event) => event.type)).toEqual(['run-started']);

    const paused = await manager.pause();
    expect(paused.status).toBe('paused');
    expect(driver?.calls.at(-1)).toBe(`pause:${run.id}`);

    const resumed = await manager.resume();
    expect(resumed.status).toBe('running');
    expect(driver?.calls.at(-1)).toBe(`resume:${run.id}`);

    const stopped = await manager.stop();
    expect(stopped.status).toBe('stopped');
    expect(stopped.terminalReason).toBe('user-stopped');
    expect(driver?.calls.at(-1)).toBe(`stop:${run.id}`);
    expect(manager.getActiveRun()).toBeNull();
    expect(events.map((event) => event.type)).toEqual([
      'run-started',
      'run-paused',
      'run-resumed',
      'run-stopped',
    ]);
  });

  it('allows one running run while paused runs remain', async () => {
    const { manager, driver, store } = setup();
    const first = await manager.start({ goal: 'first' });

    await expect(manager.start({ goal: 'second' })).rejects.toBeInstanceOf(AgentRunConflictError);

    await manager.pause(first.id);
    const second = await manager.start({ goal: 'second' });
    expect(second.status).toBe('running');
    expect(manager.getBlockingRun()?.id).toBe(second.id);

    await expect(manager.resume(first.id)).rejects.toBeInstanceOf(AgentRunConflictError);
    await expect(manager.start({ goal: 'third' })).rejects.toBeInstanceOf(AgentRunConflictError);

    await manager.stop(second.id);
    const resumed = await manager.resume(first.id);
    expect(resumed.status).toBe('running');
    expect(driver?.calls).toEqual([
      `start:${first.id}`,
      `pause:${first.id}`,
      `start:${second.id}`,
      `stop:${second.id}`,
      `resume:${first.id}`,
    ]);
    expect(store.listRuns()).toHaveLength(2);
  });

  it('takes over and resumes without counting wait time', async () => {
    const { manager, driver, events, scheduler } = setup();
    const run = await manager.start({
      goal: 'goal',
      limits: { maxDurationMs: 1000 },
    });

    const waiting = await manager.requestTakeover(run.id, 'sign-in-required');
    expect(waiting.status).toBe('waiting_for_user');
    expect(waiting.statusReason).toBe('sign-in-required');
    expect(driver?.calls.at(-1)).toBe(`takeover:${run.id}`);
    expect(events.at(-1)?.type).toBe('takeover-requested');

    await scheduler.advance(5000);
    expect(manager.getRun(run.id)?.status).toBe('waiting_for_user');
    expect(manager.getRun(run.id)?.activeMs).toBe(0);

    const resumed = await manager.resume(run.id);
    expect(resumed.status).toBe('running');
    expect(driver?.calls.at(-1)).toBe(`resume:${run.id}`);
  });

  it('stops at the step limit', async () => {
    const { manager, driver, events } = setup();
    const run = await manager.start({
      goal: 'goal',
      limits: { maxSteps: 1, maxDurationMs: 60_000 },
    });

    const step = await manager.recordStep({
      runId: run.id,
      kind: 'observe',
      title: 'first step',
    });
    expect(step.seq).toBe(1);
    expect(events.some((event) => event.type === 'step-recorded')).toBe(true);

    await expect(
      manager.recordStep({ runId: run.id, kind: 'observe', title: 'second step' })
    ).rejects.toBeInstanceOf(AgentRunLimitError);

    const stopped = manager.getRun(run.id);
    expect(stopped?.status).toBe('stopped');
    expect(stopped?.terminalReason).toBe('step-limit');
    expect(manager.listSteps(run.id)[0]?.status).toBe('interrupted');
    expect(driver?.calls.at(-1)).toBe(`stop:${run.id}`);
    expect(events.some((event) => event.type === 'run-limit' && event.limit === 'step')).toBe(true);
    expect(manager.getActiveRun()).toBeNull();
  });

  it('stops at the duration limit and excludes paused time', async () => {
    const { manager, driver, scheduler } = setup();
    const run = await manager.start({
      goal: 'goal',
      limits: { maxDurationMs: 1000 },
    });

    await scheduler.advance(600);
    const paused = await manager.pause(run.id);
    expect(paused.activeMs).toBe(600);

    await scheduler.advance(5000);
    await manager.resume(run.id);

    await scheduler.advance(300);
    expect(manager.getRun(run.id)?.status).toBe('running');

    await scheduler.advance(100);
    const stopped = manager.getRun(run.id);
    expect(stopped?.status).toBe('stopped');
    expect(stopped?.terminalReason).toBe('duration-limit');
    expect(stopped?.activeMs).toBe(1000);
    expect(driver?.calls.at(-1)).toBe(`stop:${run.id}`);
  });

  it('fails the run when the driver cannot start', async () => {
    const { manager, driver, events } = setup();
    if (driver) driver.failStart = true;

    await expect(manager.start({ goal: 'goal' })).rejects.toBeInstanceOf(AgentRunDriverError);

    const run = manager.listRuns()[0];
    expect(run.status).toBe('failed');
    expect(run.lastError).toBe('driver start failed');
    expect(events.map((event) => event.type)).toEqual(['run-started', 'run-failed']);
    expect(manager.getActiveRun()).toBeNull();
  });

  it('completes and fails runs', async () => {
    const { manager, events } = setup();

    const run = await manager.start({ goal: 'goal' });
    const completed = manager.complete(run.id, 'goal-reached');
    expect(completed.status).toBe('completed');
    expect(completed.terminalReason).toBe('goal-reached');
    expect(events.at(-1)?.type).toBe('run-completed');

    const next = await manager.start({ goal: 'next' });
    const failed = manager.fail(next.id, 'navigation failed');
    expect(failed.status).toBe('failed');
    expect(failed.lastError).toBe('navigation failed');
    expect(events.at(-1)?.type).toBe('run-failed');
    expect(
      manager
        .listSteps(next.id)
        .some(
          (step) =>
            step.kind === 'system' &&
            step.status === 'failed' &&
            step.reason === 'navigation failed'
        )
    ).toBe(true);
  });

  it('persists run and step events with monotonic sequence', async () => {
    const { manager } = setup();
    const run = await manager.start({ goal: 'goal' });
    const step = await manager.recordStep({
      runId: run.id,
      kind: 'observe',
      title: 'Observe page',
    });
    await manager.pause(run.id);

    const events = manager.listEvents(run.id);
    expect(events.map((event) => event.type)).toEqual([
      'run-started',
      'step-recorded',
      'run-paused',
    ]);
    expect(events.map((event) => event.seq)).toEqual([1, 2, 3]);
    expect(events[1]?.stepId).toBe(step.id);
    expect((events[1]?.data as { step?: { title?: string } }).step?.title).toBe('Observe page');
  });

  it('works without a driver and resumes an interrupted run', async () => {
    const { manager, store, dir, clock } = setup({ withDriver: false });
    const run = await manager.start({ goal: 'goal', limits: { maxDurationMs: 300_000 } });
    expect(run.status).toBe('running');

    manager.dispose();
    store.close();

    const reopenedAt = clock.now + 100_000;
    let reopenedId = 0;
    const reopenedStore = new AgentRunStore({
      databasePath: path.join(dir, 'agent-runs.db'),
      Database,
      now: () => reopenedAt,
      idFactory: () => `reopened-${++reopenedId}`,
    });
    stores.push(reopenedStore);
    expect(reopenedStore.recoverInterruptedRuns()).toBe(1);

    const reopened = new AgentRunManager({
      store: reopenedStore,
      now: () => reopenedAt,
      scheduler: noopScheduler,
    });
    managers.push(reopened);

    const resumed = await reopened.resume(run.id);
    expect(resumed.status).toBe('running');
    expect(resumed.activeMs).toBe(100_000);
    expect(resumed.activeSince).toBe(reopenedAt);
  });
});
