/**
 * Backend utility-process environment.
 *
 * The profile is always passed explicitly so the backend never re-derives it.
 */

import path from 'node:path';
import type { DataProfile } from 'vfs';

export interface BackendSpawnEnvOptions {
  profile: DataProfile;
  dataHomePath: string;
  wsPort: number;
  httpPort: number;
  /** Existing process environment to inherit from. */
  baseEnv?: NodeJS.ProcessEnv;
  sqliteModule?: string;
  nodePath?: string;
  /**
   * A packaged desktop host is allowed to open production data; it forwards
   * the double opt-in the backend requires from non-packaged binaries.
   */
  allowRealData?: boolean;
}

export function buildBackendSpawnEnv(options: BackendSpawnEnvOptions): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...(options.baseEnv ?? process.env),
    BMR_PROFILE: options.profile,
    BMR_HOME: options.dataHomePath,
    VFS_WS_PORT: String(options.wsPort),
    VFS_HTTP_PORT: String(options.httpPort),
  };

  if (options.sqliteModule) {
    env.VFS_SQLITE_MODULE = options.sqliteModule;
  }

  if (options.allowRealData && options.profile === 'production') {
    env.BMR_ALLOW_REAL_DATA = '1';
  }

  if (options.nodePath) {
    env.NODE_PATH = [options.nodePath, env.NODE_PATH].filter(Boolean).join(path.delimiter);
  }

  return env;
}
