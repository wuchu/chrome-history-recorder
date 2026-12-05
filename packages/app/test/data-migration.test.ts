import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { describe, expect, it } from 'vitest';

import {
  MIGRATION_LOCK_FILE,
  MigrationError,
  buildPlan,
  formatReport,
  readMigrationState,
  runMigration,
  type MigrationReport,
} from '../../../scripts/data/migrate-lib';

interface Fixture {
  root: string;
  home: string;
  workspace: string;
  userData: string;
  launcherPath: string;
  options: {
    home: string;
    homedir: string;
    platform: NodeJS.Platform;
    env: NodeJS.ProcessEnv;
    now: Date;
    isBackendUp: () => Promise<boolean>;
    walWindowMs: number;
  };
}

function makeFixture(options: { validDatabase?: boolean } = {}): Fixture {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bmr-migrate-'));
  const homedir = path.join(root, 'home');
  const workspace = path.join(root, 'legacy-workspace');
  const userData = path.join(homedir, 'Library', 'Application Support', 'desktop');
  const launcherPath = path.join(
    homedir,
    'Library',
    'Application Support',
    'browser-media-recorder',
    'config.json'
  );
  const home = path.join(root, 'data-home');

  fs.mkdirSync(path.join(workspace, 'blobs'), { recursive: true });
  fs.mkdirSync(path.join(workspace, 'thumbnails'), { recursive: true });
  fs.writeFileSync(path.join(workspace, 'blobs', 'aaaa1111.webp'), Buffer.from('blob-a'));
  fs.writeFileSync(path.join(workspace, 'blobs', 'bbbb2222.png'), Buffer.from('blob-b'));
  fs.writeFileSync(path.join(workspace, 'thumbnails', 'aaaa1111.webp'), Buffer.from('thumb-a'));
  fs.writeFileSync(path.join(workspace, 'config.json'), '{"version":1}');

  const database = new DatabaseSync(path.join(workspace, 'vfs.db'));
  database.exec('CREATE TABLE files (hash TEXT PRIMARY KEY, size INTEGER)');
  database.prepare('INSERT INTO files (hash, size) VALUES (?, ?)').run('aaaa1111', 6);
  database.prepare('INSERT INTO files (hash, size) VALUES (?, ?)').run('bbbb2222', 6);
  database.close();

  fs.mkdirSync(userData, { recursive: true });
  fs.mkdirSync(path.join(userData, 'Agent'), { recursive: true });
  fs.writeFileSync(path.join(userData, 'Preferences'), '{"theme":"dark"}');
  fs.writeFileSync(path.join(userData, 'Agent', 'run.json'), '{"id":1}');

  fs.mkdirSync(path.dirname(launcherPath), { recursive: true });
  fs.writeFileSync(launcherPath, JSON.stringify({ version: 1, workspacePath: workspace }));

  return {
    root,
    home,
    workspace,
    userData,
    launcherPath,
    options: {
      home,
      homedir,
      platform: 'darwin',
      env: {},
      now: new Date('2026-01-02T03:04:05.000Z'),
      isBackendUp: async () => false,
      walWindowMs: 0,
    },
  };
}

function cleanup(fixture: Fixture): void {
  fs.rmSync(fixture.root, { recursive: true, force: true });
}

describe('data migration', () => {
  it('is a pure read in dry-run mode', async () => {
    const fixture = makeFixture();
    try {
      const plan = (await runMigration({ ...fixture.options, dryRun: true })) as ReturnType<
        typeof buildPlan
      >;

      expect(fs.existsSync(fixture.home)).toBe(false);
      expect(plan.workspaceMode).toBe('rename');
      expect(plan.workspaceExists).toBe(true);
      expect(plan.sourceUserData).toBe(fixture.userData);
      expect(plan.alreadyComplete).toBe(false);
    } finally {
      cleanup(fixture);
    }
  });

  it('refuses a non-empty destination without a recorded partial migration', async () => {
    const fixture = makeFixture();
    try {
      const destination = path.join(fixture.home, 'production', 'workspace');
      fs.mkdirSync(destination, { recursive: true });
      fs.writeFileSync(path.join(destination, 'junk.txt'), 'do not overwrite');

      await expect(runMigration(fixture.options)).rejects.toThrow(/not empty/);
      expect(fs.readFileSync(fixture.launcherPath, 'utf-8')).toContain('legacy-workspace');
      expect(fs.existsSync(path.join(fixture.home, 'migration-state.json'))).toBe(false);
    } finally {
      cleanup(fixture);
    }
  });

  it('aborts while a backend is still answering', async () => {
    const fixture = makeFixture();
    try {
      await expect(
        runMigration({
          ...fixture.options,
          isBackendUp: async () => true,
        })
      ).rejects.toThrow(/backend is still answering/);
      expect(fs.existsSync(fixture.home)).toBe(false);
    } finally {
      cleanup(fixture);
    }
  });

  it('keeps the old launcher when verification fails, then resumes', async () => {
    const fixture = makeFixture();
    try {
      const originalLauncher = fs.readFileSync(fixture.launcherPath, 'utf-8');
      await expect(
        runMigration({
          ...fixture.options,
          verifyWorkspace: () => {
            throw new MigrationError('forced verification failure');
          },
        })
      ).rejects.toThrow(/forced verification failure/);

      expect(fs.readFileSync(fixture.launcherPath, 'utf-8')).toBe(originalLauncher);
      expect(fs.existsSync(path.join(fixture.home, 'production', 'launcher.json'))).toBe(false);
      const state = readMigrationState(path.join(fixture.home, 'migration-state.json'));
      expect(state?.status).toBe('in-progress');
      expect(state?.steps.workspace).toBe('started');

      const report = (await runMigration({ ...fixture.options, resume: true })) as MigrationReport;
      expect(report.verification?.integrity).toBe('ok');
      expect(report.launcherWritten).toBe(true);
      expect(fs.existsSync(path.join(fixture.home, 'production', 'launcher.json'))).toBe(true);
    } finally {
      cleanup(fixture);
    }
  });

  it('migrates, verifies, preserves the source launcher, and is idempotent', async () => {
    const fixture = makeFixture();
    try {
      const report = (await runMigration(fixture.options)) as MigrationReport;
      const productionRoot = path.join(fixture.home, 'production');
      const destination = path.join(productionRoot, 'workspace');

      expect(report.mode).toBe('rename');
      expect(report.workspaceMoved).toBe(true);
      expect(report.legacyLauncherPreserved).toBe(true);
      expect(report.verification).toMatchObject({
        blobCount: 2,
        sampled: 2,
        integrity: 'ok',
        quickCheck: 'ok',
      });

      expect(fs.existsSync(fixture.workspace)).toBe(false);
      expect(fs.existsSync(path.join(destination, 'blobs', 'aaaa1111.webp'))).toBe(true);
      expect(
        JSON.parse(fs.readFileSync(path.join(destination, '.workspace-profile.json'), 'utf-8'))
          .profile
      ).toBe('production');

      const launcher = JSON.parse(
        fs.readFileSync(path.join(productionRoot, 'launcher.json'), 'utf-8')
      );
      expect(launcher).toMatchObject({ profile: 'production', workspacePath: destination });

      const compatibility = JSON.parse(fs.readFileSync(fixture.launcherPath, 'utf-8'));
      expect(compatibility.workspacePath).toBe(destination);
      expect(fs.existsSync(path.join(productionRoot, 'config.json.legacy'))).toBe(true);
      expect(fs.existsSync(path.join(productionRoot, 'user-data', 'Preferences'))).toBe(true);
      expect(fs.existsSync(path.join(fixture.userData, 'Preferences'))).toBe(true);

      const state = readMigrationState(report.stateFile);
      expect(state?.status).toBe('complete');
      expect(formatReport(report)).toContain('Migration complete');

      const second = await runMigration(fixture.options);
      expect('rollback' in second).toBe(false);
      expect(readMigrationState(report.stateFile)?.status).toBe('complete');
    } finally {
      cleanup(fixture);
    }
  });

  it('aborts on a live migration lock', async () => {
    const fixture = makeFixture();
    try {
      fs.mkdirSync(fixture.home, { recursive: true });
      fs.writeFileSync(
        path.join(fixture.home, MIGRATION_LOCK_FILE),
        JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() })
      );

      await expect(runMigration(fixture.options)).rejects.toThrow(/Another migration is running/);
    } finally {
      cleanup(fixture);
    }
  });

  it('reports the plan without touching sources', () => {
    const fixture = makeFixture();
    try {
      const plan = buildPlan(fixture.options);
      expect(['copy', 'rename']).toContain(plan.workspaceMode);
      expect(plan.freeBytes === null || plan.freeBytes > 0).toBe(true);
      expect(plan.enoughSpace).toBe(true);
      expect(fs.existsSync(fixture.home)).toBe(false);
    } finally {
      cleanup(fixture);
    }
  });
});
