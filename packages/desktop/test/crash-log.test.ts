import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CrashLogger } from '../src/diagnostics/crash-log';
import type { CrashRecord } from '../src/diagnostics/crash-log';

const runtime = () => ({
  appVersion: '9.9.9',
  electron: '43.0.0',
  node: '22.0.0',
  chrome: '140.0.0',
  arch: 'arm64',
  profile: 'test',
});

let dir = '';

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crash-log-test-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function readRecords(file: string): CrashRecord[] {
  return fs
    .readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as CrashRecord);
}

describe('CrashLogger', () => {
  it('writes one JSONL record with the full field set', async () => {
    const logger = new CrashLogger({ logsDir: dir, runtime });
    logger.record({
      processRole: 'main',
      kind: 'unhandledRejection',
      errorName: 'TypeError',
      message: 'boom',
      stack: 'TypeError: boom\n at main.ts:1:1',
    });
    await logger.flush();

    const localDay = (() => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')}`;
    })();
    const file = path.join(dir, `crash-${localDay}.jsonl`);
    expect(fs.existsSync(file)).toBe(true);
    const [record] = readRecords(file);
    expect(record).toMatchObject({
      appVersion: '9.9.9',
      electron: '43.0.0',
      node: '22.0.0',
      chrome: '140.0.0',
      arch: 'arm64',
      profile: 'test',
      processRole: 'main',
      kind: 'unhandledRejection',
      errorName: 'TypeError',
      message: 'boom',
    });
    expect(record.ts).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('redacts credential-like values before writing', async () => {
    const logger = new CrashLogger({ logsDir: dir, runtime });
    logger.record({
      processRole: 'backend',
      kind: 'uncaughtException',
      message: 'failed with api_key=SECRET123 and Set-Cookie: sid=abc123',
      stack: 'Error\n at x (https://example.com/a?token=TOPSECRET)',
    });
    await logger.flush();

    const raw = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
    const text = raw.join('');
    expect(text).toContain('[redacted]');
    expect(text).not.toContain('SECRET123');
    expect(text).not.toContain('abc123');
    expect(text).not.toContain('TOPSECRET');
  });

  it('rolls over to a numbered segment at the size cap', async () => {
    const logger = new CrashLogger({ logsDir: dir, runtime, maxFileBytes: 120 });
    for (let i = 0; i < 10; i += 1) {
      logger.record({ processRole: 'main', kind: 'uncaughtException', message: `err ${i}` });
    }
    await logger.flush();

    const files = fs.readdirSync(dir).sort();
    expect(files.length).toBeGreaterThan(1);
    expect(files.some((f) => /\.\d+\.jsonl$/.test(f))).toBe(true);
    const all = files.flatMap((f) => readRecords(path.join(dir, f)));
    expect(all).toHaveLength(10);
  });

  it('prunes crash files older than the retention window', async () => {
    const oldDay = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const label = `${oldDay.getFullYear()}-${String(oldDay.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(oldDay.getDate()).padStart(2, '0')}`;
    fs.writeFileSync(path.join(dir, `crash-${label}.jsonl`), '{}\n');
    fs.writeFileSync(path.join(dir, 'window-state.json'), '{}');

    const logger = new CrashLogger({ logsDir: dir, runtime, retainDays: 7 });
    logger.record({ processRole: 'main', kind: 'uncaughtException', message: 'now' });
    await logger.flush();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(fs.existsSync(path.join(dir, `crash-${label}.jsonl`))).toBe(false);
    expect(fs.existsSync(path.join(dir, 'window-state.json'))).toBe(true);
  });

  it('keeps a newest-first bounded ring for the diagnostics panel', () => {
    const logger = new CrashLogger({ logsDir: dir, runtime, ringCapacity: 3 });
    for (let i = 0; i < 5; i += 1) {
      logger.record({ processRole: 'main', kind: 'uncaughtException', message: `e${i}` });
    }
    const recent = logger.recent(10);
    expect(recent.map((r) => r.message)).toEqual(['e4', 'e3', 'e2']);
  });
});
