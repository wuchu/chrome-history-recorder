import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { runDevDoctor } from '../../../scripts/data/dev-doctor';
import { DevResetError, runDevReset } from '../../../scripts/data/dev-reset';
import { runSeed } from '../../../scripts/data/dev-seed';
import { runDevSetup } from '../../../scripts/data/dev-setup';
import { generateFixtures } from '../../../scripts/data/fixtures';
import { writeWorkspaceMarker } from '../../vfs/src/profile';

function makeHome(): { root: string; home: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bmr-dev-'));
  return { root, home: path.join(root, 'data-home') };
}

function cleanup(root: string): void {
  fs.rmSync(root, { recursive: true, force: true });
}

describe('development data tooling', () => {
  it('generates byte-identical fixtures on every run', async () => {
    const first = await generateFixtures();
    const second = await generateFixtures();
    expect(first.map((fixture) => fixture.slug)).toEqual(second.map((fixture) => fixture.slug));

    for (let index = 0; index < first.length; index += 1) {
      const a = crypto.createHash('sha256').update(first[index].buffer).digest('hex');
      const b = crypto.createHash('sha256').update(second[index].buffer).digest('hex');
      expect(a, first[index].slug).toBe(b);
    }
  });

  it('refuses to reset when a nested workspace is marked production', () => {
    const { root, home } = makeHome();
    try {
      runDevSetup({ home });
      const foreign = path.join(home, 'development', 'workspace', 'foreign');
      writeWorkspaceMarker(foreign, 'production');
      const workspace = path.join(home, 'development', 'workspace');

      expect(() => runDevReset({ home })).toThrow(DevResetError);
      expect(fs.existsSync(workspace)).toBe(true);
    } finally {
      cleanup(root);
    }
  });

  it('keeps the development subtree for a dry-run reset', () => {
    const { root, home } = makeHome();
    try {
      runDevSetup({ home });
      const result = runDevReset({ home, dryRun: true });
      expect(result.removed.endsWith('development')).toBe(true);
      expect(fs.existsSync(result.removed)).toBe(true);
    } finally {
      cleanup(root);
    }
  });

  it('doctor exits non-zero when the launcher profile is wrong', () => {
    const { root, home } = makeHome();
    try {
      runDevSetup({ home });
      const launcherPath = path.join(home, 'development', 'launcher.json');
      fs.writeFileSync(
        launcherPath,
        JSON.stringify({
          version: 1,
          workspacePath: path.join(home, 'development', 'workspace'),
          profile: 'production',
        })
      );

      const result = runDevDoctor({ home, env: {} });
      expect(result.ok).toBe(false);
      expect(result.problems.join('\n')).toMatch(/launcher profile must be development/);
    } finally {
      cleanup(root);
    }
  });

  it('seed is idempotent and writes paused configuration', async () => {
    const { root, home } = makeHome();
    try {
      const fixtures = await generateFixtures();
      const first = await runSeed({ home, fixtures, isBackendUp: async () => false });
      const second = await runSeed({ home, fixtures, isBackendUp: async () => false });

      expect(first.saved).toBe(fixtures.length);
      expect(second.saved).toBe(0);
      expect(second.duplicates).toBe(fixtures.length);
      expect(second.filesAfter).toBe(second.filesBefore);
      expect(second.blobsAfter).toBe(second.blobsBefore);
      expect(second.classified).toBe(first.classified);

      const config = JSON.parse(
        fs.readFileSync(path.join(home, 'development', 'workspace', 'config.json'), 'utf-8')
      );
      expect(config.classifyPaused).toBe(true);
      expect(config.renamePaused).toBe(true);
    } finally {
      cleanup(root);
    }
  });

  it('--ai enqueues classification instead of writing AI fields', async () => {
    const { root, home } = makeHome();
    try {
      const result = await runSeed({
        home,
        ai: true,
        isBackendUp: async () => false,
      });
      expect(result.ai).toBe(true);
      expect(result.classified).toBe(0);
      expect(result.queued).toBeGreaterThan(0);
    } finally {
      cleanup(root);
    }
  });

  it('refuses to seed while a development backend answers', async () => {
    const { root, home } = makeHome();
    try {
      await expect(runSeed({ home, isBackendUp: async () => true })).rejects.toThrow(
        /development backend is running/
      );
    } finally {
      cleanup(root);
    }
  });
});
