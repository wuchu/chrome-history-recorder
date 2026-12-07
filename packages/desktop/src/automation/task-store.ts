import type Database from 'better-sqlite3';
import type { AgentRunStore } from '../agent/run-store';
import type { AgentProviderSettings } from '../agent/providers/config';
import { nt } from '../native-i18n';
import {
  AUTOMATION_DAILY_TIME_PATTERN,
  AUTOMATION_EVENT_NAME,
  AUTOMATION_NAME_MAX,
  AUTOMATION_PROMPT_MAX,
  AUTOMATION_TOOL_POLICY,
  isAutomationSeedKey,
  isAutomationTrigger,
  isScheduleTrigger,
  type AutomationScheduleTrigger,
  type AutomationSeedKey,
  type AutomationTask,
  type AutomationTaskInput,
  type AutomationTaskPatch,
  type AutomationToolPolicy,
  type AutomationTrigger,
} from './types';

export class AutomationTaskValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AutomationTaskValidationError';
  }
}

export class AutomationTaskNotFoundError extends Error {
  constructor(id: string) {
    super(`automation task not found: ${id}`);
    this.name = 'AutomationTaskNotFoundError';
  }
}

export class AutomationTaskProtectedError extends Error {
  constructor(id: string) {
    super(`automation task is protected: ${id}`);
    this.name = 'AutomationTaskProtectedError';
  }
}

interface AutomationTaskRow {
  id: string;
  thread_id: string;
  name: string;
  prompt: string;
  provider_id: string;
  model_id: string;
  triggers_json: string;
  enabled: number;
  tool_policy: string;
  seed_key: string | null;
  created_at: number;
  updated_at: number;
  next_run_at: number | null;
}

export interface AutomationTaskStoreOptions {
  store: AgentRunStore;
  getSettings: () => AgentProviderSettings | null;
  now?: () => number;
  idFactory?: () => string;
}

function requireText(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AutomationTaskValidationError(`${field} is required`);
  }
  const text = value.trim();
  if (text.length > max) {
    throw new AutomationTaskValidationError(`${field} is too long`);
  }
  return text;
}

function normalizeTriggers(raw: unknown): AutomationTrigger[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new AutomationTaskValidationError('at least one trigger is required');
  }
  const seen = new Set<string>();
  const triggers: AutomationTrigger[] = [];
  for (const entry of raw) {
    if (!isAutomationTrigger(entry)) {
      throw new AutomationTaskValidationError('invalid trigger');
    }
    if (seen.has(entry.kind)) {
      throw new AutomationTaskValidationError(`duplicate ${entry.kind} trigger`);
    }
    seen.add(entry.kind);
    triggers.push(entry);
  }
  return triggers;
}

function parseTriggers(raw: string): AutomationTrigger[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return normalizeTriggers(parsed);
  } catch {
    return [];
  }
}

function mapTask(row: AutomationTaskRow): AutomationTask {
  return {
    id: row.id,
    threadId: row.thread_id,
    name: row.name,
    prompt: row.prompt,
    providerId: row.provider_id,
    modelId: row.model_id,
    triggers: parseTriggers(row.triggers_json),
    enabled: row.enabled === 1,
    toolPolicy: AUTOMATION_TOOL_POLICY as AutomationToolPolicy,
    seedKey: isAutomationSeedKey(row.seed_key) ? row.seed_key : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    nextRunAt: row.next_run_at,
  };
}

function dailyOccurrenceAfter(after: number, time: string): number {
  const match = AUTOMATION_DAILY_TIME_PATTERN.exec(time);
  const hours = match ? Number(match[1]) : 0;
  const minutes = match ? Number(match[2]) : 0;
  const base = new Date(after);
  const candidate = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    hours,
    minutes,
    0,
    0
  );
  if (candidate.getTime() <= after) candidate.setDate(candidate.getDate() + 1);
  return candidate.getTime();
}

/**
 * Next scheduled time strictly after `after`. Interval triggers advance in
 * whole steps so a restart or a busy period never fires a burst of catch-up
 * runs.
 */
export function nextScheduleTime(triggers: AutomationTrigger[], after: number): number | null {
  let next: number | null = null;
  for (const trigger of triggers) {
    if (!isScheduleTrigger(trigger)) continue;
    const candidate = scheduleNext(trigger, after);
    if (next === null || candidate < next) next = candidate;
  }
  return next;
}

function scheduleNext(trigger: AutomationScheduleTrigger, after: number): number {
  if (trigger.kind === 'daily') return dailyOccurrenceAfter(after, trigger.time);
  const step = trigger.minutes * 60_000;
  return after + step;
}

export class AutomationTaskStore {
  private readonly store: AgentRunStore;
  private readonly getSettings: () => AgentProviderSettings | null;
  private readonly now: () => number;
  private readonly idFactory: () => string;

  constructor(options: AutomationTaskStoreOptions) {
    this.store = options.store;
    this.getSettings = options.getSettings;
    this.now = options.now ?? Date.now;
    this.idFactory = options.idFactory ?? (() => crypto.randomUUID());
  }

  private withDb<T>(callback: (db: Database.Database) => T): T {
    return this.store.withDatabase(callback);
  }

  private assertProvider(providerId: string, modelId: string): void {
    const settings = this.getSettings();
    if (!settings) throw new AutomationTaskValidationError(nt('automation.error.noProviderConfig'));
    const provider = settings.providers.find((entry) => entry.id === providerId);
    if (!provider) throw new AutomationTaskValidationError(nt('automation.error.providerMissing'));
    if (!provider.models.some((model) => model.id === modelId)) {
      throw new AutomationTaskValidationError(nt('automation.error.modelMismatch'));
    }
  }

  list(): AutomationTask[] {
    return this.withDb((db) => {
      const rows = db
        .prepare('SELECT * FROM automation_tasks ORDER BY created_at DESC, rowid DESC')
        .all() as AutomationTaskRow[];
      return rows.map(mapTask);
    });
  }

  listEnabled(): AutomationTask[] {
    return this.list().filter((task) => task.enabled);
  }

  listDue(now = this.now()): AutomationTask[] {
    return this.withDb((db) => {
      const rows = db
        .prepare(
          `SELECT * FROM automation_tasks
           WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ?
           ORDER BY next_run_at ASC, rowid ASC`
        )
        .all(now) as AutomationTaskRow[];
      return rows.map(mapTask);
    });
  }

  get(id: string): AutomationTask | null {
    return this.withDb((db) => {
      const row = db.prepare('SELECT * FROM automation_tasks WHERE id = ?').get(id) as
        | AutomationTaskRow
        | undefined;
      return row ? mapTask(row) : null;
    });
  }

  getByThread(threadId: string): AutomationTask | null {
    return this.withDb((db) => {
      const row = db.prepare('SELECT * FROM automation_tasks WHERE thread_id = ?').get(threadId) as
        | AutomationTaskRow
        | undefined;
      return row ? mapTask(row) : null;
    });
  }

  getBySeedKey(seedKey: AutomationSeedKey): AutomationTask | null {
    return this.withDb((db) => {
      const row = db.prepare('SELECT * FROM automation_tasks WHERE seed_key = ?').get(seedKey) as
        | AutomationTaskRow
        | undefined;
      return row ? mapTask(row) : null;
    });
  }

  create(input: AutomationTaskInput): AutomationTask {
    const name = requireText(input.name, 'name', AUTOMATION_NAME_MAX);
    const prompt = requireText(input.prompt, 'prompt', AUTOMATION_PROMPT_MAX);
    const providerId = requireText(input.providerId, 'providerId', 200);
    const modelId = requireText(input.modelId, 'modelId', 200);
    const triggers = normalizeTriggers(input.triggers);
    const seedKey = input.seedKey ?? null;
    if (seedKey !== null && !isAutomationSeedKey(seedKey)) {
      throw new AutomationTaskValidationError('invalid seedKey');
    }
    this.assertProvider(providerId, modelId);

    const enabled = input.enabled !== false;
    const now = this.now();
    const nextRunAt = enabled ? nextScheduleTime(triggers, now) : null;
    const thread = this.store.createChatThread({ title: name });
    const id = this.idFactory();

    try {
      this.withDb((db) => {
        db.prepare(
          `INSERT INTO automation_tasks (
            id, thread_id, name, prompt, provider_id, model_id, triggers_json,
            enabled, tool_policy, seed_key, created_at, updated_at, next_run_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          id,
          thread.id,
          name,
          prompt,
          providerId,
          modelId,
          JSON.stringify(triggers),
          enabled ? 1 : 0,
          AUTOMATION_TOOL_POLICY,
          seedKey,
          now,
          now,
          nextRunAt
        );
      });
    } catch (error) {
      this.store.deleteChatThread(thread.id);
      throw error;
    }

    return this.get(id) as AutomationTask;
  }

  update(id: string, patch: AutomationTaskPatch): AutomationTask {
    const current = this.get(id);
    if (!current) throw new AutomationTaskNotFoundError(id);

    const name =
      patch.name === undefined
        ? current.name
        : requireText(patch.name, 'name', AUTOMATION_NAME_MAX);
    const prompt =
      patch.prompt === undefined
        ? current.prompt
        : requireText(patch.prompt, 'prompt', AUTOMATION_PROMPT_MAX);
    const providerId =
      patch.providerId === undefined
        ? current.providerId
        : requireText(patch.providerId, 'providerId', 200);
    const modelId =
      patch.modelId === undefined ? current.modelId : requireText(patch.modelId, 'modelId', 200);
    const triggers =
      patch.triggers === undefined ? current.triggers : normalizeTriggers(patch.triggers);
    const enabled = patch.enabled === undefined ? current.enabled : patch.enabled;
    this.assertProvider(providerId, modelId);

    const now = this.now();
    const nextRunAt = enabled ? nextScheduleTime(triggers, now) : null;

    if (name !== current.name) this.store.renameChatThread(current.threadId, name);

    this.withDb((db) => {
      db.prepare(
        `UPDATE automation_tasks
         SET name = ?, prompt = ?, provider_id = ?, model_id = ?, triggers_json = ?,
             enabled = ?, updated_at = ?, next_run_at = ?
         WHERE id = ?`
      ).run(
        name,
        prompt,
        providerId,
        modelId,
        JSON.stringify(triggers),
        enabled ? 1 : 0,
        now,
        nextRunAt,
        id
      );
    });

    return this.get(id) as AutomationTask;
  }

  delete(id: string): boolean {
    const current = this.get(id);
    if (!current) return false;
    if (current.seedKey !== null) throw new AutomationTaskProtectedError(id);
    return this.withDb(
      (db) => db.prepare('DELETE FROM automation_tasks WHERE id = ?').run(id).changes > 0
    );
  }

  /** Moves `next_run_at` to the next occurrence strictly after `after`. */
  advanceNextRun(id: string, after = this.now()): number | null {
    const task = this.get(id);
    if (!task) throw new AutomationTaskNotFoundError(id);
    const next = task.enabled ? nextScheduleTime(task.triggers, after) : null;
    this.withDb((db) => {
      db.prepare('UPDATE automation_tasks SET next_run_at = ?, updated_at = ? WHERE id = ?').run(
        next,
        this.now(),
        id
      );
    });
    return next;
  }

  hasEventTrigger(task: AutomationTask): boolean {
    return task.triggers.some((trigger) => trigger.kind === 'event');
  }

  eventTriggerName(): typeof AUTOMATION_EVENT_NAME {
    return AUTOMATION_EVENT_NAME;
  }
}
