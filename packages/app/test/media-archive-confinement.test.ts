import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { BlobStorage, SQLiteDatabase, ThumbnailStorage, VFSAPI, ensureWorkspace } from 'vfs';
import { ConfigStore } from '../src/config-store';
import { EventBus } from '../src/event-bus';
import { MediaArchiveWorker } from '../src/media-archive';

describe('development archive confinement', () => {
  let workspace: string;
  let configuredTarget: string;
  let fixedTarget: string;
  let db: SQLiteDatabase;
  let api: VFSAPI;
  let store: ConfigStore;
  let events: EventBus;
  let worker: MediaArchiveWorker | null;

  beforeEach(() => {
    workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'media-archive-dev-ws-'));
    configuredTarget = fs.mkdtempSync(path.join(os.tmpdir(), 'media-archive-configured-'));
    fixedTarget = fs.mkdtempSync(path.join(os.tmpdir(), 'media-archive-fixed-'));
    ensureWorkspace(workspace);

    db = new SQLiteDatabase(workspace);
    api = new VFSAPI(db, new BlobStorage(workspace), new ThumbnailStorage(workspace), workspace);
    store = new ConfigStore(workspace);
    store.load();
    events = new EventBus();
    worker = null;
  });

  afterEach(() => {
    worker?.stop();
    try {
      db.close();
    } catch {
      // Ignore close errors.
    }
    for (const dir of [workspace, configuredTarget, fixedTarget]) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function startWorker(): MediaArchiveWorker {
    worker = new MediaArchiveWorker({
      api,
      store,
      events,
      workspacePath: workspace,
      fixedTargetPath: fixedTarget,
    });
    return worker;
  }

  it('ignores a configured target outside the fixed development archive', async () => {
    store.update({ mediaArchiveEnabled: true, mediaArchiveTargetPath: configuredTarget });
    const archiveWorker = startWorker();
    archiveWorker.reconfigure();
    await new Promise((resolve) => setTimeout(resolve, 10));

    const status = archiveWorker.getStatus();
    expect(status.targetPath).toBe(fixedTarget);
    expect(status.lastError).toContain(fixedTarget);

    const { hash } = api.saveFile({ buffer: Buffer.from('dev media'), mimeType: 'image/jpeg' });
    await archiveWorker.runOnce();

    expect(fs.readdirSync(fixedTarget)).toEqual([`${hash}.jpg`]);
    expect(fs.readdirSync(configuredTarget)).toEqual([]);
  });

  it('stores an ignored update but reports the fixed target', () => {
    const archiveWorker = startWorker();
    const status = archiveWorker.updateConfig({
      enabled: true,
      targetPath: configuredTarget,
    });

    expect(status.enabled).toBe(true);
    expect(status.targetPath).toBe(fixedTarget);
    expect(status.lastError).toContain(fixedTarget);
  });

  it('uses the fixed target when enabled without a configured path', async () => {
    const archiveWorker = startWorker();
    const status = archiveWorker.updateConfig({ enabled: true });
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(status.targetPath).toBe(fixedTarget);
    expect(status.lastError).toBeUndefined();

    const { hash } = api.saveFile({ buffer: Buffer.from('dev media 2'), mimeType: 'image/png' });
    await archiveWorker.runOnce();
    expect(fs.readdirSync(fixedTarget)).toEqual([`${hash}.png`]);
  });
});
