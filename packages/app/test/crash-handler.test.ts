import { describe, expect, it, vi } from 'vitest';
import {
  BACKEND_CRASH_MARKER,
  createBackendCrashReporter,
  describeCrash,
} from '../src/crash-reporter';

describe('createBackendCrashReporter', () => {
  it('posts a structured crash record and exits', () => {
    const postMessage = vi.fn();
    const exit = vi.fn();
    const reporter = createBackendCrashReporter({
      postMessage,
      writeStderr: vi.fn(),
      exit,
    });

    reporter.report('unhandledRejection', new Error('db exploded'));

    expect(postMessage).toHaveBeenCalledTimes(1);
    const payload = postMessage.mock.calls[0][0] as {
      type: string;
      record: Record<string, unknown>;
    };
    expect(payload.type).toBe('crash');
    expect(payload.record).toMatchObject({
      marker: BACKEND_CRASH_MARKER,
      processRole: 'backend',
      kind: 'unhandledRejection',
      errorName: 'Error',
      message: 'db exploded',
    });
    expect(typeof payload.record.ts).toBe('number');
    expect(typeof payload.record.stack).toBe('string');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('falls back to a single stderr JSON line when standalone', () => {
    const writeStderr = vi.fn();
    const reporter = createBackendCrashReporter({ writeStderr, exit: vi.fn() });

    reporter.report('uncaughtException', new Error('no parent'));

    expect(writeStderr).toHaveBeenCalledTimes(1);
    const line = writeStderr.mock.calls[0][0] as string;
    expect(line.endsWith('\n')).toBe(true);
    const parsed = JSON.parse(line) as { type: string; record: { message: string } };
    expect(parsed.type).toBe('crash');
    expect(parsed.record.message).toBe('no parent');
  });

  it('reports only once even if handlers re-enter', () => {
    const exit = vi.fn();
    const postMessage = vi.fn();
    const reporter = createBackendCrashReporter({
      postMessage,
      writeStderr: vi.fn(),
      exit,
    });

    reporter.report('uncaughtException', new Error('first'));
    reporter.report('unhandledRejection', new Error('second'));

    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('uses stderr when postMessage itself throws', () => {
    const writeStderr = vi.fn();
    const reporter = createBackendCrashReporter({
      postMessage: () => {
        throw new Error('channel closed');
      },
      writeStderr,
      exit: vi.fn(),
    });

    reporter.report('uncaughtException', new Error('late parent'));

    expect(writeStderr).toHaveBeenCalledTimes(1);
    expect(JSON.parse(writeStderr.mock.calls[0][0] as string).record.message).toBe('late parent');
  });
});

describe('describeCrash', () => {
  it('normalizes non-Error rejection values', () => {
    const record = describeCrash('unhandledRejection', 'string reason');
    expect(record.errorName).toBe('string');
    expect(record.message).toBe('string reason');
    expect(record.stack).toBeUndefined();
  });
});
