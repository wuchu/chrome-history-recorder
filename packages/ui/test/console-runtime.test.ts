import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DesktopApi } from '../src/bridge/types';
import {
  deleteTag,
  getConfig,
  getMediaStorageInfo,
  listFiles,
  setMediaStoragePath,
} from '../src/console/runtime';
import { readJson, readLocal, writeJson, writeLocal } from '../src/console/preferences';
import { isThemeMode, normalizeThemeMode, resolveIsDark } from '../src/console/theme-mode';

type BridgeCall = { method: string; params?: Record<string, unknown> };

function installBridge(
  responses: Record<string, unknown> | ((call: BridgeCall) => unknown)
): BridgeCall[] {
  const calls: BridgeCall[] = [];
  const desktop = {
    backendRequest: (method: string, params?: Record<string, unknown>) => {
      calls.push({ method, params });
      const value =
        typeof responses === 'function' ? responses({ method, params }) : responses[method];
      return Promise.resolve({ ok: true, result: { success: true, data: value } });
    },
    backendGetInfo: () => Promise.resolve({ httpBaseUrl: 'http://localhost:18766', wsUrl: '' }),
    backendGetState: () => Promise.resolve({ status: 'running', restart: 0 }),
    onBackendEvent: () => () => undefined,
  } as unknown as DesktopApi;
  (globalThis as { desktop?: DesktopApi }).desktop = desktop;
  return calls;
}

afterEach(() => {
  delete (globalThis as { desktop?: DesktopApi }).desktop;
});

describe('console runtime adapter', () => {
  it('unwraps backend envelopes', async () => {
    installBridge({ getConfig: { ollamaEndpoint: 'http://ollama:11434', language: 'zh-CN' } });
    await expect(getConfig()).resolves.toMatchObject({ ollamaEndpoint: 'http://ollama:11434' });
  });

  it('sends listFiles query as flat params', async () => {
    const calls = installBridge({ listFiles: { items: [], total: 0, hasMore: false } });
    await listFiles({ limit: 20, status: 'active' });
    expect(calls[0]).toEqual({ method: 'listFiles', params: { limit: 20, status: 'active' } });
  });

  it('reads and updates the media storage root', async () => {
    installBridge(({ method }) =>
      method === 'getMediaStorageInfo'
        ? {
            path: '/Volumes/NAS/media',
            defaultPath: '/workspace/blobs',
            custom: true,
            available: true,
          }
        : { success: true, mediaStoragePath: '/Volumes/NAS/media', restartRequired: true }
    );
    await expect(getMediaStorageInfo()).resolves.toMatchObject({
      path: '/Volumes/NAS/media',
      custom: true,
    });
    await expect(setMediaStoragePath('/Volumes/NAS/media')).resolves.toMatchObject({
      success: true,
      restartRequired: true,
    });
  });

  it('normalizes tag mutation results', async () => {
    installBridge({ deleteTag: { success: true } });
    await expect(deleteTag(4)).resolves.toBe(true);
  });

  it('rejects when the backend is unavailable', async () => {
    (globalThis as { desktop?: DesktopApi }).desktop = {
      backendRequest: () => Promise.resolve({ ok: false, error: 'backend-unavailable' }),
    } as unknown as DesktopApi;
    await expect(getConfig()).rejects.toThrow('backend-unavailable');
  });
});

describe('console preference helpers', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
    };
  });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('round-trips strings and JSON', () => {
    expect(writeLocal('a', '1')).toBe(true);
    expect(readLocal('a')).toBe('1');
    expect(writeJson('b', { value: 2 })).toBe(true);
    expect(readJson('b', {})).toEqual({ value: 2 });
    expect(readJson('missing', { fallback: true })).toEqual({ fallback: true });
  });

  it('fails safely when storage is unavailable', () => {
    delete (globalThis as { window?: unknown }).window;
    expect(readLocal('a')).toBeNull();
    expect(writeLocal('a', '1')).toBe(false);
  });
});

describe('console theme resolution', () => {
  it('validates theme modes', () => {
    expect(isThemeMode('system')).toBe(true);
    expect(isThemeMode('light')).toBe(true);
    expect(isThemeMode('dark')).toBe(true);
    expect(isThemeMode('auto')).toBe(false);
    expect(isThemeMode('sepia')).toBe(false);
  });

  it('migrates the legacy auto value to system', () => {
    expect(normalizeThemeMode('auto')).toBe('system');
    expect(normalizeThemeMode('light')).toBe('light');
    expect(normalizeThemeMode('unknown')).toBeNull();
  });

  it('resolves system against the OS preference', () => {
    expect(resolveIsDark('system', true)).toBe(true);
    expect(resolveIsDark('system', false)).toBe(false);
    expect(resolveIsDark('dark', false)).toBe(true);
    expect(resolveIsDark('light', true)).toBe(false);
  });
});
