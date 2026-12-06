/**
 * App RPC handler tests after retiring the classify/rename scheduler.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { OllamaClient } from 'ai';
import {
  BlobStorage,
  SQLiteDatabase,
  ThumbnailStorage,
  VFSAPI,
  ensureWorkspace,
} from '../../vfs/src/lib';
import { ConfigStore } from '../src/config-store';
import { EventBus } from '../src/event-bus';
import { createAppExternalHandler } from '../src/handlers';
import type { WorkspaceInfo, WorkspaceUpdateResult } from '../src/workspace-config';

function createFakeAi(): OllamaClient {
  return {
    isAvailable: () => true,
    listModels: async () => [],
    checkHealth: async () => true,
    classifyTagsByHash: async () => ({
      tags: ['cat'],
      aliases: {},
      confidence: 0.9,
      model: 'fake-model',
    }),
    renameByHash: async () => ({ suggestedName: 'cute_cat', model: 'fake-model' }),
  } as unknown as OllamaClient;
}

describe('App handlers', () => {
  let workspacePath: string;
  let db: SQLiteDatabase;
  let api: VFSAPI;
  let store: ConfigStore;
  let events: EventBus;
  let handler: ReturnType<typeof createAppExternalHandler>;

  beforeEach(() => {
    workspacePath = fs.mkdtempSync(path.join(os.tmpdir(), 'app-handlers-'));
    ensureWorkspace(workspacePath);
    db = new SQLiteDatabase(workspacePath);
    api = new VFSAPI(
      db,
      new BlobStorage(workspacePath),
      new ThumbnailStorage(workspacePath),
      workspacePath
    );
    store = new ConfigStore(workspacePath);
    store.load();
    events = new EventBus();

    handler = createAppExternalHandler({
      api,
      ai: createFakeAi(),
      store,
      events,
      workspacePath,
      workspace: {
        getInfo: () =>
          ({
            path: workspacePath,
            defaultPath: workspacePath,
            source: 'default',
          }) as WorkspaceInfo,
        setPath: () => ({ pendingPath: workspacePath }) as WorkspaceUpdateResult,
      },
    });
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      // Ignore cleanup errors.
    }
    fs.rmSync(workspacePath, { recursive: true, force: true });
  });

  it('no longer serves scheduler task controls', async () => {
    await expect(handler('setTaskPaused', { taskType: 'classify', paused: true })).resolves.toBe(
      undefined
    );
    await expect(handler('startClassification', {})).resolves.toBe(undefined);
    await expect(handler('requeueAll', { taskType: 'classify' })).resolves.toBe(undefined);
  });

  it('rejects processMedia without hashes', async () => {
    await expect(handler('processMedia', { hashes: [] })).rejects.toThrow('hashes');
  });

  it('validates and persists the media storage path', async () => {
    const custom = fs.mkdtempSync(path.join(os.tmpdir(), 'media-storage-'));
    try {
      const saved = (await handler('setMediaStoragePath', { path: custom })) as {
        success: boolean;
        restartRequired: boolean;
      };
      expect(saved).toMatchObject({ success: true, restartRequired: true });
      expect(store.get().mediaStoragePath).toBe(custom);

      const info = (await handler('getMediaStorageInfo', {})) as {
        path: string;
        custom: boolean;
        available: boolean;
      };
      expect(info).toMatchObject({ path: custom, custom: true, available: true });

      const invalid = (await handler('setMediaStoragePath', {
        path: path.join(custom, 'missing'),
      })) as { success: boolean; error?: string };
      expect(invalid.success).toBe(false);
      expect(invalid.error).toContain('不存在');
    } finally {
      fs.rmSync(custom, { recursive: true, force: true });
    }
  });

  it('returns the default storage root when the path is cleared', async () => {
    const cleared = (await handler('setMediaStoragePath', { path: '' })) as {
      success: boolean;
      restartRequired: boolean;
    };
    expect(cleared).toMatchObject({ success: true, restartRequired: false });

    const info = (await handler('getMediaStorageInfo', {})) as { path: string; custom: boolean };
    expect(info.custom).toBe(false);
    expect(info.path).toBe(path.join(workspacePath, 'blobs'));
  });

  it('migrates legacy extension configuration through the RPC path', async () => {
    const result = (await handler('migrateConfig', {
      config: {
        classificationConcurrency: 3,
        classificationPaused: false,
      },
    })) as { imported: boolean };

    expect(result.imported).toBe(true);
    expect(store.get().ollamaMaxConcurrency).toBe(3);
    expect(store.get().classifyPaused).toBe(false);
    expect(store.get().renamePaused).toBe(false);
  });
});
