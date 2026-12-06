import { describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  defaultMediaStoragePath,
  mediaStorageInfo,
  validateMediaStorageDirectory,
} from '../src/media-storage';

describe('media storage validation', () => {
  it('accepts the default and valid custom directories', () => {
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'media-storage-ws-'));
    const custom = fs.mkdtempSync(path.join(os.tmpdir(), 'media-storage-custom-'));
    try {
      expect(validateMediaStorageDirectory('')).toBeNull();
      expect(validateMediaStorageDirectory(custom)).toBeNull();
      expect(mediaStorageInfo(workspace, '').path).toBe(defaultMediaStoragePath(workspace));
      expect(mediaStorageInfo(workspace, custom)).toMatchObject({
        path: custom,
        custom: true,
        available: true,
      });
    } finally {
      fs.rmSync(workspace, { recursive: true, force: true });
      fs.rmSync(custom, { recursive: true, force: true });
    }
  });

  it('rejects relative, missing, file, root, and unwritable paths', () => {
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'media-storage-ws-'));
    const file = path.join(workspace, 'file.txt');
    const unwritable = fs.mkdtempSync(path.join(os.tmpdir(), 'media-storage-readonly-'));
    fs.writeFileSync(file, 'x');
    fs.chmodSync(unwritable, 0o555);
    try {
      expect(validateMediaStorageDirectory('relative/path')).toContain('绝对路径');
      expect(validateMediaStorageDirectory(path.join(workspace, 'missing'))).toContain('不存在');
      expect(validateMediaStorageDirectory(file)).toContain('不是目录');
      expect(validateMediaStorageDirectory(path.parse(workspace).root)).toContain('根目录');
      expect(validateMediaStorageDirectory(unwritable)).toContain('不可写');
    } finally {
      fs.chmodSync(unwritable, 0o755);
      fs.rmSync(workspace, { recursive: true, force: true });
      fs.rmSync(unwritable, { recursive: true, force: true });
    }
  });

  it('reports unavailable custom roots with an error', () => {
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'media-storage-ws-'));
    try {
      const info = mediaStorageInfo(workspace, path.join(workspace, 'missing'));
      expect(info.available).toBe(false);
      expect(info.error).toContain('不存在');
    } finally {
      fs.rmSync(workspace, { recursive: true, force: true });
    }
  });
});
