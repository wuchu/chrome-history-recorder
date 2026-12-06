import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentRunStore } from '../src/agent/run-store';
import { ChatStore } from '../src/copilot/chat-store';
import type { AgentProviderSettings } from '../src/agent/providers/config';
import {
  AutomationTaskProtectedError,
  AutomationTaskStore,
  AutomationTaskValidationError,
  nextScheduleTime,
} from '../src/automation/task-store';
import type { AutomationTrigger } from '../src/automation/types';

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
        models: [{ id: 'model-a', name: 'Model A' }],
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'automation-store-'));
  dirs.push(dir);
  let now = 1_700_000_000_000;
  let nextId = 0;
  const store = new AgentRunStore({
    databasePath: path.join(dir, 'agent-runs.db'),
    Database,
    now: () => now,
  });
  stores.push(store);
  const chat = new ChatStore(store);
  const tasks = new AutomationTaskStore({
    store,
    getSettings: settings,
    now: () => now,
    idFactory: () => `task-${++nextId}`,
  });
  return {
    store,
    chat,
    tasks,
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
  };
}

const INTERVAL: AutomationTrigger[] = [{ kind: 'interval', minutes: 30 }];

afterEach(() => {
  for (const store of stores.splice(0)) store.close();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('AutomationTaskStore', () => {
  it('creates a task with a bound thread and a scheduled next run', () => {
    const { chat, tasks, now } = setup();
    const task = tasks.create({
      name: '每日摘要',
      prompt: '总结最近的媒体',
      providerId: 'local',
      modelId: 'model-a',
      triggers: INTERVAL,
    });

    expect(task.enabled).toBe(true);
    expect(task.threadId).toBeTruthy();
    expect(tasks.getByThread(task.threadId)?.id).toBe(task.id);
    const thread = chat.getThread(task.threadId);
    expect(thread?.title).toBe('每日摘要');
    expect(task.nextRunAt).toBe(now() + 30 * 60_000);
  });

  it('rejects a model that is not configured for the provider', () => {
    const { chat, tasks } = setup();
    expect(() =>
      tasks.create({
        name: 'bad',
        prompt: 'p',
        providerId: 'local',
        modelId: 'unknown',
        triggers: INTERVAL,
      })
    ).toThrow(AutomationTaskValidationError);
    expect(tasks.list()).toEqual([]);
    expect(chat.listThreads().some((thread) => thread.title === 'bad')).toBe(false);
  });

  it('renames the bound thread and preserves its history', () => {
    const { chat, tasks } = setup();
    const task = tasks.create({
      name: '旧名称',
      prompt: 'p',
      providerId: 'local',
      modelId: 'model-a',
      triggers: INTERVAL,
    });
    chat.appendMessage({ role: 'user', content: '历史消息' }, task.threadId);

    tasks.update(task.id, { name: '新名称' });

    expect(chat.getThread(task.threadId)?.title).toBe('新名称');
    expect(chat.listMessages(10, null, task.threadId).map((message) => message.content)).toEqual([
      '历史消息',
    ]);
  });

  it('keeps the thread and history when a task is deleted', () => {
    const { chat, tasks } = setup();
    const task = tasks.create({
      name: '待删除',
      prompt: 'p',
      providerId: 'local',
      modelId: 'model-a',
      triggers: INTERVAL,
    });
    chat.appendMessage({ role: 'user', content: '保留历史' }, task.threadId);

    expect(tasks.delete(task.id)).toBe(true);

    expect(tasks.get(task.id)).toBeNull();
    expect(chat.getThread(task.threadId)?.title).toBe('待删除');
    expect(chat.listMessages(10, null, task.threadId).map((message) => message.content)).toEqual([
      '保留历史',
    ]);
  });

  it('clears the schedule when disabled and recomputes it when re-enabled', () => {
    const { tasks, now } = setup();
    const task = tasks.create({
      name: '可停用',
      prompt: 'p',
      providerId: 'local',
      modelId: 'model-a',
      triggers: INTERVAL,
    });

    const disabled = tasks.update(task.id, { enabled: false });
    expect(disabled.enabled).toBe(false);
    expect(disabled.nextRunAt).toBeNull();

    const enabled = tasks.update(task.id, { enabled: true });
    expect(enabled.nextRunAt).toBe(now() + 30 * 60_000);
  });

  it('persists the seed key and refuses to delete seeded tasks', () => {
    const { chat, tasks } = setup();
    const task = tasks.create({
      name: '自动打标签',
      prompt: 'p',
      providerId: 'local',
      modelId: 'model-a',
      triggers: INTERVAL,
      seedKey: 'classify',
    });

    expect(task.seedKey).toBe('classify');
    expect(tasks.getBySeedKey('classify')?.id).toBe(task.id);
    expect(tasks.getBySeedKey('rename')).toBeNull();
    expect(() => tasks.delete(task.id)).toThrow(AutomationTaskProtectedError);
    expect(tasks.get(task.id)?.id).toBe(task.id);
    expect(chat.getThread(task.threadId)?.id).toBe(task.threadId);
  });

  it('does not abandon an empty thread bound to a seeded task', () => {
    const { chat, tasks } = setup();
    const task = tasks.create({
      name: '自动重命名',
      prompt: 'p',
      providerId: 'local',
      modelId: 'model-a',
      triggers: INTERVAL,
      seedKey: 'rename',
    });

    chat.switchThread(task.threadId);
    const next = chat.createThread();

    expect(chat.getThread(task.threadId)).not.toBeNull();
    expect(tasks.get(task.id)).not.toBeNull();
    expect(chat.threadId).toBe(next.id);
  });

  it('computes the earliest schedule across triggers', () => {
    const after = new Date(2026, 0, 1, 8, 0, 0, 0).getTime();
    const triggers: AutomationTrigger[] = [
      { kind: 'daily', time: '09:30' },
      { kind: 'interval', minutes: 60 },
    ];
    expect(nextScheduleTime(triggers, after)).toBe(after + 60 * 60_000);

    const late = new Date(2026, 0, 1, 10, 0, 0, 0).getTime();
    expect(nextScheduleTime([{ kind: 'daily', time: '09:30' }], late)).toBe(
      new Date(2026, 0, 2, 9, 30, 0, 0).getTime()
    );
  });
});

describe('agent-runs schema v7', () => {
  it('adds seed_key and backfills existing default task names', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-runs-v7-'));
    dirs.push(dir);
    const dbPath = path.join(dir, 'agent-runs.db');

    const raw = new Database(dbPath);
    raw.exec(`
      CREATE TABLE automation_tasks (
        id            TEXT PRIMARY KEY,
        thread_id     TEXT NOT NULL,
        name          TEXT NOT NULL,
        prompt        TEXT NOT NULL,
        provider_id   TEXT NOT NULL,
        model_id      TEXT NOT NULL,
        triggers_json TEXT NOT NULL,
        enabled       INTEGER NOT NULL DEFAULT 1,
        tool_policy   TEXT NOT NULL DEFAULT 'workspace-readonly',
        created_at    INTEGER NOT NULL,
        updated_at    INTEGER NOT NULL,
        next_run_at   INTEGER
      );
    `);
    const insert = raw.prepare(
      `INSERT INTO automation_tasks (
        id, thread_id, name, prompt, provider_id, model_id, triggers_json,
        enabled, tool_policy, created_at, updated_at, next_run_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insert.run(
      'a',
      'ta',
      '自动打标签',
      'p',
      'local',
      'model-a',
      '[]',
      1,
      'workspace-readonly',
      1,
      1,
      null
    );
    insert.run(
      'b',
      'tb',
      '自动重命名',
      'p',
      'local',
      'model-a',
      '[]',
      1,
      'workspace-readonly',
      1,
      1,
      null
    );
    insert.run(
      'c',
      'tc',
      '用户任务',
      'p',
      'local',
      'model-a',
      '[]',
      1,
      'workspace-readonly',
      1,
      1,
      null
    );
    raw.pragma('user_version = 6');
    raw.close();

    const store = new AgentRunStore({ databasePath: dbPath, Database });
    stores.push(store);
    const rows = store.withDatabase(
      (db) =>
        db.prepare('SELECT name, seed_key FROM automation_tasks').all() as Array<{
          name: string;
          seed_key: string | null;
        }>
    );

    expect(Object.fromEntries(rows.map((row) => [row.name, row.seed_key]))).toEqual({
      自动打标签: 'classify',
      自动重命名: 'rename',
      用户任务: null,
    });
  });
});
