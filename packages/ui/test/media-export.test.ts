// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import type { CombinedMediaItem } from '../src/console/media/hooks/useCombinedMedia';
import {
  buildExportEntryName,
  exportMedia,
  ExportLimitError,
  extensionForItem,
  MAX_EXPORT_FILES,
  sanitizeExportName,
  type ExportProgress,
} from '../src/console/media-export';

function item(overrides: Partial<CombinedMediaItem> = {}): CombinedMediaItem {
  return {
    hash: 'hash-one',
    mimeType: 'image/png',
    size: 100,
    capturedAt: '2026-01-01T00:00:00.000Z',
    ai_filename: 'cat',
    url: 'http://localhost:18766/files/hash-one',
    thumbnailUrl: 'http://localhost:18766/files/hash-one/thumbnail?size=medium',
    ...overrides,
  };
}

function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('media export helpers', () => {
  it('sanitizes names and derives extensions', () => {
    expect(sanitizeExportName('a/b:c*?"<>|')).toBe('a_b_c______');
    expect(sanitizeExportName('   ')).toBe('media');
    expect(extensionForItem({ mimeType: 'image/jpeg' })).toBe('jpg');
    expect(extensionForItem({ mimeType: 'application/x-thing' })).toBe('xthing');
  });

  it('makes entry names collision safe', () => {
    const used = new Map<string, number>();
    expect(buildExportEntryName(item(), used)).toBe('cat.png');
    expect(buildExportEntryName(item(), used)).toBe('cat (2).png');
  });

  it('rejects an empty selection and oversized selections', async () => {
    await expect(exportMedia([])).rejects.toThrow(/at least one/i);
    const many = Array.from({ length: MAX_EXPORT_FILES + 1 }, (_, index) =>
      item({ hash: `hash-${index}` })
    );
    await expect(exportMedia(many)).rejects.toBeInstanceOf(ExportLimitError);
    await expect(exportMedia([item({ size: 2 * 1024 * 1024 * 1024 })])).rejects.toBeInstanceOf(
      ExportLimitError
    );
  });
});

describe('media export archive', () => {
  it('writes originals and a manifest into the archive', async () => {
    let capturedBlob: Blob | null = null;
    URL.createObjectURL = vi.fn((blob: Blob) => {
      capturedBlob = blob;
      return 'blob:test';
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      }))
    );

    const progress: ExportProgress[] = [];
    const result = await exportMedia([item(), item({ hash: 'hash-two', ai_filename: 'cat' })], {
      onProgress: (entry) => progress.push(entry),
    });

    expect(result.exported).toBe(2);
    expect(result.failures).toHaveLength(0);
    expect(click).toHaveBeenCalled();
    expect(progress.at(-1)?.completed).toBe(2);

    const bytes = await blobBytes(capturedBlob!);
    const entries = unzipSync(bytes);
    expect(Object.keys(entries)).toEqual(
      expect.arrayContaining(['cat.png', 'cat (2).png', 'metadata.json'])
    );
    const manifest = JSON.parse(strFromU8(entries['metadata.json'])) as {
      items: Array<{ hash: string; fileName: string }>;
    };
    expect(manifest.items.map((entry) => entry.fileName)).toEqual(['cat.png', 'cat (2).png']);
  });

  it('skips missing blobs and reports them in the manifest', async () => {
    let capturedBlob: Blob | null = null;
    URL.createObjectURL = vi.fn((blob: Blob) => {
      capturedBlob = blob;
      return 'blob:test';
    });
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('hash-missing')) {
          return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
        }
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
        };
      })
    );

    const result = await exportMedia([
      item(),
      item({ hash: 'hash-missing', ai_filename: 'missing' }),
    ]);
    expect(result.exported).toBe(1);
    expect(result.failures).toEqual([{ hash: 'hash-missing', reason: 'HTTP 404' }]);

    const bytes = await blobBytes(capturedBlob!);
    const manifest = JSON.parse(strFromU8(unzipSync(bytes)['metadata.json'])) as {
      items: unknown[];
      failures: unknown[];
    };
    expect(manifest.items).toHaveLength(1);
    expect(manifest.failures).toHaveLength(1);
  });

  it('does not save an archive when cancelled', async () => {
    const create = vi.fn();
    URL.createObjectURL = create;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
      }))
    );

    const controller = new AbortController();
    controller.abort();

    await expect(exportMedia([item()], { signal: controller.signal })).rejects.toThrow(/cancel/i);
    expect(create).not.toHaveBeenCalled();
  });
});
