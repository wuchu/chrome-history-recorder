export const BACKEND_CRASH_MARKER = 'trove.backend/crash';

export interface BackendCrashRecord {
  ts: number;
  kind: string;
  errorName: string;
  message: string;
  stack?: string;
  pid?: number;
}

/**
 * Runtime-validated intake of the backend utility process's crash payload.
 * The child is a semi-trusted boundary, so anything unexpected is dropped.
 */
export function parseBackendCrashMessage(message: unknown): BackendCrashRecord | null {
  if (!message || typeof message !== 'object') return null;
  const candidate = message as { type?: unknown; record?: unknown };
  if (candidate.type !== 'crash' || !candidate.record || typeof candidate.record !== 'object') {
    return null;
  }
  const record = candidate.record as Record<string, unknown>;
  if (record.marker !== BACKEND_CRASH_MARKER || typeof record.ts !== 'number') return null;
  if (typeof record.message !== 'string' || typeof record.errorName !== 'string') return null;
  return {
    ts: record.ts,
    kind: typeof record.kind === 'string' ? record.kind : 'uncaughtException',
    errorName: record.errorName,
    message: record.message,
    stack: typeof record.stack === 'string' ? record.stack : undefined,
    pid: typeof record.pid === 'number' ? record.pid : undefined,
  };
}
