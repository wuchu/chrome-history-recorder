/**
 * Shared paths for the development data tooling. These scripts always target
 * the development profile, never production.
 */

import {
  defaultPorts,
  ensureDataHome,
  ensureProfileData,
  profilePaths,
  resolveDataHome,
  type ProfilePaths,
} from '../../packages/vfs/src/profile';

export interface DevPathsOptions {
  home?: string;
  env?: NodeJS.ProcessEnv;
  homedir?: string;
}

export interface DevPaths {
  home: string;
  paths: ProfilePaths;
  ports: { ws: number; http: number };
}

export function resolveDevPaths(options: DevPathsOptions = {}): DevPaths {
  const env = options.env ?? process.env;
  const home = options.home ?? resolveDataHome(env, options.homedir);
  return {
    home,
    paths: profilePaths(home, 'development'),
    ports: defaultPorts('development', 'standalone'),
  };
}

export function ensureDevProfile(options: DevPathsOptions = {}): DevPaths {
  const resolved = resolveDevPaths(options);
  ensureDataHome(resolved.home);
  ensureProfileData(resolved.home, 'development');
  return resolved;
}
