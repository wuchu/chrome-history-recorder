import { describe, expect, it, vi } from 'vitest';
import type { VFSAPI } from 'vfs';
import { processMediaBatch, PROCESS_MEDIA_BATCH_LIMIT } from '../src/media-processing';
import type { EventBus } from '../src/event-bus';
import type { VisionClient, VisionRequestTarget } from '../src/vision/client';
import { UnprocessableMediaError } from '../src/vision/errors';

interface FakeFile {
  mime_type: string;
  is_deleted: number;
}

const VISION: VisionRequestTarget = {
  baseUrl: 'http://localhost:11434/v1',
  model: 'qwen2.5-vl',
};

function setup(files: Record<string, FakeFile>) {
  const store = new Map(Object.entries(files));
  const api = {
    getMetadata: vi.fn((hash: string) => store.get(hash) ?? null),
    getDecodableImageMimeTypes: vi.fn(() => ['image/jpeg', 'image/png']),
    getDistinctMimeTypes: vi.fn(() => [...new Set([...store.values()].map((f) => f.mime_type))]),
    applyClassification: vi.fn(({ hash: _hash, tags }: { hash: string; tags: string[] }) => ({
      tags,
    })),
    updateMetadata: vi.fn(),
    recordSkippedTask: vi.fn(),
    enqueueTask: vi.fn(),
  };
  const vision = {
    classifyTagsByHash: vi.fn(async () => ({
      tags: ['cat', 'animal'],
      aliases: {},
      confidence: 0.8,
      model: 'vision',
    })),
    renameByHash: vi.fn(async () => ({ suggestedName: 'sunset-beach', model: 'vision' })),
  };
  const events = { emit: vi.fn() };
  return {
    api,
    vision,
    events,
    dependencies: {
      api: api as unknown as VFSAPI,
      vision: vision as unknown as VisionClient,
      events: events as unknown as EventBus,
    },
  };
}

describe('processMediaBatch', () => {
  it('classifies eligible hashes and emits one tags update', async () => {
    const { dependencies, api, vision, events } = setup({
      a: { mime_type: 'image/jpeg', is_deleted: 0 },
      b: { mime_type: 'image/png', is_deleted: 0 },
    });

    const summary = await processMediaBatch(dependencies, {
      hashes: ['a', 'b'],
      actions: ['classify'],
      vision: VISION,
    });

    expect(summary).toMatchObject({
      requested: 2,
      included: 2,
      processed: 2,
      skipped: 0,
      failed: 0,
    });
    expect(vision.classifyTagsByHash).toHaveBeenCalledTimes(2);
    expect(api.applyClassification).toHaveBeenCalledTimes(2);
    expect(summary.results[0]).toMatchObject({
      hash: 'a',
      status: 'processed',
      tags: ['cat', 'animal'],
    });
    expect(events.emit).toHaveBeenCalledWith('tags:updated', {});
  });

  it('renames eligible hashes without touching blobs', async () => {
    const { dependencies, api } = setup({ a: { mime_type: 'image/jpeg', is_deleted: 0 } });

    const summary = await processMediaBatch(dependencies, {
      hashes: ['a'],
      actions: ['rename'],
      vision: VISION,
    });

    expect(summary.results[0]).toMatchObject({ status: 'processed', filename: 'sunset-beach' });
    expect(api.updateMetadata).toHaveBeenCalledWith({
      hash: 'a',
      updates: { ai_filename: 'sunset-beach' },
    });
  });

  it('runs both actions and deduplicates hashes', async () => {
    const { dependencies, vision } = setup({
      a: { mime_type: 'image/jpeg', is_deleted: 0 },
      b: { mime_type: 'image/png', is_deleted: 0 },
    });

    const summary = await processMediaBatch(dependencies, {
      hashes: ['a', 'a', 'b'],
      actions: ['classify', 'rename'],
      vision: VISION,
    });

    expect(summary.requested).toBe(2);
    expect(vision.classifyTagsByHash).toHaveBeenCalledTimes(2);
    expect(vision.renameByHash).toHaveBeenCalledTimes(2);
  });

  it('caps the batch at the processing limit', async () => {
    const files: Record<string, FakeFile> = {};
    for (let index = 0; index < PROCESS_MEDIA_BATCH_LIMIT + 5; index += 1) {
      files[`h${index}`] = { mime_type: 'image/jpeg', is_deleted: 0 };
    }
    const { dependencies, vision } = setup(files);

    const summary = await processMediaBatch(dependencies, {
      hashes: Object.keys(files),
      actions: ['classify'],
      vision: VISION,
    });

    expect(summary.requested).toBe(PROCESS_MEDIA_BATCH_LIMIT + 5);
    expect(summary.included).toBe(PROCESS_MEDIA_BATCH_LIMIT);
    expect(vision.classifyTagsByHash).toHaveBeenCalledTimes(PROCESS_MEDIA_BATCH_LIMIT);
  });

  it('skips unknown, trashed, and ineligible media without calling the model', async () => {
    const { dependencies, vision } = setup({
      trashed: { mime_type: 'image/jpeg', is_deleted: 1 },
      icon: { mime_type: 'image/x-icon', is_deleted: 0 },
    });

    const summary = await processMediaBatch(dependencies, {
      hashes: ['missing', 'trashed', 'icon'],
      actions: ['classify', 'rename'],
      vision: VISION,
    });

    expect(summary).toMatchObject({ processed: 0, skipped: 3, failed: 0 });
    expect(summary.results.map((result) => result.reason)).toEqual([
      'media not found',
      'media is in the trash',
      expect.stringContaining('icon'),
    ]);
    expect(vision.classifyTagsByHash).not.toHaveBeenCalled();
    expect(vision.renameByHash).not.toHaveBeenCalled();
  });

  it('marks permanent unprocessable media as skipped', async () => {
    const { dependencies, vision } = setup({ a: { mime_type: 'video/mp4', is_deleted: 0 } });
    vision.classifyTagsByHash.mockRejectedValueOnce(
      new UnprocessableMediaError('no-representative-frame', 'no frame')
    );

    const summary = await processMediaBatch(dependencies, {
      hashes: ['a'],
      actions: ['classify'],
      vision: VISION,
    });

    expect(summary.results[0]).toMatchObject({ status: 'skipped', reason: 'no frame' });
  });

  it('reports transient failures and keeps processing other hashes', async () => {
    const { dependencies, vision } = setup({
      a: { mime_type: 'image/jpeg', is_deleted: 0 },
      b: { mime_type: 'image/jpeg', is_deleted: 0 },
    });
    vision.classifyTagsByHash.mockRejectedValueOnce(new Error('vision timeout'));

    const summary = await processMediaBatch(dependencies, {
      hashes: ['a', 'b'],
      actions: ['classify'],
      vision: VISION,
    });

    expect(summary).toMatchObject({ processed: 1, skipped: 0, failed: 1 });
    expect(summary.results[0]).toMatchObject({ status: 'failed', reason: 'vision timeout' });
    expect(summary.results[1]).toMatchObject({ status: 'processed' });
  });

  it('rejects an empty hash list', async () => {
    const { dependencies } = setup({});
    await expect(processMediaBatch(dependencies, { hashes: [], vision: VISION })).rejects.toThrow(
      'hashes'
    );
  });

  it('requires a vision target', async () => {
    const { dependencies, vision } = setup({ a: { mime_type: 'image/jpeg', is_deleted: 0 } });

    await expect(
      processMediaBatch(dependencies, { hashes: ['a'], actions: ['classify'] })
    ).rejects.toThrow(/vision baseUrl and model/);
    expect(vision.classifyTagsByHash).not.toHaveBeenCalled();
  });

  it('passes the task vision target to classify and rename', async () => {
    const { dependencies, vision } = setup({ a: { mime_type: 'image/jpeg', is_deleted: 0 } });
    const target: VisionRequestTarget = {
      baseUrl: 'http://localhost:11434',
      model: 'qwen2.5-vl',
    };

    await processMediaBatch(dependencies, {
      hashes: ['a'],
      actions: ['classify', 'rename'],
      vision: { baseUrl: 'http://localhost:11434/', model: 'qwen2.5-vl' },
    });

    expect(vision.classifyTagsByHash).toHaveBeenCalledWith('a', target);
    expect(vision.renameByHash).toHaveBeenCalledWith('a', target);
  });

  it('rejects a non-loopback vision target without processing', async () => {
    const { dependencies, vision } = setup({ a: { mime_type: 'image/jpeg', is_deleted: 0 } });

    await expect(
      processMediaBatch(dependencies, {
        hashes: ['a'],
        actions: ['classify'],
        vision: { baseUrl: 'https://api.example.com/v1', model: 'gpt-4o' },
      })
    ).rejects.toThrow(/local/);
    expect(vision.classifyTagsByHash).not.toHaveBeenCalled();
  });
});
