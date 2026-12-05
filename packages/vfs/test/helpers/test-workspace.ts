/**
 * Test workspace helper.
 *
 * Creates a disposable workspace marked `test` under $TMPDIR with ephemeral
 * (0) transport ports. Tests must never resolve the real data home or the
 * user's home directory.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { VFSAPI } from '../../src/api';
import { BlobStorage } from '../../src/blob';
import { defaultPorts, ensureProfileData, type ProfilePaths } from '../../src/profile';
import { SQLiteDatabase, ensureWorkspace } from '../../src/sqlite';
import { ThumbnailStorage } from '../../src/thumbnail';

export interface TestWorkspace {
  root: string;
  home: string;
  paths: ProfilePaths;
  ports: { ws: number; http: number };
  db: SQLiteDatabase;
  api: VFSAPI;
  cleanup(): void;
}

export function createTestWorkspace(): TestWorkspace {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bmr-test-workspace-'));
  const home = path.join(root, 'home');
  const paths = ensureProfileData(home, 'test');
  ensureWorkspace(paths.workspacePath, { profile: 'test', dataHome: home });
  const db = new SQLiteDatabase(paths.workspacePath);
  const api = new VFSAPI(
    db,
    new BlobStorage(paths.workspacePath),
    new ThumbnailStorage(paths.workspacePath),
    paths.workspacePath
  );

  let closed = false;
  return {
    root,
    home,
    paths,
    ports: defaultPorts('test', 'standalone'),
    db,
    api,
    cleanup() {
      if (!closed) {
        closed = true;
        db.close();
      }
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}
