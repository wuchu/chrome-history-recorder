/**
 * `pnpm dev:setup` — idempotently prepare the development data subtree.
 *
 * Creates profile metadata, the empty development workspace with its marker,
 * launcher, a paused default config, the fixed archive target, and the
 * dedicated Chromium profile. Existing files are never overwritten.
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  WORKSPACE_MARKER_FILE,
  readProfileManifest,
  readWorkspaceMarker,
  writeWorkspaceMarker,
} from '../../packages/vfs/src/profile';
import { ensureDevProfile, resolveDevPaths, type DevPathsOptions } from './dev-paths';

export interface DevSetupResult {
  home: string;
  workspace: string;
  created: string[];
  ports: { ws: number; http: number };
}

const DEFAULT_DEV_CONFIG = {
  classifyPaused: true,
  renamePaused: true,
  mediaArchiveEnabled: false,
  mediaArchiveTargetPath: '',
};

function writeJsonIfMissing(filePath: string, value: unknown, created: string[]): void {
  if (fs.existsSync(filePath)) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  created.push(filePath);
}

export function runDevSetup(options: DevPathsOptions = {}): DevSetupResult {
  const resolved = resolveDevPaths(options);
  const { home, paths, ports } = resolved;

  const tracked = [
    home,
    paths.root,
    paths.workspacePath,
    paths.launcherPath,
    paths.manifestPath,
    paths.archivePath,
    paths.extensionProfilePath,
    path.join(paths.workspacePath, 'config.json'),
    path.join(paths.workspacePath, '.config-authoritative'),
    path.join(paths.workspacePath, 'media-archive-state.json'),
  ].filter((entry): entry is string => typeof entry === 'string' && entry.length > 0);
  const existedBefore = new Set(tracked.filter((entry) => fs.existsSync(entry)));

  ensureDevProfile(options);

  const manifest = readProfileManifest(home, 'development');
  if (!manifest) {
    throw new Error(`Development profile manifest missing at ${paths.manifestPath}`);
  }

  const marker = readWorkspaceMarker(paths.workspacePath);
  if (!marker) {
    writeWorkspaceMarker(paths.workspacePath, 'development');
  } else if (marker.profile !== 'development') {
    throw new Error(
      `Development workspace ${paths.workspacePath} is marked ${marker.profile}; refusing to continue`
    );
  }

  const created: string[] = [];
  if (!paths.archivePath) throw new Error('Development profile has no archive path');
  if (!paths.extensionProfilePath) throw new Error('Development profile has no extension profile');

  fs.mkdirSync(paths.archivePath, { recursive: true, mode: 0o700 });
  fs.mkdirSync(paths.extensionProfilePath, { recursive: true, mode: 0o700 });

  writeJsonIfMissing(
    paths.launcherPath,
    { version: 1, workspacePath: paths.workspacePath, profile: 'development' },
    created
  );
  writeJsonIfMissing(path.join(paths.workspacePath, 'config.json'), DEFAULT_DEV_CONFIG, created);
  writeJsonIfMissing(
    path.join(paths.workspacePath, '.config-authoritative'),
    { createdAt: new Date().toISOString() },
    created
  );
  writeJsonIfMissing(
    path.join(paths.workspacePath, 'media-archive-state.json'),
    { version: 1 },
    created
  );

  return {
    home,
    workspace: paths.workspacePath,
    created: tracked.filter((entry) => fs.existsSync(entry) && !existedBefore.has(entry)),
    ports,
  };
}

export function formatDevSetup(result: DevSetupResult): string {
  const lines = [
    'Development data ready',
    `  data home    ${result.home}`,
    `  workspace    ${result.workspace}`,
    `  marker       ${WORKSPACE_MARKER_FILE} (development)`,
    `  ports        ws ${result.ports.ws} / http ${result.ports.http}`,
  ];
  if (result.created.length > 0) {
    lines.push(`  created      ${result.created.length} file(s)`);
    for (const file of result.created) lines.push(`    ${file}`);
  } else {
    lines.push('  created      nothing (already present)');
  }
  lines.push('', 'Run `pnpm dev:seed` to add deterministic sample media for debugging.');
  return lines.join('\n');
}
