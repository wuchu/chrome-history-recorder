import { describe, expect, it } from 'vitest';
import { DOWNLOAD_STATUS_LABELS, bytes, downloadMeta } from '../src/sections/downloads/view-model';

describe('downloads view model', () => {
  it('formats byte counts', () => {
    expect(bytes(0)).toBe('0 B');
    expect(bytes(512)).toBe('512 B');
    expect(bytes(2048)).toBe('2.0 KB');
    expect(bytes(15 * 1024 * 1024)).toBe('15 MB');
  });

  it('labels statuses', () => {
    expect(DOWNLOAD_STATUS_LABELS.progressing).toBe('下载中');
    expect(DOWNLOAD_STATUS_LABELS.completed).toBe('已完成');
  });

  it('composes the meta line', () => {
    expect(
      downloadMeta({
        status: 'progressing',
        receivedBytes: 1024,
        totalBytes: 2048,
        savePath: '/tmp/file.bin',
      })
    ).toBe('下载中 · 1.0 KB / 2.0 KB · /tmp/file.bin');
  });
});
