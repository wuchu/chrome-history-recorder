import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FileCaptureSink } from '../src/capture/sink';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'desktop-sink-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

describe('FileCaptureSink', () => {
  it('writes and deduplicates content-addressed files', async () => {
    const dir = await makeTempDir();
    const sink = new FileCaptureSink(dir);
    const bytes = Buffer.from('hello');

    const first = await sink.save({ bytes, mimeType: 'image/png' });
    expect(first.duplicate).toBe(false);
    expect(first.hash).toHaveLength(64);
    expect(await fs.readFile(first.path)).toEqual(bytes);

    const second = await sink.save({ bytes, mimeType: 'image/png' });
    expect(second.duplicate).toBe(true);
    expect(second.path).toBe(first.path);
  });

  it('serializes concurrent saves of the same content', async () => {
    const dir = await makeTempDir();
    const sink = new FileCaptureSink(dir);
    const bytes = Buffer.from('concurrent');

    const results = await Promise.all([
      sink.save({ bytes, mimeType: 'image/png' }),
      sink.save({ bytes, mimeType: 'image/png' }),
      sink.save({ bytes, mimeType: 'image/png' }),
    ]);

    expect(results.filter((result) => !result.duplicate)).toHaveLength(1);
    expect(new Set(results.map((result) => result.path)).size).toBe(1);
  });
});
