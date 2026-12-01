import { isAbortError } from './errors';

export interface RetryOptions {
  attempts: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  signal?: AbortSignal;
  isRetryable?: (error: unknown) => boolean;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(new Error('Run paused or stopped'));
  return new Promise((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new Error('Run paused or stopped'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function retryWithBackoff<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions
): Promise<T> {
  const attempts = Math.max(1, Math.floor(options.attempts));
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if (options.signal?.aborted) throw new Error('Run paused or stopped');
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;
      if (isAbortError(error) || options.signal?.aborted) throw error;
      if (attempt >= attempts) break;
      if (options.isRetryable && !options.isRetryable(error)) throw error;

      const delay = Math.min(
        options.maxDelayMs ?? 2000,
        (options.baseDelayMs ?? 250) * 2 ** (attempt - 1)
      );
      await (options.sleep ?? defaultSleep)(delay, options.signal);
    }
  }

  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export interface PageFailureTrackerOptions {
  maxFailures?: number;
}

/**
 * Counts failed attempts per run and normalized page URL. Reaching the limit is
 * a terminal condition; the caller raises AgentTerminalError.
 */
export class PageFailureTracker {
  readonly maxFailures: number;
  private readonly failures = new Map<string, Map<string, number>>();

  constructor(options: PageFailureTrackerOptions = {}) {
    this.maxFailures = Math.min(10, Math.max(1, options.maxFailures ?? 3));
  }

  recordPageFailure(runId: string, url: string): number {
    let pages = this.failures.get(runId);
    if (!pages) {
      pages = new Map();
      this.failures.set(runId, pages);
    }
    const count = (pages.get(url) ?? 0) + 1;
    pages.set(url, count);
    return count;
  }

  clearPageFailures(runId: string, url: string): void {
    this.failures.get(runId)?.delete(url);
  }

  getPageFailures(runId: string, url: string): number {
    return this.failures.get(runId)?.get(url) ?? 0;
  }

  resetRun(runId: string): void {
    this.failures.delete(runId);
  }
}
