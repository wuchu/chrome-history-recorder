export const AUTOMATION_NAME_MAX = 80;
export const AUTOMATION_PROMPT_MAX = 8000;
export const AUTOMATION_INTERVAL_MIN = 1;
export const AUTOMATION_INTERVAL_MAX = 1440;
export const AUTOMATION_DAILY_TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const AUTOMATION_EVENT_NAME = 'file:captured';
export const AUTOMATION_BATCH_LIMIT = 50;
export const AUTOMATION_EVENT_DEBOUNCE_MS = 10_000;
export const AUTOMATION_PENDING_TTL_MS = 30 * 60_000;
export const AUTOMATION_TICK_MS = 30_000;
export const AUTOMATION_TOOL_POLICY = 'workspace-readonly';

export const AUTOMATION_SEED_KEYS = ['classify', 'rename'] as const;
export type AutomationSeedKey = (typeof AUTOMATION_SEED_KEYS)[number];

export function isAutomationSeedKey(value: unknown): value is AutomationSeedKey {
  return typeof value === 'string' && (AUTOMATION_SEED_KEYS as readonly string[]).includes(value);
}

export type AutomationToolPolicy = typeof AUTOMATION_TOOL_POLICY;

export interface AutomationIntervalTrigger {
  kind: 'interval';
  minutes: number;
}

export interface AutomationDailyTrigger {
  kind: 'daily';
  /** Local wall-clock time in HH:mm. */
  time: string;
}

export interface AutomationEventTrigger {
  kind: 'event';
  event: typeof AUTOMATION_EVENT_NAME;
}

export type AutomationTrigger =
  | AutomationIntervalTrigger
  | AutomationDailyTrigger
  | AutomationEventTrigger;

export type AutomationScheduleTrigger = AutomationIntervalTrigger | AutomationDailyTrigger;

export interface AutomationTask {
  id: string;
  threadId: string;
  name: string;
  prompt: string;
  providerId: string;
  modelId: string;
  triggers: AutomationTrigger[];
  enabled: boolean;
  toolPolicy: AutomationToolPolicy;
  seedKey: AutomationSeedKey | null;
  createdAt: number;
  updatedAt: number;
  nextRunAt: number | null;
}

export interface AutomationTaskInput {
  name: string;
  prompt: string;
  providerId: string;
  modelId: string;
  triggers: AutomationTrigger[];
  enabled?: boolean;
  seedKey?: AutomationSeedKey;
}

export interface AutomationTaskPatch {
  name?: string;
  prompt?: string;
  providerId?: string;
  modelId?: string;
  triggers?: AutomationTrigger[];
  enabled?: boolean;
}

export interface CapturedFileTrigger {
  hash: string;
  mimeType: string | null;
  size: number | null;
  sourceDomain: string | null;
  capturedAt: string | null;
}

export interface CapturedTriggerContext {
  event: typeof AUTOMATION_EVENT_NAME;
  total: number;
  files: CapturedFileTrigger[];
}

export type AutomationTriggerKind = 'manual' | 'schedule' | 'event';

export type AutomationRunReason =
  | 'ok'
  | 'not-found'
  | 'disabled'
  | 'already-running'
  | 'provider-unavailable'
  | 'busy'
  | 'skipped';

export interface AutomationRunOutcome {
  ok: boolean;
  reason: AutomationRunReason;
  error?: string;
  threadId?: string;
  turnId?: string;
}

export interface AutomationLastRun {
  status: string;
  at: number | null;
}

export interface AutomationTaskView extends AutomationTask {
  providerName: string;
  modelName: string;
  lastRun: AutomationLastRun | null;
}

export function isAutomationTrigger(value: unknown): value is AutomationTrigger {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if (record.kind === 'interval') {
    return (
      typeof record.minutes === 'number' &&
      Number.isInteger(record.minutes) &&
      record.minutes >= AUTOMATION_INTERVAL_MIN &&
      record.minutes <= AUTOMATION_INTERVAL_MAX
    );
  }
  if (record.kind === 'daily') {
    return typeof record.time === 'string' && AUTOMATION_DAILY_TIME_PATTERN.test(record.time);
  }
  if (record.kind === 'event') {
    return record.event === AUTOMATION_EVENT_NAME;
  }
  return false;
}

export function isScheduleTrigger(
  trigger: AutomationTrigger
): trigger is AutomationScheduleTrigger {
  return trigger.kind === 'interval' || trigger.kind === 'daily';
}
