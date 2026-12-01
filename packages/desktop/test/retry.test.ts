import { describe, expect, it } from 'vitest';
import { isAbortError, isTransientNavigationError } from '../src/agent/errors';
import { PageFailureTracker, retryWithBackoff } from '../src/agent/retry';

describe('retryWithBackoff', () => {
  it('retries until success', async () => {
    let attempts = 0;
    const sleeps: number[] = [];
    const result = await retryWithBackoff(
      async (attempt) => {
        attempts = attempt;
        if (attempt < 3) throw new Error('ERR_TIMED_OUT');
        return 'ok';
      },
      {
        attempts: 3,
        baseDelayMs: 100,
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      }
    );

    expect(result).toBe('ok');
    expect(attempts).toBe(3);
    expect(sleeps).toEqual([100, 200]);
  });

  it('does not retry non-retryable errors', async () => {
    let attempts = 0;
    await expect(
      retryWithBackoff(
        async () => {
          attempts += 1;
          throw new Error('policy');
        },
        { attempts: 3, isRetryable: () => false }
      )
    ).rejects.toThrow('policy');
    expect(attempts).toBe(1);
  });

  it('stops after the attempt budget', async () => {
    let attempts = 0;
    await expect(
      retryWithBackoff(
        async () => {
          attempts += 1;
          throw new Error('ERR_CONNECTION_RESET');
        },
        { attempts: 2, baseDelayMs: 0, isRetryable: isTransientNavigationError }
      )
    ).rejects.toThrow('ERR_CONNECTION_RESET');
    expect(attempts).toBe(2);
  });

  it('stops on abort', async () => {
    const controller = new AbortController();
    controller.abort();
    let attempts = 0;
    await expect(
      retryWithBackoff(
        async () => {
          attempts += 1;
          return 'ok';
        },
        { attempts: 2, signal: controller.signal }
      )
    ).rejects.toThrow(/paused|stopped/);
    expect(attempts).toBe(0);
  });
});

describe('navigation error classification', () => {
  it('treats aborts as non-transient', () => {
    expect(isAbortError(new Error('Run paused or stopped'))).toBe(true);
    expect(isAbortError(new Error('net::ERR_ABORTED'))).toBe(true);
    expect(isAbortError(new Error('net::ERR_TIMED_OUT'))).toBe(false);
  });

  it('classifies common network failures as transient', () => {
    expect(isTransientNavigationError(new Error('net::ERR_TIMED_OUT'))).toBe(true);
    expect(isTransientNavigationError(new Error('net::ERR_CONNECTION_REFUSED'))).toBe(true);
    expect(isTransientNavigationError(new Error('Navigation timed out after 30000 ms'))).toBe(true);
    expect(isTransientNavigationError(new Error('net::ERR_INVALID_URL'))).toBe(false);
    expect(isTransientNavigationError(new Error('net::ERR_ABORTED'))).toBe(false);
  });
});

describe('PageFailureTracker', () => {
  it('counts, clears, and resets per run and URL', () => {
    const tracker = new PageFailureTracker({ maxFailures: 3 });
    expect(tracker.recordPageFailure('run-1', 'https://example.com/')).toBe(1);
    expect(tracker.recordPageFailure('run-1', 'https://example.com/')).toBe(2);
    expect(tracker.getPageFailures('run-1', 'https://example.com/')).toBe(2);
    expect(tracker.getPageFailures('run-2', 'https://example.com/')).toBe(0);

    tracker.clearPageFailures('run-1', 'https://example.com/');
    expect(tracker.getPageFailures('run-1', 'https://example.com/')).toBe(0);
    expect(tracker.recordPageFailure('run-1', 'https://example.com/')).toBe(1);

    tracker.resetRun('run-1');
    expect(tracker.getPageFailures('run-1', 'https://example.com/')).toBe(0);
  });
});
