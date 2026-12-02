import { describe, expect, it } from 'vitest';
import { normalizeMediaItem } from '../src/console/media/utils/media';

describe('normalizeMediaItem', () => {
  it('normalizes snake_case metadata and builds media URLs', () => {
    const item = normalizeMediaItem({
      hash: 'abcdef0123456789',
      mime_type: 'image/png',
      size: 2048,
      captured_at: '2026-01-01T00:00:00.000Z',
      ai_filename: 'cat',
      tags: 'cat,dog',
      is_starred: 1,
      user_notes: 'note',
      source_url: 'https://example.com/cat.png',
      source_domain: 'example.com',
    });

    expect(item).toMatchObject({
      hash: 'abcdef0123456789',
      mimeType: 'image/png',
      size: 2048,
      tags: ['cat', 'dog'],
      isStarred: true,
      notes: 'note',
      sourceDomain: 'example.com',
    });
    expect(item?.thumbnailUrl).toContain('/files/abcdef0123456789/thumbnail?size=medium');
  });

  it('drops items without a hash or MIME type', () => {
    expect(normalizeMediaItem({ hash: '', mime_type: 'image/png' })).toBeNull();
    expect(normalizeMediaItem({ hash: 'abc', mime_type: '' })).toBeNull();
  });

  it('parses JSON tag arrays and defaults capture time', () => {
    const item = normalizeMediaItem({
      hash: 'abc',
      mimeType: 'video/mp4',
      tags: '["one","two"]',
    });
    expect(item?.tags).toEqual(['one', 'two']);
    expect(item?.size).toBe(0);
    expect(item?.capturedAt).toBeTruthy();
  });
});
