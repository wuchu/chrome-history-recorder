/**
 * `pnpm dev:reset` — delete only the development subtree.
 *
 * Guards run before anything is removed: realpath containment, directory
 * naming, the development marker, and a scan for nested workspaces marked
 * with another profile.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  WORKSPACE_MARKER_FILE,
  readWorkspaceMarker,
  resolveForContainment,
  type DataProfile,
} from '../../packages/vfs/src/profile';
import { resolveDevPaths, type DevPathsOptions } from './dev-paths';

export class DevResetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DevResetError';
  }
}

export interface DevResetResult {
  home: string;
  removed: string;
}

function findMarkers(root: string): Array<{ path: string; profile: DataProfile }> {
  const markers: Array<{ path: string; profile: DataProfile }> = [];
  if (!fs.existsSync(root)) return markers;

  const stack = [root];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = path.join(current, entry.name);
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      if (fs.existsSync(path.join(full, WORKSPACE_MARKER_FILE))) {
        try {
          const marker = readWorkspaceMarker(full);
          if (marker) markers.push({ path: full, profile: marker.profile });
        } catch {
          // An unreadable marker is handled by the caller as suspicious.
          markers.push({ path: full, profile: 'production' });
        }
      }
      stack.push(full);
    }
  }
  return markers;
}

export function assertDevResetAllowed(options: DevPathsOptions = {}): string {
  const { home, paths } = resolveDevPaths(options);
  const homedir = options.homedir ?? os.homedir();

  if (!fs.existsSync(paths.root)) {
    throw new DevResetError(`Development subtree does not exist: ${paths.root}`);
  }

  const realHome = resolveForContainment(home);
  const realRoot = resolveForContainment(paths.root);

  if (path.basename(realRoot) !== 'development') {
    throw new DevResetError(`Refusing to delete ${realRoot}: basename is not "development"`);
  }
  if (path.dirname(realRoot) !== realHome) {
    throw new DevResetError(
      `Refusing to delete ${realRoot}: parent is not the data home ${realHome}`
    );
  }
  if (realRoot === realHome || realRoot === path.parse(realRoot).root) {
    throw new DevResetError(`Refusing to delete a protected path: ${realRoot}`);
  }
  if (realRoot === resolveForContainment(homedir)) {
    throw new DevResetError('Refusing to delete the user home directory');
  }

  const marker = readWorkspaceMarker(paths.workspacePath);
  if (!marker || marker.profile !== 'development') {
    throw new DevResetError(
      `Refusing to delete ${realRoot}: workspace marker is ${marker?.profile ?? 'missing'}`
    );
  }

  const foreign = findMarkers(paths.root).filter((entry) => entry.profile !== 'development');
  if (foreign.length > 0) {
    throw new DevResetError(
      `Refusing to delete ${realRoot}: nested workspace ${foreign[0].path} is marked ${foreign[0].profile}`
    );
  }

  return realRoot;
}

export function runDevReset(options: DevPathsOptions & { dryRun?: boolean } = {}): DevResetResult {
  const realRoot = assertDevResetAllowed(options);
  if (!options.dryRun) {
    fs.rmSync(realRoot, { recursive: true, force: false });
  }
  return { home: resolveDevPaths(options).home, removed: realRoot };
}
