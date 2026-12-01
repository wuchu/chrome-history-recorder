import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseByteRange, resolveMediaPath } from '../src/media-protocol';

const HASH = '0123456789abcdef';
const roots: string[] = [];

function workspace(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'media-protocol-'));
  roots.push(root);
  fs.mkdirSync(path.join(root, 'blobs'), { recursive: true });
  fs.mkdirSync(path.join(root, 'thumbnails'), { recursive: true });
  fs.writeFileSync(path.join(root, 'blobs', `${HASH}.mp4`), Buffer.alloc(100));
  fs.writeFileSync(path.join(root, 'thumbnails', `${HASH}-200.jpg`), Buffer.alloc(10));
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('parseByteRange', () => {
  it('parses closed, open, and suffix ranges', () => {
    expect(parseByteRange('bytes=0-9', 100)).toEqual({ start: 0, end: 9 });
    expect(parseByteRange('bytes=90-', 100)).toEqual({ start: 90, end: 99 });
    expect(parseByteRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
    expect(parseByteRange(null, 100)).toBeNull();
  });

  it('rejects invalid ranges', () => {
    expect(parseByteRange('items=0-1', 100)).toBe('invalid');
    expect(parseByteRange('bytes=100-', 100)).toBe('invalid');
    expect(parseByteRange('bytes=9-1', 100)).toBe('invalid');
    expect(parseByteRange('bytes=-', 100)).toBe('invalid');
  });
});

describe('resolveMediaPath', () => {
  it('resolves a blob and download name', () => {
    const root = workspace();
    const media = resolveMediaPath(root, `media://vfs/files/${HASH}?download=1`);
    expect(media).toMatchObject({
      filePath: path.join(root, 'blobs', `${HASH}.mp4`),
      mimeType: 'video/mp4',
      downloadName: `${HASH}.mp4`,
      size: 100,
      etag: `"${HASH}"`,
      attachment: true,
    });
  });

  it('resolves thumbnails by size', () => {
    const root = workspace();
    const media = resolveMediaPath(root, `media://vfs/files/${HASH}/thumbnail?size=medium`);
    expect(media).toMatchObject({
      filePath: path.join(root, 'thumbnails', `${HASH}-200.jpg`),
      mimeType: 'image/jpeg',
      size: 10,
      etag: `"${HASH}-200"`,
      attachment: false,
    });
  });

  it('rejects unknown hosts, hashes, sizes, and missing files', () => {
    const root = workspace();
    expect(resolveMediaPath(root, `http://vfs/files/${HASH}`)).toBeNull();
    expect(resolveMediaPath(root, 'media://other/files/0123456789abcdef')).toBeNull();
    expect(resolveMediaPath(root, 'media://vfs/files/short')).toBeNull();
    expect(resolveMediaPath(root, `media://vfs/files/${HASH}/thumbnail?size=huge`)).toBeNull();
    expect(resolveMediaPath(root, 'media://vfs/files/ffffffffffffffff')).toBeNull();
  });
});
