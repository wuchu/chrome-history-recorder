import type { AgentProfile } from '../session/profiles';

export const AGENT_RUN_STATUSES = [
  'queued',
  'running',
  'paused',
  'waiting_for_user',
  'interrupted',
  'completed',
  'failed',
  'stopped',
] as const;

export type AgentRunStatus = (typeof AGENT_RUN_STATUSES)[number];

export const ACTIVE_AGENT_RUN_STATUSES = [
  'queued',
  'running',
  'paused',
  'waiting_for_user',
  'interrupted',
] as const;

export type ActiveAgentRunStatus = (typeof ACTIVE_AGENT_RUN_STATUSES)[number];

export const BLOCKING_AGENT_RUN_STATUSES = ['queued', 'running', 'waiting_for_user'] as const;

export type BlockingAgentRunStatus = (typeof BLOCKING_AGENT_RUN_STATUSES)[number];

export type AgentRunLimit = 'step' | 'duration';

export const TERMINAL_AGENT_RUN_STATUSES = ['completed', 'failed', 'stopped'] as const;

export type TerminalAgentRunStatus = (typeof TERMINAL_AGENT_RUN_STATUSES)[number];

export const AGENT_STEP_KINDS = [
  'plan',
  'navigate',
  'observe',
  'decide',
  'capture',
  'wait',
  'takeover',
  'system',
] as const;

export type AgentStepKind = (typeof AGENT_STEP_KINDS)[number];

export const AGENT_STEP_STATUSES = [
  'started',
  'completed',
  'failed',
  'skipped',
  'interrupted',
] as const;

export type AgentStepStatus = (typeof AGENT_STEP_STATUSES)[number];

export const AGENT_DECISIONS = ['save', 'skip', 'continue', 'stop'] as const;

export type AgentDecision = (typeof AGENT_DECISIONS)[number];

export const DEFAULT_MAX_STEPS = 200;
export const DEFAULT_MAX_DURATION_MS = 60 * 60 * 1000;
export const MAX_LIST_LIMIT = 200;

/**
 * Allowed run transitions. Terminal runs are immutable; a queued run may fail
 * before it starts; an interrupted run resumes only on an explicit user action.
 */
export const AGENT_RUN_TRANSITIONS: Record<AgentRunStatus, readonly AgentRunStatus[]> = {
  queued: ['running', 'stopped', 'failed'],
  running: ['paused', 'waiting_for_user', 'interrupted', 'completed', 'failed', 'stopped'],
  paused: ['running', 'stopped', 'failed'],
  waiting_for_user: ['running', 'paused', 'stopped', 'failed'],
  interrupted: ['running', 'stopped', 'failed'],
  completed: [],
  failed: [],
  stopped: [],
};

export function isAgentRunStatus(value: unknown): value is AgentRunStatus {
  return typeof value === 'string' && (AGENT_RUN_STATUSES as readonly string[]).includes(value);
}

export function isTerminalRunStatus(status: AgentRunStatus): status is TerminalAgentRunStatus {
  return (TERMINAL_AGENT_RUN_STATUSES as readonly string[]).includes(status);
}

export function isActiveRunStatus(status: AgentRunStatus): status is ActiveAgentRunStatus {
  return (ACTIVE_AGENT_RUN_STATUSES as readonly string[]).includes(status);
}

/**
 * Active time excludes pauses and the time the app was not running.
 */
export function agentRunElapsedMs(run: AgentRun, now: number = Date.now()): number {
  const currentInterval = run.activeSince === null ? 0 : Math.max(0, now - run.activeSince);
  return Math.max(0, run.activeMs + currentInterval);
}

export function isAgentStepKind(value: unknown): value is AgentStepKind {
  return typeof value === 'string' && (AGENT_STEP_KINDS as readonly string[]).includes(value);
}

export function isAgentStepStatus(value: unknown): value is AgentStepStatus {
  return typeof value === 'string' && (AGENT_STEP_STATUSES as readonly string[]).includes(value);
}

export function isAgentDecision(value: unknown): value is AgentDecision {
  return typeof value === 'string' && (AGENT_DECISIONS as readonly string[]).includes(value);
}

export interface AgentRunLimits {
  maxSteps: number;
  maxDurationMs: number;
}

export interface AgentRun {
  id: string;
  goal: string;
  targetUrl: string | null;
  profile: AgentProfile;
  status: AgentRunStatus;
  statusReason: string | null;
  createdAt: number;
  updatedAt: number;
  startedAt: number | null;
  endedAt: number | null;
  currentStepId: string | null;
  stepCount: number;
  savedCount: number;
  skippedCount: number;
  failedCount: number;
  activeMs: number;
  activeSince: number | null;
  limits: AgentRunLimits;
  terminalReason: string | null;
  lastError: string | null;
  piSessionFile: string | null;
  metadata: Record<string, unknown> | null;
}

export interface AgentStep {
  id: string;
  runId: string;
  seq: number;
  kind: AgentStepKind;
  status: AgentStepStatus;
  title: string;
  url: string | null;
  candidateId: string | null;
  decision: AgentDecision | null;
  reason: string | null;
  confidence: number | null;
  startedAt: number;
  endedAt: number | null;
  payload: unknown;
}

export interface AgentRunEventRecord {
  id: string;
  runId: string;
  seq: number;
  type: string;
  stepId: string | null;
  message: string | null;
  data: unknown;
  createdAt: number;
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

export interface AppendAgentRunEventInput {
  runId: string;
  type: string;
  stepId?: string | null;
  message?: string | null;
  data?: unknown;
}

export interface CreateAgentRunInput {
  goal: string;
  targetUrl?: string | null;
  profile?: AgentProfile;
  status?: AgentRunStatus;
  statusReason?: string | null;
  limits?: Partial<AgentRunLimits>;
  metadata?: Record<string, unknown> | null;
  piSessionFile?: string | null;
}

export interface CreateAgentStepInput {
  runId: string;
  kind: AgentStepKind;
  title: string;
  status?: AgentStepStatus;
  url?: string | null;
  candidateId?: string | null;
  decision?: AgentDecision | null;
  reason?: string | null;
  confidence?: number | null;
  payload?: unknown;
}

export interface UpdateAgentStepInput {
  status?: AgentStepStatus;
  title?: string;
  url?: string | null;
  candidateId?: string | null;
  decision?: AgentDecision | null;
  reason?: string | null;
  confidence?: number | null;
  payload?: unknown;
}

export interface AgentRunCounts {
  savedCount?: number;
  skippedCount?: number;
  failedCount?: number;
}

export interface RunTransitionOptions {
  /** Human-readable reason for pausing, waiting, interrupting, or terminating. */
  reason?: string | null;
  /** Error text for a failed run. */
  error?: string | null;
  currentStepId?: string | null;
}

export interface ListAgentRunsOptions {
  status?: AgentRunStatus | readonly AgentRunStatus[];
  limit?: number;
  offset?: number;
}
