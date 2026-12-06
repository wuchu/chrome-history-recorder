/**
 * processMedia eligibility tests through the app RPC handler.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { VisionClient } from '../src/vision/client';
import { BlobStorage, SQLiteDatabase, ThumbnailStorage, VFSAPI, ensureWorkspace } from 'vfs';
import { ConfigStore } from '../src/config-store';
import { EventBus } from '../src/event-bus';
import { createAppExternalHandler } from '../src/handlers';

const VISION_TARGET = { baseUrl: 'http://localhost:11434/v1', model: 'fake-vision' };

describe('App handler media eligibility', () => {
  let workspace: string;
  let db: SQLiteDatabase;
  let api: VFSAPI;
  let vision: VisionClient & {
    classifyTagsByHash: ReturnType<typeof vi.fn>;
    renameByHash: ReturnType<typeof vi.fn>;
  };
  let handler: ReturnType<typeof createAppExternalHandler>;

  beforeEach(() => {
    workspace = path.join(
      os.tmpdir(),
      `app-eligibility-${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
    ensureWorkspace(workspace);
    db = new SQLiteDatabase(workspace);
    api = new VFSAPI(db, new BlobStorage(workspace), new ThumbnailStorage(workspace), workspace);
    const store = new ConfigStore(workspace);
    store.load();
    vision = {
      classifyTagsByHash: vi.fn(async () => ({
        tags: ['cat'],
        aliases: {},
        confidence: 0.9,
        model: 'fake-model',
      })),
      renameByHash: vi.fn(async () => ({ suggestedName: 'cute_cat', model: 'fake-model' })),
    } as unknown as typeof vision;
    handler = createAppExternalHandler({
      api,
      vision,
      store,
      events: new EventBus(),
      workspacePath: workspace,
      workspace: {
        getInfo: () => ({}) as never,
        setPath: () => ({}) as never,
      },
    });
  });

  afterEach(() => {
    try {
      db.close();
    } catch {
      // Ignore cleanup errors.
    }
    fs.rmSync(workspace, { recursive: true, force: true });
  });

  function save(mimeType: string, content: string): string {
    return api.saveFile({ buffer: Buffer.from(content), mimeType }).hash;
  }

  it('skips ineligible media without calling the model', async () => {
    const ico = save('image/x-icon', 'icon');
    const png = save('image/png', 'png');

    const summary = (await handler('processMedia', {
      hashes: [ico, png],
      actions: ['classify'],
      vision: VISION_TARGET,
    })) as {
      processed: number;
      skipped: number;
      results: Array<{ hash: string; status: string; reason?: string }>;
    };

    expect(summary.processed).toBe(1);
    expect(summary.skipped).toBe(1);
    expect(summary.results.find((entry) => entry.hash === ico)).toMatchObject({
      status: 'skipped',
      reason: expect.stringContaining('icon'),
    });
    expect(vision.classifyTagsByHash).toHaveBeenCalledTimes(1);
    expect(vision.classifyTagsByHash).toHaveBeenCalledWith(png, VISION_TARGET);
  });

  it('skips trashed media', async () => {
    const png = save('image/png', 'png');
    api.trashFile({ hash: png });

    const summary = (await handler('processMedia', {
      hashes: [png],
      actions: ['classify', 'rename'],
      vision: VISION_TARGET,
    })) as { processed: number; skipped: number; results: Array<{ reason?: string }> };

    expect(summary).toMatchObject({ processed: 0, skipped: 1 });
    expect(summary.results[0]?.reason).toContain('trash');
    expect(vision.classifyTagsByHash).not.toHaveBeenCalled();
    expect(vision.renameByHash).not.toHaveBeenCalled();
  });

  it('applies tags and display filenames for eligible media', async () => {
    const png = save('image/png', 'png');

    await handler('processMedia', {
      hashes: [png],
      actions: ['classify', 'rename'],
      vision: VISION_TARGET,
    });

    expect(api.getMetadata(png)).toMatchObject({
      tags: expect.stringContaining('cat'),
      ai_filename: 'cute_cat',
    });
  });
});
