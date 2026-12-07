import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { isAgentProfile, type AgentProfile } from '../session/profiles';
import { nt } from '../native-i18n';
import {
  type AppendChatMessageInput,
  type ChatMessage,
  type ChatMessageRole,
  type ChatSnapshot,
  type ChatThread,
  type ChatToolCard,
  type ChatTurn,
  type ChatTurnStatus,
  type ChatTurnView,
  type CreateChatTurnInput,
  type UpdateChatTurnInput,
} from '../copilot/types';
import {
  ACTIVE_AGENT_RUN_STATUSES,
  AGENT_DECISIONS,
  AGENT_RUN_STATUSES,
  AGENT_RUN_TRANSITIONS,
  AGENT_STEP_KINDS,
  AGENT_STEP_STATUSES,
  BLOCKING_AGENT_RUN_STATUSES,
  DEFAULT_MAX_DURATION_MS,
  DEFAULT_MAX_STEPS,
  MAX_LIST_LIMIT,
  agentRunElapsedMs,
  isAgentDecision,
  isAgentRunStatus,
  isAgentStepKind,
  isAgentStepStatus,
  isTerminalRunStatus,
  type AgentDecision,
  type AgentRun,
  type AgentRunCounts,
  type AgentRunEventRecord,
  type AgentRunLimit,
  type AgentRunLimits,
  type AgentRunStatus,
  type AgentStep,
  type AgentStepKind,
  type AgentStepStatus,
  type AppendAgentRunEventInput,
  type CreateAgentRunInput,
  type CreateAgentStepInput,
  type ListAgentRunsOptions,
  type RunTransitionOptions,
  type UpdateAgentStepInput,
} from './types';

const SCHEMA_VERSION = 7;
const DEFAULT_LIST_LIMIT = 50;

const RUN_STATUS_SQL = AGENT_RUN_STATUSES.map((status) => `'${status}'`).join(', ');
const ACTIVE_RUN_STATUS_SQL = ACTIVE_AGENT_RUN_STATUSES.map((status) => `'${status}'`).join(', ');
const BLOCKING_RUN_STATUS_SQL = BLOCKING_AGENT_RUN_STATUSES.map((status) => `'${status}'`).join(
  ', '
);
const STEP_KIND_SQL = AGENT_STEP_KINDS.map((kind) => `'${kind}'`).join(', ');
const STEP_STATUS_SQL = AGENT_STEP_STATUSES.map((status) => `'${status}'`).join(', ');
const DECISION_SQL = AGENT_DECISIONS.map((decision) => `'${decision}'`).join(', ');

const SCHEMA_V1 = `
CREATE TABLE IF NOT EXISTS agent_runs (
    id                TEXT PRIMARY KEY,
    goal              TEXT NOT NULL,
    target_url        TEXT,
    profile           TEXT NOT NULL CHECK (profile IN ('shared', 'isolated')),
    status            TEXT NOT NULL CHECK (status IN (${RUN_STATUS_SQL})),
    status_reason     TEXT,
    created_at        INTEGER NOT NULL,
    updated_at        INTEGER NOT NULL,
    started_at        INTEGER,
    ended_at          INTEGER,
    current_step_id   TEXT,
    step_count        INTEGER NOT NULL DEFAULT 0 CHECK (step_count >= 0),
    saved_count       INTEGER NOT NULL DEFAULT 0 CHECK (saved_count >= 0),
    skipped_count     INTEGER NOT NULL DEFAULT 0 CHECK (skipped_count >= 0),
    failed_count      INTEGER NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
    max_steps         INTEGER NOT NULL CHECK (max_steps >= 1),
    max_duration_ms   INTEGER NOT NULL CHECK (max_duration_ms >= 1000),
    terminal_reason   TEXT,
    last_error        TEXT,
    pi_session_file   TEXT,
    metadata_json     TEXT
);

CREATE TABLE IF NOT EXISTS agent_steps (
    id            TEXT PRIMARY KEY,
    run_id        TEXT NOT NULL,
    seq           INTEGER NOT NULL CHECK (seq >= 1),
    kind          TEXT NOT NULL CHECK (kind IN (${STEP_KIND_SQL})),
    status        TEXT NOT NULL CHECK (status IN (${STEP_STATUS_SQL})),
    title         TEXT NOT NULL,
    url           TEXT,
    candidate_id  TEXT,
    decision      TEXT CHECK (decision IS NULL OR decision IN (${DECISION_SQL})),
    reason        TEXT,
    confidence    REAL CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
    started_at    INTEGER NOT NULL,
    ended_at      INTEGER,
    payload_json  TEXT,
    FOREIGN KEY (run_id) REFERENCES agent_runs(id) ON DELETE CASCADE,
    UNIQUE (run_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_agent_runs_status
    ON agent_runs(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_runs_created
    ON agent_runs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_steps_run
    ON agent_steps(run_id, seq);
`;

const MIGRATION_V2 = `
ALTER TABLE agent_runs ADD COLUMN active_ms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE agent_runs ADD COLUMN active_since INTEGER;
UPDATE agent_runs SET active_since = started_at WHERE status = 'running';
`;

const MIGRATION_V3 = `
CREATE TABLE IF NOT EXISTS agent_events (
    id          TEXT PRIMARY KEY,
    run_id      TEXT NOT NULL,
    seq         INTEGER NOT NULL CHECK (seq >= 1),
    type        TEXT NOT NULL,
    step_id     TEXT,
    message     TEXT,
    data_json   TEXT,
    created_at  INTEGER NOT NULL,
    FOREIGN KEY (run_id) REFERENCES agent_runs(id) ON DELETE CASCADE,
    UNIQUE (run_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_agent_events_run
    ON agent_events(run_id, seq);
`;

const MIGRATION_V4 = `
CREATE TABLE IF NOT EXISTS chat_threads (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id          TEXT PRIMARY KEY,
    thread_id   TEXT NOT NULL,
    role        TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content     TEXT NOT NULL,
    turn_id     TEXT,
    created_at  INTEGER NOT NULL,
    FOREIGN KEY (thread_id) REFERENCES chat_threads(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chat_turns (
    id              TEXT PRIMARY KEY,
    thread_id       TEXT NOT NULL,
    user_message_id TEXT NOT NULL,
    run_id          TEXT,
    status          TEXT NOT NULL CHECK (status IN (
        'queued', 'running', 'paused', 'waiting_for_user', 'completed',
        'failed', 'stopped', 'interrupted', 'answered'
    )),
    created_at      INTEGER NOT NULL,
    ended_at        INTEGER,
    FOREIGN KEY (thread_id) REFERENCES chat_threads(id) ON DELETE CASCADE,
    FOREIGN KEY (user_message_id) REFERENCES chat_messages(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_thread
    ON chat_messages(thread_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_chat_turns_thread
    ON chat_turns(thread_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_chat_turns_run
    ON chat_turns(run_id);
`;

const MIGRATION_V5 = `
ALTER TABLE chat_threads ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
`;

const MIGRATION_V6 = `
CREATE TABLE IF NOT EXISTS automation_tasks (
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
    next_run_at   INTEGER,
    FOREIGN KEY (thread_id) REFERENCES chat_threads(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_automation_tasks_due
    ON automation_tasks(enabled, next_run_at);
CREATE INDEX IF NOT EXISTS idx_automation_tasks_thread
    ON automation_tasks(thread_id);
`;

const MIGRATION_V7 = `
ALTER TABLE automation_tasks ADD COLUMN seed_key TEXT;
UPDATE automation_tasks SET seed_key = 'classify' WHERE seed_key IS NULL AND name = '\u81ea\u52a8\u6253\u6807\u7b7e';
UPDATE automation_tasks SET seed_key = 'rename' WHERE seed_key IS NULL AND name = '\u81ea\u52a8\u91cd\u547d\u540d';
CREATE UNIQUE INDEX IF NOT EXISTS idx_automation_tasks_seed_key
    ON automation_tasks(seed_key) WHERE seed_key IS NOT NULL;
`;
interface AgentRunRow {
  id: string;
  goal: string;
  target_url: string | null;
  profile: string;
  status: string;
  status_reason: string | null;
  created_at: number;
  updated_at: number;
  started_at: number | null;
  ended_at: number | null;
  current_step_id: string | null;
  step_count: number;
  saved_count: number;
  skipped_count: number;
  failed_count: number;
  active_ms: number;
  active_since: number | null;
  max_steps: number;
  max_duration_ms: number;
  terminal_reason: string | null;
  last_error: string | null;
  pi_session_file: string | null;
  metadata_json: string | null;
}

interface AgentStepRow {
  id: string;
  run_id: string;
  seq: number;
  kind: string;
  status: string;
  title: string;
  url: string | null;
  candidate_id: string | null;
  decision: string | null;
  reason: string | null;
  confidence: number | null;
  started_at: number;
  ended_at: number | null;
  payload_json: string | null;
}

interface AgentEventRow {
  id: string;
  run_id: string;
  seq: number;
  type: string;
  step_id: string | null;
  message: string | null;
  data_json: string | null;
  created_at: number;
}

interface ChatThreadRow {
  id: string;
  title: string;
  pinned: number;
  created_at: number;
  updated_at: number;
}

interface ChatMessageRow {
  id: string;
  thread_id: string;
  role: string;
  content: string;
  turn_id: string | null;
  created_at: number;
}

interface ChatTurnRow {
  id: string;
  thread_id: string;
  user_message_id: string;
  run_id: string | null;
  status: string;
  created_at: number;
  ended_at: number | null;
}

const CHAT_TURN_STATUSES: ChatTurnStatus[] = [
  'queued',
  'running',
  'paused',
  'waiting_for_user',
  'completed',
  'failed',
  'stopped',
  'interrupted',
  'answered',
];

function ensureChatTurnStatus(value: unknown): ChatTurnStatus {
  if (!CHAT_TURN_STATUSES.includes(value as ChatTurnStatus)) {
    throw new AgentRunValidationError(`unsupported chat turn status: ${String(value)}`);
  }
  return value as ChatTurnStatus;
}

function ensureChatRole(value: unknown): ChatMessageRole {
  if (value !== 'user' && value !== 'assistant' && value !== 'system') {
    throw new AgentRunValidationError(`unsupported chat role: ${String(value)}`);
  }
  return value;
}

function mapChatThread(row: ChatThreadRow): ChatThread {
  return {
    id: row.id,
    title: row.title,
    pinned: row.pinned === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapChatMessage(row: ChatMessageRow): ChatMessage {
  return {
    id: row.id,
    threadId: row.thread_id,
    role: row.role as ChatMessageRole,
    content: row.content,
    turnId: row.turn_id,
    createdAt: row.created_at,
  };
}

function mapChatTurn(row: ChatTurnRow): ChatTurn {
  return {
    id: row.id,
    threadId: row.thread_id,
    userMessageId: row.user_message_id,
    runId: row.run_id,
    status: row.status as ChatTurnStatus,
    createdAt: row.created_at,
    endedAt: row.ended_at,
  };
}

/** Titles that auto-rename once the first message exists, in every shipped locale. */
const DEFAULT_CHAT_TITLES = new Set(['Copilot', '\u65b0\u5bf9\u8bdd', 'New chat']);

function deriveChatTitle(content: string): string {
  const line = content.replace(/\s+/g, ' ').trim();
  return line.slice(0, 80) || nt('chat.newThread');
}

export type DatabaseConstructor = typeof Database;

export interface AgentRunStoreOptions {
  databasePath: string;
  Database: DatabaseConstructor;
  now?: () => number;
  idFactory?: () => string;
}

export class AgentRunStoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AgentRunStoreError';
  }
}

export class AgentRunNotFoundError extends AgentRunStoreError {
  constructor(id: string) {
    super(`Agent run not found: ${id}`);
    this.name = 'AgentRunNotFoundError';
  }
}

export class AgentRunTransitionError extends AgentRunStoreError {
  constructor(from: AgentRunStatus, to: AgentRunStatus) {
    super(`Invalid agent run transition: ${from} -> ${to}`);
    this.name = 'AgentRunTransitionError';
  }
}

export class AgentRunValidationError extends AgentRunStoreError {
  constructor(message: string) {
    super(message);
    this.name = 'AgentRunValidationError';
  }
}

export class AgentRunLimitError extends AgentRunStoreError {
  readonly limit: AgentRunLimit;
  readonly runId: string;

  constructor(limit: AgentRunLimit, runId: string) {
    super(`Agent run ${runId} reached its ${limit} limit`);
    this.name = 'AgentRunLimitError';
    this.limit = limit;
    this.runId = runId;
  }
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function requireNonEmpty(value: string, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AgentRunValidationError(`${field} is required`);
  }
  return value.trim();
}

function normalizeLimits(limits: Partial<AgentRunLimits> | undefined): AgentRunLimits {
  const maxSteps = limits?.maxSteps ?? DEFAULT_MAX_STEPS;
  const maxDurationMs = limits?.maxDurationMs ?? DEFAULT_MAX_DURATION_MS;

  if (!Number.isInteger(maxSteps) || maxSteps < 1) {
    throw new AgentRunValidationError('maxSteps must be a positive integer');
  }
  if (!Number.isInteger(maxDurationMs) || maxDurationMs < 1000) {
    throw new AgentRunValidationError('maxDurationMs must be an integer of at least 1000');
  }

  return { maxSteps, maxDurationMs };
}

function normalizeCount(value: number | undefined, field: string): number {
  if (value === undefined) return 0;
  if (!Number.isInteger(value) || value < 0) {
    throw new AgentRunValidationError(`${field} must be a non-negative integer`);
  }
  return value;
}

function normalizeConfidence(value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new AgentRunValidationError('confidence must be between 0 and 1');
  }
  return value;
}

function normalizeLimit(value: number | undefined): number {
  if (value === undefined) return DEFAULT_LIST_LIMIT;
  if (!Number.isInteger(value) || value < 1) {
    throw new AgentRunValidationError('limit must be a positive integer');
  }
  return Math.min(value, MAX_LIST_LIMIT);
}

function normalizeOffset(value: number | undefined): number {
  if (value === undefined) return 0;
  if (!Number.isInteger(value) || value < 0) {
    throw new AgentRunValidationError('offset must be a non-negative integer');
  }
  return value;
}

function serializeJson(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const text = JSON.stringify(value);
  return text === undefined ? null : text;
}

function parseJson(value: string | null): unknown {
  if (value === null) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function parseMetadata(value: string | null): Record<string, unknown> | null {
  const parsed = parseJson(value);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  return parsed as Record<string, unknown>;
}

function ensureProfile(value: unknown): AgentProfile {
  if (!isAgentProfile(value)) {
    throw new AgentRunValidationError('profile must be "shared" or "isolated"');
  }
  return value;
}

function ensureRunStatus(value: unknown): AgentRunStatus {
  if (!isAgentRunStatus(value)) {
    throw new AgentRunValidationError(`unsupported agent run status: ${String(value)}`);
  }
  return value;
}

function ensureStepKind(value: unknown): AgentStepKind {
  if (!isAgentStepKind(value)) {
    throw new AgentRunValidationError(`unsupported agent step kind: ${String(value)}`);
  }
  return value;
}

function ensureStepStatus(value: unknown): AgentStepStatus {
  if (!isAgentStepStatus(value)) {
    throw new AgentRunValidationError(`unsupported agent step status: ${String(value)}`);
  }
  return value;
}

function ensureDecision(value: unknown): AgentDecision | null {
  if (value === null || value === undefined) return null;
  if (!isAgentDecision(value)) {
    throw new AgentRunValidationError(`unsupported agent decision: ${String(value)}`);
  }
  return value;
}

/**
 * Durable store for agent runs and their steps. It lives in Electron's
 * `userData` directory, separate from the media workspace.
 */
export class AgentRunStore {
  private readonly db: Database.Database;
  private readonly now: () => number;
  private readonly idFactory: () => string;

  constructor(options: AgentRunStoreOptions) {
    if (!options.databasePath) {
      throw new AgentRunValidationError('databasePath is required');
    }

    this.now = options.now ?? Date.now;
    this.idFactory = options.idFactory ?? (() => crypto.randomUUID());

    if (options.databasePath !== ':memory:') {
      fs.mkdirSync(path.dirname(options.databasePath), { recursive: true, mode: 0o700 });
    }

    this.db = new options.Database(options.databasePath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('foreign_keys = ON');
    this.db.pragma('busy_timeout = 5000');
    this.migrate();

    if (options.databasePath !== ':memory:') {
      try {
        fs.chmodSync(options.databasePath, 0o600);
      } catch {
        // Best effort: SQLite may create the file with the process umask.
      }
    }
  }

  private migrate(): void {
    let version = Number(this.db.pragma('user_version', { simple: true }));
    if (version > SCHEMA_VERSION) {
      throw new AgentRunValidationError(
        `agent-runs.db schema version ${version} is newer than this app supports`
      );
    }

    const migrations: Record<number, string> = {
      1: SCHEMA_V1,
      2: MIGRATION_V2,
      3: MIGRATION_V3,
      4: MIGRATION_V4,
      5: MIGRATION_V5,
      6: MIGRATION_V6,
      7: MIGRATION_V7,
    };

    while (version < SCHEMA_VERSION) {
      const next = version + 1;
      const sql = migrations[next];
      if (!sql) {
        throw new AgentRunValidationError(`missing agent-runs.db migration ${next}`);
      }
      const apply = this.db.transaction(() => {
        this.db.exec(sql);
        this.db.pragma(`user_version = ${next}`);
      });
      apply();
      version = next;
    }
  }

  /**
   * Runs a callback with the shared SQLite handle so sibling stores (for
   * example automation tasks) reuse the same connection and migration owner.
   */
  withDatabase<T>(callback: (db: Database.Database) => T): T {
    return callback(this.db);
  }

  private mapRun(row: AgentRunRow): AgentRun {
    return {
      id: row.id,
      goal: row.goal,
      targetUrl: row.target_url,
      profile: row.profile as AgentProfile,
      status: row.status as AgentRunStatus,
      statusReason: row.status_reason,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      currentStepId: row.current_step_id,
      stepCount: row.step_count,
      savedCount: row.saved_count,
      skippedCount: row.skipped_count,
      failedCount: row.failed_count,
      activeMs: row.active_ms,
      activeSince: row.active_since,
      limits: {
        maxSteps: row.max_steps,
        maxDurationMs: row.max_duration_ms,
      },
      terminalReason: row.terminal_reason,
      lastError: row.last_error,
      piSessionFile: row.pi_session_file,
      metadata: parseMetadata(row.metadata_json),
    };
  }

  private mapStep(row: AgentStepRow): AgentStep {
    return {
      id: row.id,
      runId: row.run_id,
      seq: row.seq,
      kind: row.kind as AgentStepKind,
      status: row.status as AgentStepStatus,
      title: row.title,
      url: row.url,
      candidateId: row.candidate_id,
      decision: row.decision as AgentDecision | null,
      reason: row.reason,
      confidence: row.confidence,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      payload: parseJson(row.payload_json),
    };
  }

  private mapEvent(row: AgentEventRow): AgentRunEventRecord {
    return {
      id: row.id,
      runId: row.run_id,
      seq: row.seq,
      type: row.type,
      stepId: row.step_id,
      message: row.message,
      data: parseJson(row.data_json),
      createdAt: row.created_at,
    };
  }

  createRun(input: CreateAgentRunInput): AgentRun {
    const goal = requireNonEmpty(input.goal, 'goal');
    const profile = ensureProfile(input.profile ?? 'shared');
    const status = ensureRunStatus(input.status ?? 'queued');
    const limits = normalizeLimits(input.limits);
    const now = this.now();
    const id = this.idFactory();
    const startedAt = status === 'queued' ? null : now;
    const endedAt = isTerminalRunStatus(status) ? now : null;
    const statusReason = normalizeOptionalText(input.statusReason);
    const activeSince = status === 'running' ? now : null;

    this.db
      .prepare(
        `INSERT INTO agent_runs (
          id, goal, target_url, profile, status, status_reason,
          created_at, updated_at, started_at, ended_at,
          step_count, saved_count, skipped_count, failed_count,
          active_ms, active_since,
          max_steps, max_duration_ms, terminal_reason, last_error,
          pi_session_file, metadata_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, ?, ?, ?, ?, NULL, ?, ?)`
      )
      .run(
        id,
        goal,
        normalizeOptionalText(input.targetUrl),
        profile,
        status,
        statusReason,
        now,
        now,
        startedAt,
        endedAt,
        activeSince,
        limits.maxSteps,
        limits.maxDurationMs,
        isTerminalRunStatus(status) ? (statusReason ?? status) : null,
        normalizeOptionalText(input.piSessionFile),
        serializeJson(input.metadata)
      );

    return this.getRun(id) as AgentRun;
  }

  getRun(id: string): AgentRun | null {
    const row = this.db.prepare('SELECT * FROM agent_runs WHERE id = ?').get(id) as
      | AgentRunRow
      | undefined;
    return row ? this.mapRun(row) : null;
  }

  getActiveRun(): AgentRun | null {
    const row = this.db
      .prepare(
        `SELECT * FROM agent_runs
         WHERE status IN (${ACTIVE_RUN_STATUS_SQL})
         ORDER BY created_at DESC, id DESC
         LIMIT 1`
      )
      .get() as AgentRunRow | undefined;
    return row ? this.mapRun(row) : null;
  }

  /**
   * A run that prevents another run from starting or resuming. Paused and
   * interrupted runs do not block; they can be resumed after the blocking run
   * is stopped or paused.
   */
  getBlockingRun(): AgentRun | null {
    const row = this.db
      .prepare(
        `SELECT * FROM agent_runs
         WHERE status IN (${BLOCKING_RUN_STATUS_SQL})
         ORDER BY created_at DESC, id DESC
         LIMIT 1`
      )
      .get() as AgentRunRow | undefined;
    return row ? this.mapRun(row) : null;
  }

  listRuns(options: ListAgentRunsOptions = {}): AgentRun[] {
    const statuses =
      options.status === undefined
        ? null
        : Array.isArray(options.status)
          ? [...options.status]
          : [options.status];

    if (statuses !== null) {
      for (const status of statuses) ensureRunStatus(status);
      if (statuses.length === 0) return [];
    }

    const where =
      statuses !== null && statuses.length > 0
        ? `WHERE status IN (${statuses.map(() => '?').join(', ')})`
        : '';
    const limit = normalizeLimit(options.limit);
    const offset = normalizeOffset(options.offset);
    const rows = this.db
      .prepare(
        `SELECT * FROM agent_runs ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`
      )
      .all(...(statuses ?? []), limit, offset) as AgentRunRow[];

    return rows.map((row) => this.mapRun(row));
  }

  transitionRun(id: string, next: AgentRunStatus, options: RunTransitionOptions = {}): AgentRun {
    const nextStatus = ensureRunStatus(next);

    const transaction = this.db.transaction(() => {
      const current = this.getRun(id);
      if (!current) throw new AgentRunNotFoundError(id);

      if (current.status === nextStatus && isTerminalRunStatus(nextStatus)) {
        return current;
      }

      if (current.status !== nextStatus) {
        const allowed = AGENT_RUN_TRANSITIONS[current.status];
        if (!allowed.includes(nextStatus)) {
          throw new AgentRunTransitionError(current.status, nextStatus);
        }
      }

      const now = this.now();
      const reason =
        options.reason !== undefined ? normalizeOptionalText(options.reason) : undefined;
      const startedAt = nextStatus === 'running' ? (current.startedAt ?? now) : current.startedAt;
      const endedAt = isTerminalRunStatus(nextStatus) ? now : null;
      const activeSince =
        nextStatus === 'running'
          ? current.status === 'running'
            ? (current.activeSince ?? now)
            : now
          : null;
      const activeMs =
        current.status === 'running' && nextStatus !== 'running'
          ? current.activeMs +
            (current.activeSince === null ? 0 : Math.max(0, now - current.activeSince))
          : current.activeMs;
      const statusReason =
        nextStatus === 'running' ? null : reason !== undefined ? reason : current.statusReason;
      const terminalReason = isTerminalRunStatus(nextStatus)
        ? (reason ?? current.terminalReason ?? nextStatus)
        : null;
      const lastError =
        nextStatus === 'failed'
          ? normalizeOptionalText(options.error ?? options.reason ?? 'failed')
          : nextStatus === 'running'
            ? null
            : current.lastError;
      const currentStepId =
        options.currentStepId !== undefined ? options.currentStepId : current.currentStepId;

      this.db
        .prepare(
          `UPDATE agent_runs
           SET status = ?, status_reason = ?, updated_at = ?, started_at = ?, ended_at = ?,
               active_ms = ?, active_since = ?,
               terminal_reason = ?, last_error = ?, current_step_id = ?
           WHERE id = ?`
        )
        .run(
          nextStatus,
          statusReason,
          now,
          startedAt,
          endedAt,
          activeMs,
          activeSince,
          terminalReason,
          lastError,
          currentStepId,
          id
        );

      if (isTerminalRunStatus(nextStatus)) {
        this.db
          .prepare(
            `UPDATE agent_steps
             SET status = 'interrupted', ended_at = COALESCE(ended_at, ?),
                 reason = COALESCE(reason, ?)
             WHERE run_id = ? AND status = 'started'`
          )
          .run(now, lastError ?? reason ?? `Run ${nextStatus}`, id);
      }

      return this.getRun(id) as AgentRun;
    });

    return transaction();
  }

  startRun(id: string): AgentRun {
    return this.transitionRun(id, 'running');
  }

  pauseRun(id: string, reason = 'user-paused'): AgentRun {
    return this.transitionRun(id, 'paused', { reason });
  }

  resumeRun(id: string): AgentRun {
    return this.transitionRun(id, 'running');
  }

  requestTakeover(id: string, reason = 'user-takeover'): AgentRun {
    return this.transitionRun(id, 'waiting_for_user', { reason });
  }

  stopRun(id: string, reason = 'user-stopped'): AgentRun {
    return this.transitionRun(id, 'stopped', { reason });
  }

  completeRun(id: string, reason?: string): AgentRun {
    return this.transitionRun(id, 'completed', { reason: reason ?? null });
  }

  failRun(id: string, error: string): AgentRun {
    const message = requireNonEmpty(error, 'failure reason');
    return this.transitionRun(id, 'failed', { reason: message, error: message });
  }

  /**
   * Marks runs that were active when the app stopped as interrupted. It never
   * resumes them; resuming requires an explicit user action.
   */
  recoverInterruptedRuns(): number {
    const transaction = this.db.transaction(() => {
      const rows = this.db
        .prepare("SELECT id FROM agent_runs WHERE status = 'running'")
        .all() as Array<{ id: string }>;

      if (rows.length === 0) return 0;

      const now = this.now();
      const updateRun = this.db.prepare(
        `UPDATE agent_runs
         SET status = 'interrupted', status_reason = 'app-restart', updated_at = ?,
             active_ms = active_ms +
               CASE WHEN active_since IS NULL THEN 0 ELSE MAX(0, ? - active_since) END,
             active_since = NULL,
             last_error = COALESCE(last_error, 'App restarted before the run finished')
         WHERE id = ?`
      );
      const updateStep = this.db.prepare(
        `UPDATE agent_steps
         SET status = 'interrupted', ended_at = COALESCE(ended_at, ?),
             reason = COALESCE(reason, 'Interrupted by app restart')
         WHERE run_id = ? AND status = 'started'`
      );
      const nextEventSeq = this.db.prepare(
        'SELECT COALESCE(MAX(seq), 0) AS seq FROM agent_events WHERE run_id = ?'
      );
      const insertEvent = this.db.prepare(
        `INSERT INTO agent_events (
          id, run_id, seq, type, step_id, message, data_json, created_at
        ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?)`
      );

      for (const row of rows) {
        updateRun.run(now, now, row.id);
        updateStep.run(now, row.id);
        const eventRow = nextEventSeq.get(row.id) as { seq: number };
        insertEvent.run(
          this.idFactory(),
          row.id,
          eventRow.seq + 1,
          'run-interrupted',
          'Application restarted while the run was active',
          serializeJson({ status: 'interrupted', statusReason: 'app-restart' }),
          now
        );
      }

      return rows.length;
    });

    return transaction();
  }

  recordStep(input: CreateAgentStepInput): AgentStep {
    const kind = ensureStepKind(input.kind);
    const status = ensureStepStatus(input.status ?? 'started');
    const title = requireNonEmpty(input.title, 'step title');
    const decision = ensureDecision(input.decision);
    const confidence = normalizeConfidence(input.confidence);

    const transaction = this.db.transaction(() => {
      const run = this.getRun(input.runId);
      if (!run) throw new AgentRunNotFoundError(input.runId);
      if (run.status !== 'running') {
        throw new AgentRunValidationError(`cannot record a step while the run is ${run.status}`);
      }

      const now = this.now();
      if (run.stepCount >= run.limits.maxSteps) {
        throw new AgentRunLimitError('step', run.id);
      }
      if (agentRunElapsedMs(run, now) >= run.limits.maxDurationMs) {
        throw new AgentRunLimitError('duration', run.id);
      }

      const row = this.db
        .prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM agent_steps WHERE run_id = ?')
        .get(input.runId) as { seq: number };
      const seq = row.seq + 1;
      const id = this.idFactory();
      const endedAt = status === 'started' ? null : now;

      this.db
        .prepare(
          `INSERT INTO agent_steps (
            id, run_id, seq, kind, status, title, url, candidate_id,
            decision, reason, confidence, started_at, ended_at, payload_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.runId,
          seq,
          kind,
          status,
          title,
          normalizeOptionalText(input.url),
          normalizeOptionalText(input.candidateId),
          decision,
          normalizeOptionalText(input.reason),
          confidence,
          now,
          endedAt,
          serializeJson(input.payload)
        );

      this.db
        .prepare(
          'UPDATE agent_runs SET step_count = step_count + 1, current_step_id = ?, updated_at = ? WHERE id = ?'
        )
        .run(id, now, input.runId);

      return this.getStep(id) as AgentStep;
    });

    return transaction();
  }

  getStep(id: string): AgentStep | null {
    const row = this.db.prepare('SELECT * FROM agent_steps WHERE id = ?').get(id) as
      | AgentStepRow
      | undefined;
    return row ? this.mapStep(row) : null;
  }

  listSteps(runId: string, options: { limit?: number; offset?: number } = {}): AgentStep[] {
    const limit = normalizeLimit(options.limit);
    const offset = normalizeOffset(options.offset);
    const rows = this.db
      .prepare('SELECT * FROM agent_steps WHERE run_id = ? ORDER BY seq ASC LIMIT ? OFFSET ?')
      .all(runId, limit, offset) as AgentStepRow[];
    return rows.map((row) => this.mapStep(row));
  }

  getLatestStep(runId: string): AgentStep | null {
    const row = this.db
      .prepare('SELECT * FROM agent_steps WHERE run_id = ? ORDER BY seq DESC LIMIT 1')
      .get(runId) as AgentStepRow | undefined;
    return row ? this.mapStep(row) : null;
  }

  appendEvent(input: AppendAgentRunEventInput): AgentRunEventRecord {
    const type = requireNonEmpty(input.type, 'event type');
    if (type.length > 80) throw new AgentRunValidationError('event type is too long');
    const message = normalizeOptionalText(input.message)?.slice(0, 2000) ?? null;
    const stepId = normalizeOptionalText(input.stepId);
    const dataJson = serializeJson(input.data);

    const transaction = this.db.transaction(() => {
      const run = this.getRun(input.runId);
      if (!run) throw new AgentRunNotFoundError(input.runId);

      const row = this.db
        .prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM agent_events WHERE run_id = ?')
        .get(input.runId) as { seq: number };
      const seq = row.seq + 1;
      const id = this.idFactory();

      this.db
        .prepare(
          `INSERT INTO agent_events (
            id, run_id, seq, type, step_id, message, data_json, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(id, input.runId, seq, type, stepId, message, dataJson, this.now());

      return this.getEvent(id) as AgentRunEventRecord;
    });

    return transaction();
  }

  getEvent(id: string): AgentRunEventRecord | null {
    const row = this.db.prepare('SELECT * FROM agent_events WHERE id = ?').get(id) as
      | AgentEventRow
      | undefined;
    return row ? this.mapEvent(row) : null;
  }

  listEvents(
    runId: string,
    options: { limit?: number; offset?: number } = {}
  ): AgentRunEventRecord[] {
    const limit = normalizeLimit(options.limit ?? 100);
    const offset = normalizeOffset(options.offset);
    const rows = this.db
      .prepare('SELECT * FROM agent_events WHERE run_id = ? ORDER BY seq ASC LIMIT ? OFFSET ?')
      .all(runId, limit, offset) as AgentEventRow[];
    return rows.map((row) => this.mapEvent(row));
  }

  updateStep(id: string, patch: UpdateAgentStepInput): AgentStep | null {
    const current = this.getStep(id);
    if (!current) return null;

    const status = patch.status === undefined ? current.status : ensureStepStatus(patch.status);
    const title =
      patch.title === undefined ? current.title : requireNonEmpty(patch.title, 'step title');
    const decision =
      patch.decision === undefined ? current.decision : ensureDecision(patch.decision);
    const confidence =
      patch.confidence === undefined ? current.confidence : normalizeConfidence(patch.confidence);
    const now = this.now();
    const endedAt = status === 'started' ? null : (current.endedAt ?? now);

    this.db
      .prepare(
        `UPDATE agent_steps
         SET status = ?, title = ?, url = ?, candidate_id = ?, decision = ?, reason = ?,
             confidence = ?, ended_at = ?, payload_json = ?
         WHERE id = ?`
      )
      .run(
        status,
        title,
        patch.url === undefined ? current.url : normalizeOptionalText(patch.url),
        patch.candidateId === undefined
          ? current.candidateId
          : normalizeOptionalText(patch.candidateId),
        decision,
        patch.reason === undefined ? current.reason : normalizeOptionalText(patch.reason),
        confidence,
        endedAt,
        patch.payload === undefined ? serializeJson(current.payload) : serializeJson(patch.payload),
        id
      );

    this.db.prepare('UPDATE agent_runs SET updated_at = ? WHERE id = ?').run(now, current.runId);

    return this.getStep(id);
  }

  incrementRunCounts(id: string, counts: AgentRunCounts): AgentRun {
    const saved = normalizeCount(counts.savedCount, 'savedCount');
    const skipped = normalizeCount(counts.skippedCount, 'skippedCount');
    const failed = normalizeCount(counts.failedCount, 'failedCount');

    const transaction = this.db.transaction(() => {
      const result = this.db
        .prepare(
          `UPDATE agent_runs
           SET saved_count = MAX(saved_count + ?, 0),
               skipped_count = MAX(skipped_count + ?, 0),
               failed_count = MAX(failed_count + ?, 0),
               updated_at = ?
           WHERE id = ?`
        )
        .run(saved, skipped, failed, this.now(), id);

      if (result.changes === 0) throw new AgentRunNotFoundError(id);
      return this.getRun(id) as AgentRun;
    });

    return transaction();
  }

  setPiSessionFile(id: string, file: string | null): AgentRun {
    const result = this.db
      .prepare('UPDATE agent_runs SET pi_session_file = ?, updated_at = ? WHERE id = ?')
      .run(normalizeOptionalText(file), this.now(), id);

    if (result.changes === 0) throw new AgentRunNotFoundError(id);
    return this.getRun(id) as AgentRun;
  }

  ensureChatThread(threadId = 'main', title = 'Copilot'): ChatThread {
    const existing = this.getChatThread(threadId);
    if (existing) return existing;
    const now = this.now();
    this.db
      .prepare(
        'INSERT OR IGNORE INTO chat_threads (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)'
      )
      .run(threadId, title, now, now);
    return this.getChatThread(threadId) as ChatThread;
  }

  getChatThread(threadId = 'main'): ChatThread | null {
    const row = this.db.prepare('SELECT * FROM chat_threads WHERE id = ?').get(threadId) as
      | ChatThreadRow
      | undefined;
    return row ? mapChatThread(row) : null;
  }

  listChatThreads(limit = 100): ChatThread[] {
    const bounded = Math.min(500, Math.max(1, Math.trunc(limit)));
    const rows = this.db
      .prepare(
        `SELECT * FROM chat_threads
         ORDER BY pinned DESC, updated_at DESC, rowid DESC
         LIMIT ?`
      )
      .all(bounded) as ChatThreadRow[];
    return rows.map(mapChatThread);
  }

  createChatThread(options: { id?: string; title?: string } = {}): ChatThread {
    const id = options.id ?? this.idFactory();
    if (this.getChatThread(id)) throw new AgentRunValidationError(`chat thread exists: ${id}`);
    const title = options.title?.trim().slice(0, 80) || nt('chat.newThread');
    const now = this.now();
    this.db
      .prepare(
        `INSERT INTO chat_threads (id, title, pinned, created_at, updated_at)
         VALUES (?, ?, 0, ?, ?)`
      )
      .run(id, title, now, now);
    return this.getChatThread(id) as ChatThread;
  }

  renameChatThread(threadId: string, title: string): ChatThread {
    const next = title.trim().slice(0, 80);
    if (!next) throw new AgentRunValidationError('chat thread title is required');
    const result = this.db
      .prepare('UPDATE chat_threads SET title = ? WHERE id = ?')
      .run(next, threadId);
    if (result.changes === 0)
      throw new AgentRunValidationError(`chat thread not found: ${threadId}`);
    return this.getChatThread(threadId) as ChatThread;
  }

  pinChatThread(threadId: string, pinned: boolean): ChatThread {
    const result = this.db
      .prepare('UPDATE chat_threads SET pinned = ? WHERE id = ?')
      .run(pinned ? 1 : 0, threadId);
    if (result.changes === 0)
      throw new AgentRunValidationError(`chat thread not found: ${threadId}`);
    return this.getChatThread(threadId) as ChatThread;
  }

  countChatMessages(threadId: string): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS count FROM chat_messages WHERE thread_id = ?')
      .get(threadId) as { count: number };
    return row.count;
  }

  deleteChatThread(threadId: string): boolean {
    return (
      this.db
        .prepare(
          `DELETE FROM chat_threads
           WHERE id = ?
             AND NOT EXISTS (
               SELECT 1 FROM automation_tasks
               WHERE automation_tasks.thread_id = chat_threads.id
                 AND automation_tasks.seed_key IS NOT NULL
             )`
        )
        .run(threadId).changes > 0
    );
  }

  appendChatMessage(input: AppendChatMessageInput): ChatMessage {
    const threadId = input.threadId ?? 'main';
    this.ensureChatThread(threadId);
    const role = ensureChatRole(input.role);
    const content = requireNonEmpty(input.content, 'chat message').slice(0, 100_000);
    const now = this.now();
    const id = this.idFactory();
    const turnId = input.turnId ?? null;

    const transaction = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO chat_messages (id, thread_id, role, content, turn_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(id, threadId, role, content, turnId, now);
      this.db.prepare('UPDATE chat_threads SET updated_at = ? WHERE id = ?').run(now, threadId);
      if (role === 'user') {
        const thread = this.getChatThread(threadId);
        if (thread && DEFAULT_CHAT_TITLES.has(thread.title)) {
          this.db
            .prepare('UPDATE chat_threads SET title = ? WHERE id = ?')
            .run(deriveChatTitle(content), threadId);
        }
      }
    });
    transaction();
    const row = this.db
      .prepare('SELECT * FROM chat_messages WHERE id = ?')
      .get(id) as ChatMessageRow;
    return mapChatMessage(row);
  }

  listChatMessages(
    threadId = 'main',
    options: { limit?: number; before?: number | null } = {}
  ): ChatMessage[] {
    const limit = Math.min(500, Math.max(1, Math.trunc(options.limit ?? 100)));
    const rows = this.db
      .prepare(
        `SELECT * FROM chat_messages
         WHERE thread_id = ? AND (? IS NULL OR created_at < ?)
         ORDER BY created_at DESC, rowid DESC
         LIMIT ?`
      )
      .all(threadId, options.before ?? null, options.before ?? null, limit) as ChatMessageRow[];
    return rows.reverse().map(mapChatMessage);
  }

  createChatTurn(input: CreateChatTurnInput): ChatTurn {
    const threadId = input.threadId ?? 'main';
    this.ensureChatThread(threadId);
    const status = input.status ?? 'queued';
    ensureChatTurnStatus(status);
    const message = this.db
      .prepare('SELECT * FROM chat_messages WHERE id = ? AND thread_id = ?')
      .get(input.userMessageId, threadId) as ChatMessageRow | undefined;
    if (!message || message.role !== 'user') {
      throw new AgentRunValidationError('chat turn requires a user message in the thread');
    }
    const now = this.now();
    const id = this.idFactory();
    this.db
      .prepare(
        `INSERT INTO chat_turns
           (id, thread_id, user_message_id, run_id, status, created_at, ended_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL)`
      )
      .run(id, threadId, input.userMessageId, input.runId ?? null, status, now);
    this.db.prepare('UPDATE chat_threads SET updated_at = ? WHERE id = ?').run(now, threadId);
    return mapChatTurn(
      this.db.prepare('SELECT * FROM chat_turns WHERE id = ?').get(id) as ChatTurnRow
    );
  }

  updateChatTurn(id: string, patch: UpdateChatTurnInput): ChatTurn {
    const current = this.db.prepare('SELECT * FROM chat_turns WHERE id = ?').get(id) as
      | ChatTurnRow
      | undefined;
    if (!current) throw new AgentRunValidationError(`chat turn not found: ${id}`);
    const status = patch.status === undefined ? current.status : ensureChatTurnStatus(patch.status);
    const endedAt =
      patch.endedAt === undefined
        ? status === 'completed' ||
          status === 'failed' ||
          status === 'stopped' ||
          status === 'answered'
          ? (current.ended_at ?? this.now())
          : current.ended_at
        : patch.endedAt;
    this.db
      .prepare('UPDATE chat_turns SET run_id = ?, status = ?, ended_at = ? WHERE id = ?')
      .run(patch.runId === undefined ? current.run_id : patch.runId, status, endedAt, id);
    this.db
      .prepare('UPDATE chat_threads SET updated_at = ? WHERE id = ?')
      .run(this.now(), current.thread_id);
    return mapChatTurn(
      this.db.prepare('SELECT * FROM chat_turns WHERE id = ?').get(id) as ChatTurnRow
    );
  }

  listChatTurns(threadId = 'main', limit = 50): ChatTurn[] {
    const bounded = Math.min(200, Math.max(1, Math.trunc(limit)));
    const rows = this.db
      .prepare(
        `SELECT * FROM chat_turns WHERE thread_id = ?
         ORDER BY created_at DESC, rowid DESC LIMIT ?`
      )
      .all(threadId, bounded) as ChatTurnRow[];
    return rows.reverse().map(mapChatTurn);
  }

  getChatTurn(id: string): ChatTurn | null {
    const row = this.db.prepare('SELECT * FROM chat_turns WHERE id = ?').get(id) as
      | ChatTurnRow
      | undefined;
    return row ? mapChatTurn(row) : null;
  }

  getChatTurnByRunId(runId: string): ChatTurn | null {
    const row = this.db
      .prepare('SELECT * FROM chat_turns WHERE run_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(runId) as ChatTurnRow | undefined;
    return row ? mapChatTurn(row) : null;
  }

  getChatSnapshot(
    options: { messageLimit?: number; turnLimit?: number; threadId?: string } = {}
  ): ChatSnapshot {
    const thread = this.getChatThread(options.threadId ?? 'main') ?? this.ensureChatThread();
    const messages = this.listChatMessages(thread.id, { limit: options.messageLimit ?? 100 });
    const turns = this.listChatTurns(thread.id, options.turnLimit ?? 50);
    const activeRun = this.getBlockingRun();
    const activeTurn = activeRun ? turns.find((turn) => turn.runId === activeRun.id) : undefined;
    const turnViews: ChatTurnView[] = turns.map((turn) => {
      const run = turn.runId ? this.getRun(turn.runId) : null;
      const tools: ChatToolCard[] = run
        ? this.listSteps(run.id, { limit: 200 }).map((step) => ({
            id: step.id,
            stepId: step.id,
            kind: step.kind,
            title: step.title,
            status: step.status,
            decision: step.decision,
            reason: step.reason,
            confidence: step.confidence,
            url: step.url,
            message: null,
            createdAt: step.startedAt,
            data: step.payload,
          }))
        : [];
      return { ...turn, run, tools };
    });
    return {
      thread,
      threads: this.listChatThreads(),
      messages,
      turns: turnViews,
      activeTurnId: activeTurn?.id ?? null,
    };
  }

  deleteRun(id: string): boolean {
    return this.db.prepare('DELETE FROM agent_runs WHERE id = ?').run(id).changes > 0;
  }

  close(): void {
    if (this.db.open) this.db.close();
  }
}
