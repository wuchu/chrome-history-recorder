import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AgentRunNotFoundError,
  AgentRunStore,
  AgentRunTransitionError,
  AgentRunValidationError,
} from '../src/agent/run-store';

const stores: AgentRunStore[] = [];
const tempDirs: string[] = [];

function createStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-runs-'));
  tempDirs.push(dir);
  const dbPath = path.join(dir, 'agent-runs.db');
  let now = 1_700_000_000_000;
  let nextId = 0;

  const store = new AgentRunStore({
    databasePath: dbPath,
    Database,
    now: () => now,
    idFactory: () => `id-${++nextId}`,
  });
  stores.push(store);

  return {
    store,
    dbPath,
    now: () => now,
    advance: (ms = 1000) => {
      now += ms;
    },
  };
}

function reopenStore(dbPath: string, now: number) {
  let nextId = 0;
  const store = new AgentRunStore({
    databasePath: dbPath,
    Database,
    now: () => now,
    idFactory: () => `reopened-id-${++nextId}`,
  });
  stores.push(store);
  return store;
}

afterEach(() => {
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

describe('AgentRunStore', () => {
  it('creates a run and persists it across reopen', () => {
    const { store, dbPath, advance } = createStore();

    const run = store.createRun({
      goal: '  Save cat videos  ',
      targetUrl: 'https://example.com/cats',
      limits: { maxSteps: 5, maxDurationMs: 60_000 },
      metadata: { site: 'example' },
    });

    expect(run.id).toBe('id-1');
    expect(run.goal).toBe('Save cat videos');
    expect(run.status).toBe('queued');
    expect(run.startedAt).toBeNull();
    expect(run.endedAt).toBeNull();
    expect(run.activeMs).toBe(0);
    expect(run.activeSince).toBeNull();
    expect(run.limits).toEqual({ maxSteps: 5, maxDurationMs: 60_000 });
    expect(run.metadata).toEqual({ site: 'example' });
    expect(run.createdAt).toBe(1_700_000_000_000);
    expect(run.updatedAt).toBe(run.createdAt);

    advance();
    const started = store.startRun(run.id);
    expect(started.status).toBe('running');
    expect(started.startedAt).toBe(1_700_000_001_000);
    expect(started.activeSince).toBe(1_700_000_001_000);

    store.close();
    const reopened = reopenStore(dbPath, 1_700_000_002_000);
    const loaded = reopened.getRun(run.id);

    expect(loaded?.status).toBe('running');
    expect(loaded?.startedAt).toBe(1_700_000_001_000);
    expect(loaded?.activeSince).toBe(1_700_000_001_000);
    expect(loaded?.metadata).toEqual({ site: 'example' });

    const raw = new Database(dbPath, { readonly: true });
    expect(raw.pragma('user_version', { simple: true })).toBe(7);
    raw.close();
    expect(fs.statSync(dbPath).mode & 0o777).toBe(0o600);
  });

  it('enforces run transitions and terminal immutability', () => {
    const { store, advance } = createStore();
    const run = store.createRun({ goal: 'goal' });

    expect(() => store.completeRun(run.id)).toThrow(AgentRunTransitionError);

    expect(store.startRun(run.id).status).toBe('running');

    advance(500);
    const paused = store.pauseRun(run.id, 'user-paused');
    expect(paused.status).toBe('paused');
    expect(paused.statusReason).toBe('user-paused');
    expect(paused.activeMs).toBe(500);
    expect(paused.activeSince).toBeNull();

    advance(5000);
    const resumed = store.resumeRun(run.id);
    expect(resumed.status).toBe('running');
    expect(resumed.statusReason).toBeNull();
    expect(resumed.activeMs).toBe(500);
    expect(resumed.activeSince).toBe(1_700_000_005_500);

    advance(250);
    const waiting = store.requestTakeover(run.id, 'sign-in-required');
    expect(waiting.status).toBe('waiting_for_user');
    expect(waiting.statusReason).toBe('sign-in-required');
    expect(waiting.activeMs).toBe(750);
    expect(waiting.activeSince).toBeNull();

    advance(1000);
    store.resumeRun(run.id);
    advance(125);
    const completed = store.completeRun(run.id, 'goal-reached');
    expect(completed.status).toBe('completed');
    expect(completed.terminalReason).toBe('goal-reached');
    expect(completed.endedAt).not.toBeNull();
    expect(completed.lastError).toBeNull();
    expect(completed.activeMs).toBe(875);
    expect(completed.activeSince).toBeNull();

    expect(() => store.startRun(run.id)).toThrow(AgentRunTransitionError);
  });

  it('records failed and stopped runs with reasons', () => {
    const { store } = createStore();

    const failedRun = store.createRun({ goal: 'fail', status: 'running' });
    const failed = store.failRun(failedRun.id, 'navigation failed');
    expect(failed.status).toBe('failed');
    expect(failed.terminalReason).toBe('navigation failed');
    expect(failed.lastError).toBe('navigation failed');
    expect(failed.endedAt).not.toBeNull();

    const stoppedRun = store.createRun({ goal: 'stop', status: 'running' });
    const stopped = store.stopRun(stoppedRun.id, 'user-stopped');
    expect(stopped.status).toBe('stopped');
    expect(stopped.terminalReason).toBe('user-stopped');
    expect(stopped.lastError).toBeNull();
  });

  it('records steps with monotonic sequence and updates counters', () => {
    const { store, advance } = createStore();
    const run = store.createRun({ goal: 'goal' });
    store.startRun(run.id);

    advance();
    const plan = store.recordStep({
      runId: run.id,
      kind: 'plan',
      title: 'Plan the run',
      status: 'completed',
      reason: 'three pages',
    });

    advance();
    const observe = store.recordStep({
      runId: run.id,
      kind: 'observe',
      title: 'Observe the page',
      url: 'https://example.com/',
      payload: { images: 2 },
    });

    expect(plan.seq).toBe(1);
    expect(plan.endedAt).not.toBeNull();
    expect(observe.seq).toBe(2);
    expect(observe.status).toBe('started');
    expect(observe.endedAt).toBeNull();

    const afterSteps = store.getRun(run.id);
    expect(afterSteps?.stepCount).toBe(2);
    expect(afterSteps?.currentStepId).toBe(observe.id);

    advance();
    const updated = store.updateStep(observe.id, {
      status: 'completed',
      decision: 'save',
      reason: 'cat video',
      confidence: 0.9,
    });
    expect(updated?.endedAt).not.toBeNull();
    expect(updated?.decision).toBe('save');
    expect(updated?.reason).toBe('cat video');
    expect(updated?.confidence).toBe(0.9);

    const counted = store.incrementRunCounts(run.id, {
      savedCount: 1,
      skippedCount: 2,
      failedCount: 0,
    });
    expect(counted.savedCount).toBe(1);
    expect(counted.skippedCount).toBe(2);
    expect(counted.failedCount).toBe(0);

    expect(store.listSteps(run.id).map((step) => step.seq)).toEqual([1, 2]);
    expect(store.getLatestStep(run.id)?.id).toBe(observe.id);
  });

  it('cascades step deletion and reports missing runs', () => {
    const { store } = createStore();
    const run = store.createRun({ goal: 'goal' });
    store.startRun(run.id);
    const step = store.recordStep({ runId: run.id, kind: 'system', title: 'started' });

    expect(store.deleteRun(run.id)).toBe(true);
    expect(store.getRun(run.id)).toBeNull();
    expect(store.getStep(step.id)).toBeNull();
    expect(store.listSteps(run.id)).toEqual([]);

    expect(() => store.startRun('missing')).toThrow(AgentRunNotFoundError);
    expect(() => store.recordStep({ runId: 'missing', kind: 'system', title: 'step' })).toThrow(
      AgentRunNotFoundError
    );
    expect(store.updateStep('missing', { status: 'completed' })).toBeNull();
  });

  it('marks interrupted runs without auto-resuming them', () => {
    const { store, dbPath } = createStore();
    const run = store.createRun({ goal: 'goal' });
    store.startRun(run.id);
    const step = store.recordStep({ runId: run.id, kind: 'navigate', title: 'Open page' });
    expect(step.status).toBe('started');

    const pausedRun = store.createRun({ goal: 'paused goal' });
    store.startRun(pausedRun.id);
    store.pauseRun(pausedRun.id);

    store.close();
    const reopened = reopenStore(dbPath, 1_700_000_100_000);

    expect(reopened.recoverInterruptedRuns()).toBe(1);
    expect(reopened.recoverInterruptedRuns()).toBe(0);
    expect(reopened.getRun(pausedRun.id)?.status).toBe('paused');

    const recovered = reopened.getRun(run.id);
    expect(recovered?.status).toBe('interrupted');
    expect(recovered?.statusReason).toBe('app-restart');
    expect(recovered?.startedAt).toBe(1_700_000_000_000);
    expect(recovered?.activeMs).toBe(100_000);
    expect(recovered?.activeSince).toBeNull();

    const recoveredStep = reopened.getStep(step.id);
    expect(recoveredStep?.status).toBe('interrupted');
    expect(recoveredStep?.endedAt).toBe(1_700_000_100_000);
    const recoveredEvents = reopened.listEvents(run.id);
    expect(recoveredEvents.at(-1)?.type).toBe('run-interrupted');
    expect(recoveredEvents.at(-1)?.message).toContain('restarted');

    const resumed = reopened.resumeRun(run.id);
    expect(resumed.status).toBe('running');
    expect(resumed.statusReason).toBeNull();
    expect(resumed.lastError).toBeNull();
    expect(resumed.startedAt).toBe(1_700_000_000_000);
    expect(resumed.activeMs).toBe(100_000);
    expect(resumed.activeSince).toBe(1_700_000_100_000);
  });

  it('migrates a version 1 database and preserves running time', () => {
    const { store, dbPath } = createStore();
    store.close();

    const raw = new Database(dbPath);
    raw.exec('ALTER TABLE agent_runs DROP COLUMN active_ms');
    raw.exec('ALTER TABLE agent_runs DROP COLUMN active_since');
    raw.exec('ALTER TABLE chat_threads DROP COLUMN pinned');
    raw.exec('DROP INDEX IF EXISTS idx_automation_tasks_seed_key');
    raw.exec('ALTER TABLE automation_tasks DROP COLUMN seed_key');
    raw.pragma('user_version = 1');
    raw
      .prepare(
        `INSERT INTO agent_runs (
          id, goal, target_url, profile, status, status_reason,
          created_at, updated_at, started_at, ended_at, current_step_id,
          step_count, saved_count, skipped_count, failed_count,
          max_steps, max_duration_ms, terminal_reason, last_error,
          pi_session_file, metadata_json
        ) VALUES (?, ?, NULL, 'shared', 'running', NULL, ?, ?, ?, NULL, NULL,
                  0, 0, 0, 0, 10, 60000, NULL, NULL, NULL, NULL)`
      )
      .run('v1-run', 'goal', 1_700_000_000_000, 1_700_000_000_000, 1_700_000_000_000);
    raw.close();

    const reopened = reopenStore(dbPath, 1_700_000_001_000);
    const run = reopened.getRun('v1-run');
    expect(run?.activeMs).toBe(0);
    expect(run?.activeSince).toBe(1_700_000_000_000);

    expect(reopened.recoverInterruptedRuns()).toBe(1);
    const recovered = reopened.getRun('v1-run');
    expect(recovered?.activeMs).toBe(1000);
    expect(recovered?.activeSince).toBeNull();

    const check = new Database(dbPath, { readonly: true });
    expect(check.pragma('user_version', { simple: true })).toBe(7);
    check.close();
  });

  it('appends and lists run events with monotonic sequence', () => {
    const { store, advance } = createStore();
    const run = store.createRun({ goal: 'goal' });
    advance();

    const first = store.appendEvent({
      runId: run.id,
      type: 'run-started',
      message: 'Run started',
      data: { status: 'running' },
    });
    advance();
    const second = store.appendEvent({
      runId: run.id,
      type: 'step-recorded',
      stepId: 'step-1',
      message: 'Observe page',
      data: { title: 'Observe page', url: 'https://example.com/?token=secret' },
    });

    expect(first.seq).toBe(1);
    expect(second.seq).toBe(2);
    expect(first.runId).toBe(run.id);
    expect(store.listEvents(run.id).map((event) => event.type)).toEqual([
      'run-started',
      'step-recorded',
    ]);
    expect(store.listEvents(run.id, { limit: 1, offset: 1 })[0]?.id).toBe(second.id);
    expect(second.data).toEqual({
      title: 'Observe page',
      url: 'https://example.com/?token=secret',
    });

    expect(() => store.appendEvent({ runId: 'missing', type: 'run-started' })).toThrow(
      AgentRunNotFoundError
    );
    expect(() => store.appendEvent({ runId: run.id, type: '   ' })).toThrow(
      AgentRunValidationError
    );

    expect(store.deleteRun(run.id)).toBe(true);
    expect(store.listEvents(run.id)).toEqual([]);
  });

  it('finds the latest non-terminal run', () => {
    const { store } = createStore();
    const run = store.createRun({ goal: 'goal' });
    expect(store.getActiveRun()?.id).toBe(run.id);
    expect(store.getBlockingRun()?.id).toBe(run.id);

    store.stopRun(run.id);
    expect(store.getActiveRun()).toBeNull();
    expect(store.getBlockingRun()).toBeNull();

    const paused = store.createRun({ goal: 'paused' });
    store.startRun(paused.id);
    store.pauseRun(paused.id);
    expect(store.getBlockingRun()).toBeNull();
    expect(store.getActiveRun()?.id).toBe(paused.id);

    const next = store.createRun({ goal: 'next' });
    expect(store.getBlockingRun()?.id).toBe(next.id);
    expect(store.getActiveRun()?.id).toBe(next.id);
  });

  it('lists runs newest first and filters by status', () => {
    const { store, advance } = createStore();
    const first = store.createRun({ goal: 'first' });
    advance();
    const second = store.createRun({ goal: 'second' });
    store.startRun(first.id);

    expect(store.listRuns().map((run) => run.id)).toEqual([second.id, first.id]);
    expect(store.listRuns({ status: 'running' }).map((run) => run.id)).toEqual([first.id]);
    expect(store.listRuns({ status: ['queued', 'running'] }).map((run) => run.id)).toEqual([
      second.id,
      first.id,
    ]);
    expect(store.listRuns({ status: [] })).toEqual([]);
  });

  it('validates inputs', () => {
    const { store } = createStore();

    expect(() => store.createRun({ goal: '   ' })).toThrow(AgentRunValidationError);
    expect(() => store.createRun({ goal: 'goal', limits: { maxSteps: 0 } })).toThrow(
      AgentRunValidationError
    );
    expect(() => store.createRun({ goal: 'goal', limits: { maxDurationMs: 999 } })).toThrow(
      AgentRunValidationError
    );
    expect(() => store.createRun({ goal: 'goal', profile: 'nope' as never })).toThrow(
      AgentRunValidationError
    );

    const run = store.createRun({ goal: 'goal' });
    expect(() => store.recordStep({ runId: run.id, kind: 'plan', title: 'step' })).toThrow(
      AgentRunValidationError
    );

    store.startRun(run.id);
    expect(() =>
      store.recordStep({ runId: run.id, kind: 'bogus' as never, title: 'step' })
    ).toThrow(AgentRunValidationError);
    expect(() => store.recordStep({ runId: run.id, kind: 'plan', title: '   ' })).toThrow(
      AgentRunValidationError
    );
    expect(() =>
      store.recordStep({ runId: run.id, kind: 'plan', title: 'step', confidence: 2 })
    ).toThrow(AgentRunValidationError);
    expect(() => store.incrementRunCounts(run.id, { savedCount: -1 })).toThrow(
      AgentRunValidationError
    );
  });
});
