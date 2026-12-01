import { describe, expect, it } from 'vitest';
import type { BackendRequestResult, BackendState } from '../src/backend/types';
import { routeOptionsMessage, type OptionsBackend } from '../src/options/message-router';

function makeBackend(
  overrides: Partial<Record<string, BackendRequestResult>> = {}
): OptionsBackend & { requests: Array<{ method: string; params: Record<string, unknown> }> } {
  const requests: Array<{ method: string; params: Record<string, unknown> }> = [];
  const state: BackendState = {
    status: 'running',
    wsUrl: 'ws://localhost:18765',
    httpBaseUrl: 'http://localhost:18766',
    workspacePath: '/tmp/workspace',
    restarts: 0,
  };

  return {
    requests,
    getState: async () => state,
    request: async (method, params) => {
      requests.push({ method, params });
      if (overrides[method]) return overrides[method];

      switch (method) {
        case 'checkOllamaHealth':
          return { success: true, data: { available: true } };
        case 'getQueueStatus':
          return { success: true, data: { pending: 2, processing: 1 } };
        case 'getSchedulerStatus':
          return { success: true, data: { running: true } };
        case 'getStats':
          return { success: true, data: { totalFiles: 3 } };
        default:
          return { success: true, data: { method, params } };
      }
    },
  };
}

describe('routeOptionsMessage', () => {
  it('reports connection and Ollama status', async () => {
    const backend = makeBackend();
    const result = (await routeOptionsMessage({ type: 'get-status' }, backend)) as {
      vfsConnected: boolean;
      ollamaAvailable: boolean;
    };

    expect(result).toEqual({ vfsConnected: true, ollamaAvailable: true });
    expect(backend.requests.map((request) => request.method)).toContain('checkOllamaHealth');
  });

  it('unwraps listFiles queries', async () => {
    const backend = makeBackend();
    const result = (await routeOptionsMessage(
      { type: 'listFiles', query: { limit: 10, status: 'active' } },
      backend
    )) as { success: boolean; data: unknown };

    expect(backend.requests[0]).toEqual({
      method: 'listFiles',
      params: { limit: 10, status: 'active' },
    });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      method: 'listFiles',
      params: { limit: 10, status: 'active' },
    });
  });

  it('maps generic methods and strips the message type', async () => {
    const backend = makeBackend();
    await routeOptionsMessage({ type: 'trashFile', hash: 'abc' }, backend);

    expect(backend.requests[0]).toEqual({ method: 'trashFile', params: { hash: 'abc' } });
  });

  it('merges scheduler status into getQueueStatus', async () => {
    const backend = makeBackend();
    const result = (await routeOptionsMessage({ type: 'getQueueStatus' }, backend)) as {
      data: { pending: number; scheduler: { running: boolean } };
      scheduler: { running: boolean };
    };

    expect(result.data.pending).toBe(2);
    expect(result.data.scheduler).toEqual({ running: true });
    expect(result.scheduler).toEqual({ running: true });
  });

  it('maps health, stats, thumbnail, and classification aliases', async () => {
    const backend = makeBackend();

    const health = (await routeOptionsMessage({ type: 'checkOllamaHealth' }, backend)) as {
      available: boolean;
    };
    expect(health.available).toBe(true);

    await routeOptionsMessage({ type: 'getMediaStats' }, backend);
    expect(backend.requests.at(-1)).toEqual({ method: 'getStats', params: {} });

    const thumbnail = (await routeOptionsMessage(
      { type: 'getThumbnailUrl', hash: 'abc', size: 'large' },
      backend
    )) as { data: { url: string } };
    expect(thumbnail.data.url).toBe('http://localhost:18766/files/abc/thumbnail?size=large');

    await routeOptionsMessage({ type: 'requeueClassification', hash: 'abc' }, backend);
    expect(backend.requests.at(-1)).toEqual({
      method: 'requeueTask',
      params: { taskType: 'classify', hash: 'abc' },
    });
  });

  it('returns the backend error envelope', async () => {
    const backend = makeBackend({
      listFiles: { success: false, error: 'boom' },
    });
    const result = (await routeOptionsMessage(
      { type: 'listFiles', query: { limit: 1 } },
      backend
    )) as { success: boolean; error: string };

    expect(result.success).toBe(false);
    expect(result.error).toBe('boom');
  });
});
