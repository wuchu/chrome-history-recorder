/**
 * Backend crash reporting for the utility process.
 *
 * The desktop host owns the log files; the backend only reports structured
 * crash records to its parent (or stderr when run standalone) and exits so
 * the supervisor can restart it.
 */

export const BACKEND_CRASH_MARKER = 'trove.backend/crash';

export interface BackendCrashRecord {
  marker: typeof BACKEND_CRASH_MARKER;
  ts: number;
  processRole: 'backend';
  kind: 'uncaughtException' | 'unhandledRejection';
  errorName: string;
  message: string;
  stack?: string;
  pid: number;
  arch: string;
  node: string;
  electron: string;
  chrome: string;
  profile: string;
}

export interface BackendCrashReporterDeps {
  postMessage?: (message: unknown) => void;
  writeStderr: (line: string) => void;
  exit: (code: number) => void;
}

export function describeCrash(
  kind: BackendCrashRecord['kind'],
  error: unknown
): BackendCrashRecord {
  const err =
    error instanceof Error
      ? { errorName: error.name, message: error.message, stack: error.stack }
      : { errorName: typeof error, message: String(error) };
  return {
    marker: BACKEND_CRASH_MARKER,
    ts: Date.now(),
    processRole: 'backend',
    kind,
    ...err,
    pid: process.pid,
    arch: process.arch,
    node: process.versions.node ?? '',
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    profile: process.env.BMR_PROFILE ?? '',
  };
}

export function createBackendCrashReporter(deps: BackendCrashReporterDeps) {
  let reporting = false;

  const report = (kind: BackendCrashRecord['kind'], error: unknown): void => {
    const record = describeCrash(kind, error);
    if (reporting) return;
    reporting = true;
    try {
      if (deps.postMessage) {
        deps.postMessage({ type: 'crash', record });
      } else {
        deps.writeStderr(`${JSON.stringify({ type: 'crash', record })}\n`);
      }
    } catch {
      // Parent channel unavailable; fall back to a stderr line.
      try {
        deps.writeStderr(`${JSON.stringify({ type: 'crash', record })}\n`);
      } catch {
        // Last resort: exit and let the supervisor record the bare exit code.
      }
    }
    deps.exit(1);
  };

  const install = (): void => {
    process.on('uncaughtException', (error) => report('uncaughtException', error));
    process.on('unhandledRejection', (reason) => report('unhandledRejection', reason));
  };

  return { report, install };
}

export function parentPort(): { postMessage: (message: unknown) => void } | null {
  const port = (
    process as unknown as {
      parentPort?: { postMessage: (message: unknown) => void };
    }
  ).parentPort;
  return port ?? null;
}
