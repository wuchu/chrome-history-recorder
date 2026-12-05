/**
 * Desktop profile bootstrap.
 *
 * Resolves the single data profile before Electron becomes ready, so the
 * userData path and every derived location are profile-scoped. Kept free of
 * Electron imports so the resolution rules can be unit tested.
 */

import fs from 'node:fs';
import {
  defaultPorts,
  profilePaths,
  resolveDataHome,
  resolveProfile,
  type DataProfile,
  type DefaultPorts,
  type ProfilePaths,
} from 'vfs';

export interface DesktopProfileOptions {
  env?: NodeJS.ProcessEnv;
  isPackaged?: boolean;
  homedir?: string;
}

export interface DesktopProfileContext {
  profile: DataProfile;
  dataHomePath: string;
  paths: ProfilePaths;
  ports: DefaultPorts;
  /** Window/menu/app name; includes a profile suffix outside production. */
  appName: string;
  isDevelopment: boolean;
}

const PROFILE_SUFFIX: Record<DataProfile, string> = {
  production: '',
  development: 'Development',
  test: 'Test',
};

export function resolveDesktopProfile(options: DesktopProfileOptions = {}): DesktopProfileContext {
  const env = options.env ?? process.env;
  const profile = resolveProfile({ env, isPackaged: options.isPackaged });
  const dataHomePath = resolveDataHome(env, options.homedir);
  const paths = profilePaths(dataHomePath, profile);
  const suffix = PROFILE_SUFFIX[profile];

  return {
    profile,
    dataHomePath,
    paths,
    ports: defaultPorts(profile, 'desktop'),
    appName: suffix ? `Capture Browser (${suffix})` : 'Capture Browser',
    isDevelopment: profile !== 'production',
  };
}

/**
 * Create the Electron userData directory with owner-only permissions.
 */
export function prepareDesktopUserData(context: DesktopProfileContext): string {
  fs.mkdirSync(context.paths.userDataPath, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(context.paths.userDataPath, 0o700);
  } catch {
    // Best-effort on filesystems without POSIX permissions.
  }
  return context.paths.userDataPath;
}

/**
 * Compare the profile reported by the backend handshake with the expected one.
 * Returns a readable error message on mismatch, or null when it matches.
 */
export function verifyBackendProfile(expected: DataProfile, reported: unknown): string | null {
  if (typeof reported !== 'string' || reported.length === 0) {
    return `Backend did not report its data profile; expected "${expected}"`;
  }
  if (reported !== expected) {
    return `Backend profile mismatch: desktop expects "${expected}" but the backend serves "${reported}"`;
  }
  return null;
}
