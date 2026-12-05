/**
 * VFS Service - Configuration Module
 *
 * Handles workspace configuration and CLI arguments.
 */

import path from 'path';
import os from 'os';
import { profilePaths, resolveDataHome, resolveProfile, type DataProfile } from './profile';

/**
 * Where the resolved workspace path came from.
 */
export type WorkspaceSource = 'cli' | 'env' | 'default';

/**
 * VFS Service configuration
 */
export interface VFSConfig {
  workspacePath: string;
  source: WorkspaceSource;
}

/**
 * Parse command line arguments and environment variables.
 *
 * Precedence: `--workspace` / `-w` > `VFS_WORKSPACE` > default path.
 */
export function parseArgs(args: string[], env: NodeJS.ProcessEnv = process.env): VFSConfig {
  let workspacePath = getDefaultWorkspacePath({ env });
  let source: WorkspaceSource = 'default';

  const envWorkspace = env.VFS_WORKSPACE?.trim();
  if (envWorkspace) {
    workspacePath = expandPath(envWorkspace);
    source = 'env';
  }

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--workspace' || arg === '-w') {
      const value = args[i + 1];
      if (value) {
        workspacePath = expandPath(value);
        source = 'cli';
        i++; // Skip next argument (the value)
      }
    }
  }

  return {
    workspacePath,
    source,
  };
}

export interface DefaultWorkspaceOptions {
  profile?: DataProfile;
  env?: NodeJS.ProcessEnv;
  homedir?: string;
}

/**
 * Get the profile-derived default workspace path.
 *
 * The test profile never derives a data-home workspace; tests create their own
 * temporary workspace under the OS temporary directory.
 */
export function getDefaultWorkspacePath(options: DefaultWorkspaceOptions = {}): string {
  const env = options.env ?? process.env;
  const profile = options.profile ?? resolveProfile({ env });
  const homedir = options.homedir ?? os.homedir();

  if (profile === 'test') {
    return path.join(os.tmpdir(), 'bmr-test-workspace');
  }

  const home = resolveDataHome(env, homedir);
  return profilePaths(home, profile).workspacePath;
}

/**
 * Expand ~ to home directory
 */
export function expandPath(filePath: string): string {
  if (filePath.startsWith('~')) {
    return path.join(os.homedir(), filePath.slice(1));
  }
  return filePath;
}
