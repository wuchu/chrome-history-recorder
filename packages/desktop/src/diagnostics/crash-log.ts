import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { redactText } from './redact';

const requireNative = createRequire(__filename);

export type CrashProcessRole = 'main' | 'backend' | 'renderer' | 'gpu' | 'utility';

export type CrashKind =
  | 'uncaughtException'
  | 'unhandledRejection'
  | 'backend-crash-report'
  | 'backend-exit-without-report'
  | 'render-process-gone'
  | 'child-process-gone';

export interface CrashRecord {
  ts: string;
  appVersion: string;
  electron: string;
  node: string;
  chrome: string;
  arch: string;
  profile: string;
  processRole: CrashProcessRole;
  kind: CrashKind;
  errorName?: string;
  message?: string;
  stack?: string;
  reason?: string;
  exitCode?: number;
  viewId?: string;
}

export interface CrashRecordInput {
  processRole: CrashProcessRole;
  kind: CrashKind;
  errorName?: string;
  message?: string;
  stack?: string;
  reason?: string;
  exitCode?: number;
  viewId?: string;
}

export interface CrashLogOptions {
  logsDir: string;
  retainDays?: number;
  maxFileBytes?: number;
  ringCapacity?: number;
  runtime?: () => Omit<CrashRecord, keyof CrashRecordInput | 'ts'>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function toLocalDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function defaultRuntime(): Omit<CrashRecord, keyof CrashRecordInput | 'ts'> {
  let appVersion = '';
  try {
    // Resolved lazily so unit tests can construct a logger without electron.
    const electron = requireNative('electron') as { app?: { getVersion?: () => string } };
    appVersion = electron?.app?.getVersion?.() ?? '';
  } catch {
    // Not running inside Electron (tests, standalone tooling).
  }
  return {
    appVersion,
    electron: process.versions.electron ?? '',
    node: process.versions.node ?? '',
    chrome: process.versions.chrome ?? '',
    arch: process.arch,
    profile: process.env.BMR_PROFILE ?? '',
  };
}

export class CrashLogger {
  private readonly logsDir: string;
  private readonly retainDays: number;
  private readonly maxFileBytes: number;
  private readonly ring: CrashRecord[] = [];
  private readonly ringCapacity: number;
  private readonly runtime: () => Omit<CrashRecord, keyof CrashRecordInput | 'ts'>;
  private queue: Promise<void> = Promise.resolve();
  private currentDay = '';
  private segment = 0;
  private segmentBytes = 0;
  private dirReady = false;

  constructor(options: CrashLogOptions) {
    this.logsDir = options.logsDir;
    this.retainDays = options.retainDays ?? 7;
    this.maxFileBytes = options.maxFileBytes ?? 5 * 1024 * 1024;
    this.ringCapacity = options.ringCapacity ?? 50;
    this.runtime = options.runtime ?? defaultRuntime;
  }

  record(input: CrashRecordInput, when: Date = new Date()): CrashRecord {
    const base = this.runtime();
    const record: CrashRecord = {
      ...base,
      ts: when.toISOString(),
      processRole: input.processRole,
      kind: input.kind,
      errorName: redactOptional(input.errorName),
      message: redactOptional(input.message),
      stack: redactOptional(input.stack),
      reason: redactOptional(input.reason),
      exitCode: input.exitCode,
      viewId: input.viewId,
    };
    this.ring.push(record);
    if (this.ring.length > this.ringCapacity) this.ring.shift();
    this.enqueueWrite(record, when);
    return record;
  }

  recent(count: number): CrashRecord[] {
    return this.ring.slice(-Math.max(0, count)).reverse();
  }

  fileFor(when: Date = new Date(), segment = this.segment): string {
    const suffix = segment > 0 ? `.${segment}` : '';
    return path.join(this.logsDir, `crash-${toLocalDay(when)}${suffix}.jsonl`);
  }

  flush(): Promise<void> {
    return this.queue;
  }

  private enqueueWrite(record: CrashRecord, when: Date): void {
    const line = `${JSON.stringify(record)}\n`;
    this.queue = this.queue
      .then(() => this.writeLine(line, when))
      .catch((error) => {
        // Never re-enter record() from a failed log write.
        console.error('[crash-log] write failed:', error);
      });
  }

  private async writeLine(line: string, when: Date): Promise<void> {
    const day = toLocalDay(when);
    if (day !== this.currentDay) {
      this.currentDay = day;
      this.segment = 0;
      this.segmentBytes = 0;
    }
    if (!this.dirReady) {
      await fs.promises.mkdir(this.logsDir, { recursive: true, mode: 0o700 });
      this.dirReady = true;
      if (this.segment === 0) {
        const stat = await fs.promises.stat(this.fileFor(when)).catch(() => null);
        if (stat) this.segmentBytes = stat.size;
      }
    }
    let file = this.fileFor(when);
    if (this.segmentBytes + Buffer.byteLength(line) > this.maxFileBytes) {
      this.segment += 1;
      this.segmentBytes = 0;
      file = this.fileFor(when);
    }
    await fs.promises.appendFile(file, line, 'utf8');
    this.segmentBytes += Buffer.byteLength(line);
    if (this.segment === 0) void this.pruneOldFiles(when);
  }

  private async pruneOldFiles(when: Date): Promise<void> {
    const cutoff = when.getTime() - this.retainDays * DAY_MS;
    const entries = await fs.promises.readdir(this.logsDir).catch(() => [] as string[]);
    for (const entry of entries) {
      const match = /^crash-(\d{4}-\d{2}-\d{2})(\.\d+)?\.jsonl$/.exec(entry);
      if (!match) continue;
      const fileDay = new Date(`${match[1]}T23:59:59`).getTime();
      if (fileDay < cutoff) {
        await fs.promises
          .rm(path.join(this.logsDir, entry), { force: true })
          .catch(() => undefined);
      }
    }
  }
}

function redactOptional(value: string | undefined): string | undefined {
  return value === undefined ? undefined : redactText(value);
}
