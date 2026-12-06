import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentRunStore } from '../src/agent/run-store';
import type { AgentProviderSettings } from '../src/agent/providers/config';
import { AutomationTaskStore } from '../src/automation/task-store';
import { AutomationScheduler } from '../src/automation/scheduler';
import type { AutomationService } from '../src/automation/service';
import type {
  AutomationRunOutcome,
  AutomationTask,
  AutomationTrigger,
  AutomationTriggerKind,
  CapturedTriggerContext,
} from '../src/automation/types';

class FakeService {
  busy = false;
  runs: Array<{
    taskId: string;
    trigger: AutomationTriggerKind;
    context?: CapturedTriggerContext | null;
  }> = [];
  skips: Array<{ taskId: string; reason: string }> = [];

  isAgentBusy(): boolean {
    return this.busy;
  }

  async run(
    taskId: string,
    trigger: AutomationTriggerKind,
    context?: CapturedTriggerContext | null
  ): Promise<AutomationRunOutcome> {
    if (this.busy) return { ok: false, reason: 'busy' };
    this.runs.push({ taskId, trigger, context });
    return { ok: true, reason: 'ok' };
  }

  recordSkip(task: AutomationTask, reason: string): void {
    this.skips.push({ taskId: task.id, reason });
  }
}

const stores: AgentRunStore[] = [];
const dirs: string[] = [];

function settings(): AgentProviderSettings {
  return {
    version: 2,
    providers: [
      {
        id: 'local',
        name: 'Local',
        preset: null,
        api: 'openai-completions',
        baseUrl: 'http://localhost:11434/v1',
        models: [{ id: 'model-a' }],
        consent: null,
      },
    ],
    activeProviderId: 'local',
    personality: { presetId: 'assistant', instructions: null },
    workingDir: null,
    extraInstructions: null,
  };
}

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'automation-scheduler-'));
  dirs.push(dir);
  const clock = { now: 1_700_000_000_000 };
  let nextId = 0;
  const store = new AgentRunStore({
    databasePath: path.join(dir, 'agent-runs.db'),
    Database,
    now: () => clock.now,
  });
  stores.push(store);
  const tasks = new AutomationTaskStore({
    store,
    getSettings: settings,
    now: () => clock.now,
    idFactory: () => `task-${++nextId}`,
  });
  const service = new FakeService();
  const scheduler = new AutomationScheduler({
    store: tasks,
    service: service as unknown as AutomationService,
    now: () => clock.now,
    setTimer: () => 1,
    clearTimer: () => undefined,
  });
  return { store, tasks, service, scheduler, clock };
}

const INTERVAL: AutomationTrigger[] = [{ kind: 'interval', minutes: 30 }];
const EVENT: AutomationTrigger[] = [{ kind: 'event', event: 'file:captured' }];

function createTask(tasks: AutomationTaskStore, triggers: AutomationTrigger[], name = '任务') {
  return tasks.create({
    name,
    prompt: '总结媒体',
    providerId: 'local',
    modelId: 'model-a',
    triggers,
  });
}

afterEach(() => {
  for (const store of stores.splice(0)) store.close();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('AutomationScheduler', () => {
  it('runs a due interval task once and advances its next run', async () => {
    const { tasks, service, scheduler, clock } = setup();
    const task = createTask(tasks, INTERVAL);

    clock.now = task.nextRunAt!;
    await scheduler.tick();

    expect(service.runs.map((run) => run.taskId)).toEqual([task.id]);
    expect(service.runs[0]?.trigger).toBe('schedule');
    expect(tasks.get(task.id)?.nextRunAt).toBe(clock.now + 30 * 60_000);

    await scheduler.tick();
    expect(service.runs).toHaveLength(1);
  });

  it('catches up an overdue task at most once after restart', async () => {
    const { store, tasks, service, scheduler, clock } = setup();
    const task = createTask(tasks, INTERVAL);
    // Emulate an app that was closed: next_run_at lies in the past.
    const past = clock.now - 5 * 60 * 60_000;
    store.withDatabase((db) => {
      db.prepare('UPDATE automation_tasks SET next_run_at = ? WHERE id = ?').run(past, task.id);
    });
    clock.now = past + 60_000;

    await scheduler.tick();
    await scheduler.tick();

    expect(service.runs.filter((run) => run.taskId === task.id)).toHaveLength(1);
  });

  it('coalesces captured files by hash into one trigger context', async () => {
    const { tasks, service, scheduler } = setup();
    createTask(tasks, EVENT);

    scheduler.handleBackendEvent({
      event: 'file:captured',
      data: {
        hash: 'a',
        mimeType: 'image/jpeg',
        size: 10,
        sourceUrl: 'https://example.com/secret',
        sourceDomain: 'example.com',
        capturedAt: '2026-01-01T00:00:00.000Z',
      },
    });
    scheduler.handleBackendEvent({
      event: 'file:captured',
      data: {
        hash: 'a',
        mimeType: 'image/jpeg',
        size: 10,
        sourceDomain: 'example.com',
        capturedAt: '2026-01-01T00:00:00.000Z',
      },
    });
    scheduler.handleBackendEvent({
      event: 'file:captured',
      data: { hash: 'b', mimeType: 'video/mp4', size: 20 },
    });

    await scheduler.flushEventBatches();

    expect(service.runs).toHaveLength(1);
    const context = service.runs[0]?.context;
    expect(service.runs[0]?.trigger).toBe('event');
    expect(context?.total).toBe(2);
    expect(context?.files.map((file) => file.hash)).toEqual(['a', 'b']);
    expect(JSON.stringify(context)).not.toContain('secret');
  });

  it('caps a batch at 50 files while reporting the full total', async () => {
    const { tasks, service, scheduler } = setup();
    createTask(tasks, EVENT);

    for (let index = 0; index < 55; index += 1) {
      scheduler.handleBackendEvent({ event: 'file:captured', data: { hash: `h${index}` } });
    }
    await scheduler.flushEventBatches();

    const context = service.runs[0]?.context;
    expect(context?.files).toHaveLength(50);
    expect(context?.total).toBe(55);
  });

  it('ignores captures for disabled tasks', async () => {
    const { tasks, service, scheduler } = setup();
    const task = createTask(tasks, EVENT);
    tasks.update(task.id, { enabled: false });

    scheduler.handleBackendEvent({ event: 'file:captured', data: { hash: 'a' } });
    await scheduler.flushEventBatches();

    expect(service.runs).toEqual([]);
    expect(scheduler.pendingFor(task.id)).toBeNull();
  });

  it('defers a trigger while the agent is busy and retries it later', async () => {
    const { tasks, service, scheduler, clock } = setup();
    const task = createTask(tasks, EVENT);
    service.busy = true;

    scheduler.handleBackendEvent({ event: 'file:captured', data: { hash: 'a' } });
    await scheduler.flushEventBatches();
    expect(scheduler.pendingFor(task.id)).not.toBeNull();
    expect(service.runs).toEqual([]);

    service.busy = false;
    clock.now += 1000;
    await scheduler.tick();

    expect(service.runs).toHaveLength(1);
    expect(scheduler.pendingFor(task.id)).toBeNull();
  });

  it('expires a pending trigger after the TTL and records a skip', async () => {
    const { tasks, service, scheduler, clock } = setup();
    const task = createTask(tasks, EVENT);
    service.busy = true;

    scheduler.handleBackendEvent({ event: 'file:captured', data: { hash: 'a' } });
    await scheduler.flushEventBatches();

    service.busy = false;
    clock.now += 31 * 60_000;
    await scheduler.tick();

    expect(service.runs).toEqual([]);
    expect(service.skips).toHaveLength(1);
    expect(service.skips[0]?.taskId).toBe(task.id);
    expect(scheduler.pendingFor(task.id)).toBeNull();
  });
});
