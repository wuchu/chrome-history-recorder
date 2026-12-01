import { createRequire } from 'node:module';
import type Database from 'better-sqlite3';
import type { DatabaseConstructor } from './run-store';

const requireNative = createRequire(__filename);

/**
 * The desktop main and utility processes use the Electron-ABI copy of
 * better-sqlite3. The Node-ABI copy stays available for Vitest and the backend.
 */
export function loadElectronDatabaseConstructor(): DatabaseConstructor {
  const modulePath = requireNative.resolve('better-sqlite3-electron');
  return requireNative(modulePath) as typeof Database;
}
