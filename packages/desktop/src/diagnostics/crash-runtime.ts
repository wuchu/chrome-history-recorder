import path from 'node:path';
import { CrashLogger, type CrashRecord, type CrashRecordInput } from './crash-log';

export const CRASH_LOGS_DIR_NAME = 'logs';
export const CRASH_LOG_FILE_PREFIX = 'crash-';

let logger: CrashLogger | null = null;
let logsDir = '';

export function initCrashLogger(userDataPath: string): CrashLogger {
  logsDir = path.join(userDataPath, CRASH_LOGS_DIR_NAME);
  logger = new CrashLogger({ logsDir });
  return logger;
}

export function getCrashLogsDir(): string {
  return logsDir;
}

export function recordCrash(input: CrashRecordInput): CrashRecord | null {
  if (!logger) {
    console.error('[crash] before logger init:', JSON.stringify(input));
    return null;
  }
  return logger.record(input);
}

export function recentCrashRecords(count: number): CrashRecord[] {
  return logger ? logger.recent(count) : [];
}
