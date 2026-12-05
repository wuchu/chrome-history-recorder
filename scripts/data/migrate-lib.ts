/**
 * One-time production data migration.
 *
 * Moves the pre-profile locations (legacy launcher config, workspace, Electron
 * userData) into `<home>/production`. The migration is explicit, verified, and
 * keeps every source for rollback. Nothing is deleted automatically.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  DATA_HOME_LAYOUT_VERSION,
  WORKSPACE_MARKER_FILE,
  ensureDataHome,
  profilePaths,
  resolveDataHome,
  writeWorkspaceMarker,
  type DataProfile,
} from '../../packages/vfs/src/profile';

export const MIGRATION_STATE_VERSION = 1;
export const MIGRATION_LOCK_FILE = 'migration.lock';
export const MIGRATION_STATE_FILE = 'migration-state.json';

const LEGACY_APP_DIR = 'browser-media-recorder';
const LEGACY_USER_DATA_DIR = 'desktop';
const APP_VERSION = '0.4.0';

export interface MigrationPaths {
  home: string;
  productionRoot: string;
  productionWorkspace: string;
  productionUserData: string;
  productionLauncher: string;
  legacyLauncher: string;
  legacyUserData: string;
  lockFile: string;
  stateFile: string;
}

export type MigrationMode = 'rename' | 'copy';

export interface MigrationState {
  version: number;
  status: 'in-progress' | 'complete';
  startedAt: string;
  updatedAt: string;
  mode: MigrationMode;
  source: {
    launcherPath: string | null;
    workspacePath: string;
    userDataPath: string | null;
  };
  destination: {
    workspacePath: string;
    userDataPath: string;
    launcherPath: string;
  };
  baseline?: {
    fileCount: number;
    totalBytes: number;
    blobCount: number;
    blobBytes: number;
  };
  steps: {
    skeleton?: boolean;
    workspace?: 'started' | 'done';
    userData?: 'started' | 'done';
    verified?: boolean;
    launcher?: boolean;
  };
  verification?: VerificationSummary;
}

export interface VerificationSummary {
  blobCount: number;
  blobBytes: number;
  sampled: number;
  integrity: string;
  quickCheck: string;
}

export interface MigrationPlan {
  paths: MigrationPaths;
  sourceWorkspace: string;
  sourceUserData: string | null;
  sourceLauncher: string | null;
  workspaceExists: boolean;
  workspaceMode: MigrationMode;
  workspaceBytes: number;
  userDataBytes: number;
  freeBytes: number | null;
  enoughSpace: boolean;
  alreadyComplete: boolean;
  state: MigrationState | null;
}

export class MigrationError extends Error {
  readonly hint?: string;

  constructor(message: string, hint?: string) {
    super(message);
    this.name = 'MigrationError';
    this.hint = hint;
  }
}

export interface MigrationOptions {
  home?: string;
  env?: NodeJS.ProcessEnv;
  homedir?: string;
  platform?: NodeJS.Platform;
  dryRun?: boolean;
  resume?: boolean;
  now?: Date;
  /** Health probe; tests inject a deterministic result. */
  isBackendUp?: (url: string) => Promise<boolean>;
  /** Workspace verification; tests may force a failure. */
  verifyWorkspace?: typeof verifyWorkspace;
  /** WAL freshness window in milliseconds. */
  walWindowMs?: number;
}

export interface MigrationReport {
  home: string;
  sourceWorkspace: string;
  sourceUserData: string | null;
  destinationWorkspace: string;
  destinationUserData: string;
  mode: MigrationMode;
  workspaceMoved: boolean;
  userDataCopied: boolean;
  verification: VerificationSummary | null;
  launcherWritten: boolean;
  legacyLauncherPreserved: boolean;
  stateFile: string;
  rollback: string[];
}

function timestamp(date: Date): string {
  return date.toISOString();
}

export function resolveMigrationPaths(options: MigrationOptions = {}): MigrationPaths {
  const env = options.env ?? process.env;
  const homedir = options.homedir ?? os.homedir();
  const home = options.home ?? resolveDataHome(env, homedir);
  const production = profilePaths(home, 'production');

  return {
    home,
    productionRoot: production.root,
    productionWorkspace: production.workspacePath,
    productionUserData: production.userDataPath,
    productionLauncher: production.launcherPath,
    legacyLauncher: resolveLegacyLauncherPath({
      platform: options.platform,
      env,
      homedir,
    }),
    legacyUserData: resolveLegacyUserDataPath({
      platform: options.platform,
      env,
      homedir,
    }),
    lockFile: path.join(home, MIGRATION_LOCK_FILE),
    stateFile: path.join(home, MIGRATION_STATE_FILE),
  };
}

export interface PlatformPathsOptions {
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  homedir?: string;
}

export function resolveLegacyLauncherPath(options: PlatformPathsOptions = {}): string {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const homedir = options.homedir ?? os.homedir();

  if (platform === 'darwin') {
    return path.join(homedir, 'Library', 'Application Support', LEGACY_APP_DIR, 'config.json');
  }
  if (platform === 'win32') {
    const appData = env.APPDATA?.trim() || path.join(homedir, 'AppData', 'Roaming');
    return path.join(appData, LEGACY_APP_DIR, 'config.json');
  }
  const configHome = env.XDG_CONFIG_HOME?.trim() || path.join(homedir, '.config');
  return path.join(configHome, LEGACY_APP_DIR, 'config.json');
}

export function resolveLegacyUserDataPath(options: PlatformPathsOptions = {}): string {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const homedir = options.homedir ?? os.homedir();

  if (platform === 'darwin') {
    return path.join(homedir, 'Library', 'Application Support', LEGACY_USER_DATA_DIR);
  }
  if (platform === 'win32') {
    const appData = env.APPDATA?.trim() || path.join(homedir, 'AppData', 'Roaming');
    return path.join(appData, LEGACY_USER_DATA_DIR);
  }
  const configHome = env.XDG_CONFIG_HOME?.trim() || path.join(homedir, '.config');
  return path.join(configHome, LEGACY_USER_DATA_DIR);
}

export function readLegacyWorkspacePath(launcherPath: string): string | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(launcherPath, 'utf-8')) as {
      workspacePath?: unknown;
    };
    return typeof parsed.workspacePath === 'string' && parsed.workspacePath.trim()
      ? parsed.workspacePath.trim()
      : null;
  } catch {
    return null;
  }
}

/** Cheap recursive walk returning file count and total bytes. */
export function measureDirectory(dirPath: string): { fileCount: number; totalBytes: number } {
  let fileCount = 0;
  let totalBytes = 0;
  if (!fs.existsSync(dirPath)) return { fileCount, totalBytes };

  const stack = [dirPath];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        fileCount += 1;
        totalBytes += fs.statSync(full).size;
      }
    }
  }
  return { fileCount, totalBytes };
}

export function nearestExisting(pathValue: string): string {
  let current = path.resolve(pathValue);
  for (let depth = 0; depth < 128; depth += 1) {
    if (fs.existsSync(current)) return current;
    const parent = path.dirname(current);
    if (parent === current) return current;
    current = parent;
  }
  return current;
}

export function freeBytesAt(pathValue: string): number | null {
  if (typeof fs.statfsSync !== 'function') return null;
  try {
    const stats = fs.statfsSync(nearestExisting(pathValue));
    return Number(stats.bavail) * Number(stats.bsize);
  } catch {
    return null;
  }
}

export function sameDevice(a: string, b: string): boolean {
  try {
    return fs.statSync(nearestExisting(a)).dev === fs.statSync(nearestExisting(b)).dev;
  } catch {
    return false;
  }
}

export function readMigrationState(stateFile: string): MigrationState | null {
  if (!fs.existsSync(stateFile)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf-8')) as Partial<MigrationState>;
    if (parsed.status !== 'in-progress' && parsed.status !== 'complete') return null;
    return parsed as MigrationState;
  } catch {
    return null;
  }
}

export function writeMigrationState(stateFile: string, state: MigrationState): void {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true, mode: 0o700 });
  const tempPath = `${stateFile}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tempPath, stateFile);
}

function writeJsonFile(filePath: string, value: unknown, mode = 0o600): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(value, null, 2)}\n`, { mode });
  fs.renameSync(tempPath, filePath);
}

export function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function readLock(lockFile: string): { pid?: number; startedAt?: string } | null {
  try {
    return JSON.parse(fs.readFileSync(lockFile, 'utf-8')) as { pid?: number; startedAt?: string };
  } catch {
    return null;
  }
}

function acquireLock(lockFile: string, now: Date): void {
  fs.mkdirSync(path.dirname(lockFile), { recursive: true, mode: 0o700 });
  if (fs.existsSync(lockFile)) {
    const lock = readLock(lockFile);
    if (lock?.pid && isProcessAlive(lock.pid)) {
      throw new MigrationError(
        `Another migration is running (pid ${lock.pid}, started ${lock.startedAt ?? 'unknown'})`,
        `Wait for it to finish or remove ${lockFile} if the process is gone.`
      );
    }
    fs.rmSync(lockFile, { force: true });
  }

  try {
    fs.writeFileSync(
      lockFile,
      `${JSON.stringify({ pid: process.pid, startedAt: timestamp(now) }, null, 2)}\n`,
      { flag: 'wx', mode: 0o600 }
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new MigrationError(`Migration lock ${lockFile} appeared concurrently`);
    }
    throw error;
  }
}

function releaseLock(lockFile: string, pid: number): void {
  const lock = readLock(lockFile);
  if (lock?.pid === pid) {
    fs.rmSync(lockFile, { force: true });
  }
}

/** Ports checked before migration: production/development, standalone/desktop. */
export const GUARDED_PORTS = [8765, 8766, 9765, 9766, 18765, 18766, 18775, 18776];

async function defaultBackendProbe(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(750) });
    return response.ok;
  } catch {
    return false;
  }
}

export async function detectRunningBackends(
  probe: (url: string) => Promise<boolean> = defaultBackendProbe
): Promise<string[]> {
  const answering: string[] = [];
  await Promise.all(
    GUARDED_PORTS.map(async (port) => {
      for (const face of ['', '/health']) {
        const url = `http://127.0.0.1:${port}${face}`;
        if (await probe(url)) {
          answering.push(url);
          return;
        }
      }
    })
  );
  return answering.sort();
}

export function detectRecentWalActivity(
  workspacePath: string,
  now: Date,
  windowMs = 5 * 60 * 1000
): string | null {
  for (const name of ['vfs.db-wal', 'vfs.db-shm']) {
    const file = path.join(workspacePath, name);
    try {
      const stats = fs.statSync(file);
      const age = now.getTime() - stats.mtimeMs;
      if (age >= 0 && age <= windowMs) {
        return `${file} was modified ${Math.round(age / 1000)}s ago`;
      }
    } catch {
      // Missing file is fine.
    }
  }
  return null;
}

function hasEntries(dirPath: string): boolean {
  try {
    return fs.readdirSync(dirPath).length > 0;
  } catch {
    return false;
  }
}

export function buildPlan(options: MigrationOptions = {}): MigrationPlan {
  const paths = resolveMigrationPaths(options);
  const state = readMigrationState(paths.stateFile);
  const sourceLauncher = fs.existsSync(paths.legacyLauncher) ? paths.legacyLauncher : null;
  const legacyWorkspace = sourceLauncher ? readLegacyWorkspacePath(sourceLauncher) : null;
  const sourceWorkspace = path.resolve(
    legacyWorkspace || path.join(options.homedir ?? os.homedir(), '.vfs-workspace')
  );
  const sourceUserData = fs.existsSync(paths.legacyUserData) ? paths.legacyUserData : null;

  const workspaceExists = fs.existsSync(sourceWorkspace);
  const workspaceBytes = workspaceExists ? measureDirectory(sourceWorkspace).totalBytes : 0;
  const userDataBytes = sourceUserData ? measureDirectory(sourceUserData).totalBytes : 0;
  const freeBytes = freeBytesAt(paths.home);
  const mode: MigrationMode = workspaceExists
    ? sameDevice(sourceWorkspace, paths.productionWorkspace)
      ? 'rename'
      : 'copy'
    : 'rename';

  const required = mode === 'copy' ? workspaceBytes + userDataBytes : userDataBytes;
  const enoughSpace = freeBytes == null || freeBytes >= required;

  return {
    paths,
    sourceWorkspace,
    sourceUserData,
    sourceLauncher,
    workspaceExists,
    workspaceMode: mode,
    workspaceBytes,
    userDataBytes,
    freeBytes,
    enoughSpace,
    alreadyComplete: state?.status === 'complete',
    state,
  };
}

function blobSummary(workspacePath: string): { blobCount: number; blobBytes: number } {
  const blobs = path.join(workspacePath, 'blobs');
  const measured = measureDirectory(blobs);
  return { blobCount: measured.fileCount, blobBytes: measured.totalBytes };
}

export function listBlobFiles(workspacePath: string): string[] {
  const blobs = path.join(workspacePath, 'blobs');
  if (!fs.existsSync(blobs)) return [];
  return fs
    .readdirSync(blobs)
    .filter((name) => {
      try {
        return fs.statSync(path.join(blobs, name)).isFile();
      } catch {
        return false;
      }
    })
    .sort();
}

export function sampleNames(names: string[], limit = 20): string[] {
  if (names.length <= limit) return [...names];
  const step = Math.ceil(names.length / limit);
  const sampled: string[] = [];
  for (let index = 0; index < names.length && sampled.length < limit; index += step) {
    sampled.push(names[index]);
  }
  return sampled;
}

function sha256(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function checkDatabase(dbPath: string): { integrity: string; quickCheck: string } {
  if (!fs.existsSync(dbPath)) {
    return { integrity: 'missing', quickCheck: 'missing' };
  }

  // Loaded lazily so `--dry-run` works on Node builds without node:sqlite.
  const sqlite = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
  const db = new sqlite.DatabaseSync(dbPath, { readOnly: true });
  try {
    const integrityRow = db.prepare('PRAGMA integrity_check').get() as
      | Record<string, unknown>
      | undefined;
    const quickRow = db.prepare('PRAGMA quick_check').get() as Record<string, unknown> | undefined;
    const integrity = String(Object.values(integrityRow ?? {})[0] ?? 'unknown');
    const quickCheck = String(Object.values(quickRow ?? {})[0] ?? 'unknown');
    return { integrity, quickCheck };
  } finally {
    db.close();
  }
}

export function verifyWorkspace(
  sourceWorkspace: string,
  destinationWorkspace: string,
  baseline: { blobCount: number; blobBytes: number }
): VerificationSummary {
  const destination = blobSummary(destinationWorkspace);
  if (
    destination.blobCount !== baseline.blobCount ||
    destination.blobBytes !== baseline.blobBytes
  ) {
    throw new MigrationError(
      `Blob verification failed: expected ${baseline.blobCount} files / ${baseline.blobBytes} bytes, found ${destination.blobCount} / ${destination.blobBytes}`
    );
  }

  const destinationNames = listBlobFiles(destinationWorkspace);
  const sampledNames = sampleNames(destinationNames);
  const sourceExists = fs.existsSync(sourceWorkspace) && sourceWorkspace !== destinationWorkspace;

  for (const name of sampledNames) {
    const destinationFile = path.join(destinationWorkspace, 'blobs', name);
    const hash = sha256(destinationFile);
    if (sourceExists) {
      const sourceFile = path.join(sourceWorkspace, 'blobs', name);
      if (!fs.existsSync(sourceFile)) {
        throw new MigrationError(`Sampled blob ${name} is missing from the source`);
      }
      if (sha256(sourceFile) !== hash) {
        throw new MigrationError(`Sampled blob ${name} differs between source and destination`);
      }
    }
  }

  const { integrity, quickCheck } = checkDatabase(path.join(destinationWorkspace, 'vfs.db'));
  if (integrity !== 'ok') {
    throw new MigrationError(`SQLite integrity_check failed: ${integrity}`);
  }
  if (quickCheck !== 'ok') {
    throw new MigrationError(`SQLite quick_check failed: ${quickCheck}`);
  }

  return {
    blobCount: destination.blobCount,
    blobBytes: destination.blobBytes,
    sampled: sampledNames.length,
    integrity,
    quickCheck,
  };
}

function copyDirectory(
  source: string,
  destination: string,
  options: { merge?: boolean; label?: string } = {}
): number {
  let copied = 0;
  if (!options.merge && fs.existsSync(destination) && hasEntries(destination)) {
    throw new MigrationError(`Destination ${destination} is not empty`);
  }
  fs.mkdirSync(destination, { recursive: true, mode: 0o700 });

  const stack: Array<{ from: string; to: string }> = [{ from: source, to: destination }];
  while (stack.length > 0) {
    const { from, to } = stack.pop() as { from: string; to: string };
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      const sourcePath = path.join(from, entry.name);
      const destinationPath = path.join(to, entry.name);
      if (entry.isDirectory()) {
        fs.mkdirSync(destinationPath, { recursive: true, mode: 0o700 });
        stack.push({ from: sourcePath, to: destinationPath });
      } else if (entry.isFile()) {
        fs.copyFileSync(sourcePath, destinationPath);
        copied += 1;
        if (copied % 200 === 0) {
          process.stdout.write(`\r  copying ${options.label ?? 'files'}: ${copied} files`);
        }
      }
    }
  }
  if (copied >= 200) process.stdout.write('\n');
  return copied;
}

function writeProfileManifest(productionRoot: string, now: Date): void {
  const manifestPath = path.join(productionRoot, 'profile.json');
  if (fs.existsSync(manifestPath)) return;
  writeJsonFile(manifestPath, {
    kind: 'production' satisfies DataProfile,
    createdAt: timestamp(now),
    appVersion: APP_VERSION,
  });
}

function checkNonEmptyDestination(
  destination: string,
  state: MigrationState | null,
  step: 'workspace' | 'userData'
): void {
  if (!fs.existsSync(destination) || !hasEntries(destination)) return;
  const recorded = state?.steps[step];
  if (recorded === 'started' || recorded === 'done') return;
  throw new MigrationError(
    `Destination ${destination} is not empty and no matching partial migration is recorded`,
    'Move the existing directory away or use --resume after inspecting migration-state.json.'
  );
}

function writeCompatibilityLauncher(legacyPath: string, workspacePath: string, now: Date): void {
  writeJsonFile(legacyPath, {
    version: 1,
    workspacePath,
    migratedAt: timestamp(now),
  });
}

/**
 * Run the migration. With `dryRun` this only builds and returns the plan.
 */
export async function runMigration(
  options: MigrationOptions = {}
): Promise<MigrationPlan | MigrationReport> {
  const now = options.now ?? new Date();
  const plan = buildPlan(options);
  const { paths } = plan;

  if (plan.alreadyComplete) {
    return plan;
  }

  if (options.dryRun) {
    return plan;
  }

  const probe = options.isBackendUp ?? defaultBackendProbe;
  const answering = await detectRunningBackends(probe);
  if (answering.length > 0) {
    throw new MigrationError(
      `A backend is still answering at ${answering.join(', ')}`,
      'Stop the desktop app and any `pnpm dev:extension-app` backend, then rerun.'
    );
  }

  const wal = detectRecentWalActivity(plan.sourceWorkspace, now, options.walWindowMs);
  if (wal) {
    throw new MigrationError(
      `The workspace database looks active: ${wal}`,
      'Close the app and wait for the WAL files to settle before migrating.'
    );
  }

  const recordedWorkspace = plan.state?.steps.workspace;
  const resumingMovedWorkspace =
    !plan.workspaceExists &&
    fs.existsSync(paths.productionWorkspace) &&
    (recordedWorkspace === 'started' || recordedWorkspace === 'done');

  if (!plan.workspaceExists && !resumingMovedWorkspace) {
    throw new MigrationError(
      `Source workspace ${plan.sourceWorkspace} does not exist`,
      'Check the legacy launcher config or pass the correct data home with BMR_HOME.'
    );
  }

  const mode: MigrationMode = plan.workspaceMode;
  if (mode === 'copy' && !plan.enoughSpace) {
    throw new MigrationError(
      `Not enough free space at ${paths.home}: ${plan.freeBytes ?? 0} bytes available, ${plan.workspaceBytes + plan.userDataBytes} required`
    );
  }

  // Refuse a pre-existing destination before touching the filesystem.
  const sourceIsDestination =
    path.resolve(plan.sourceWorkspace) === path.resolve(paths.productionWorkspace);
  if (
    !sourceIsDestination &&
    hasEntries(paths.productionWorkspace) &&
    plan.state?.steps.workspace === undefined
  ) {
    throw new MigrationError(
      `Destination ${paths.productionWorkspace} is not empty and no migration state records it`,
      'Move the existing directory away or use --resume after inspecting migration-state.json.'
    );
  }
  if (
    plan.sourceUserData &&
    path.resolve(plan.sourceUserData) !== path.resolve(paths.productionUserData) &&
    hasEntries(paths.productionUserData) &&
    plan.state?.steps.userData === undefined
  ) {
    throw new MigrationError(
      `Destination ${paths.productionUserData} is not empty and no migration state records it`,
      'Move the existing directory away or use --resume after inspecting migration-state.json.'
    );
  }

  acquireLock(paths.lockFile, now);
  let state = plan.state;
  try {
    if (!state || state.status === 'complete') {
      state = {
        version: MIGRATION_STATE_VERSION,
        status: 'in-progress',
        startedAt: timestamp(now),
        updatedAt: timestamp(now),
        mode,
        source: {
          launcherPath: plan.sourceLauncher,
          workspacePath: plan.sourceWorkspace,
          userDataPath: plan.sourceUserData,
        },
        destination: {
          workspacePath: paths.productionWorkspace,
          userDataPath: paths.productionUserData,
          launcherPath: paths.productionLauncher,
        },
        steps: {},
      };
    } else if (options.resume) {
      state.updatedAt = timestamp(now);
      state.mode = mode;
    }

    ensureDataHome(paths.home);

    // 1. Production skeleton.
    fs.mkdirSync(paths.productionRoot, { recursive: true, mode: 0o700 });
    fs.mkdirSync(paths.productionUserData, { recursive: true, mode: 0o700 });
    writeProfileManifest(paths.productionRoot, now);
    state.steps.skeleton = true;
    state.updatedAt = timestamp(now);
    writeMigrationState(paths.stateFile, state);

    // 2. Workspace (rename on the same volume, copy otherwise).
    const alreadyMigrated =
      path.resolve(plan.sourceWorkspace) === path.resolve(paths.productionWorkspace) &&
      plan.workspaceExists;
    if (!alreadyMigrated) {
      checkNonEmptyDestination(paths.productionWorkspace, plan.state, 'workspace');
      if (!state.baseline) {
        if (fs.existsSync(plan.sourceWorkspace)) {
          const measured = measureDirectory(plan.sourceWorkspace);
          const blobs = blobSummary(plan.sourceWorkspace);
          state.baseline = { ...measured, ...blobs };
        } else {
          state.baseline = {
            fileCount: 0,
            totalBytes: 0,
            ...blobSummary(paths.productionWorkspace),
          };
        }
        writeMigrationState(paths.stateFile, state);
      }

      if (state.steps.workspace !== 'done') {
        state.steps.workspace = 'started';
        state.updatedAt = timestamp(now);
        writeMigrationState(paths.stateFile, state);

        if (mode === 'rename') {
          // A resumed rename may find the source already moved.
          if (fs.existsSync(plan.sourceWorkspace)) {
            fs.mkdirSync(path.dirname(paths.productionWorkspace), { recursive: true, mode: 0o700 });
            fs.renameSync(plan.sourceWorkspace, paths.productionWorkspace);
          }
        } else {
          copyDirectory(plan.sourceWorkspace, paths.productionWorkspace, {
            merge: plan.state?.steps.workspace === 'started',
            label: 'workspace files',
          });
        }
      }
    } else if (!state.baseline) {
      const blobs = blobSummary(paths.productionWorkspace);
      state.baseline = { fileCount: 0, totalBytes: 0, ...blobs };
      writeMigrationState(paths.stateFile, state);
    }

    // 3. Legacy Electron userData is copied, never moved.
    let userDataCopied = false;
    if (
      plan.sourceUserData &&
      path.resolve(plan.sourceUserData) !== path.resolve(paths.productionUserData)
    ) {
      checkNonEmptyDestination(paths.productionUserData, plan.state, 'userData');
      state.steps.userData = 'started';
      state.updatedAt = timestamp(now);
      writeMigrationState(paths.stateFile, state);
      copyDirectory(plan.sourceUserData, paths.productionUserData, {
        merge: true,
        label: 'user-data files',
      });
      userDataCopied = true;
    }
    state.steps.userData = 'done';
    state.updatedAt = timestamp(now);
    writeMigrationState(paths.stateFile, state);

    // 4. Verify before switching anything.
    const baseline = state.baseline ?? {
      fileCount: 0,
      totalBytes: 0,
      ...blobSummary(paths.productionWorkspace),
    };
    const verify = options.verifyWorkspace ?? verifyWorkspace;
    const verification = verify(plan.sourceWorkspace, paths.productionWorkspace, baseline);
    state.verification = verification;
    state.steps.verified = true;
    state.steps.workspace = 'done';
    state.updatedAt = timestamp(now);
    writeMigrationState(paths.stateFile, state);

    // 5. Marker + launcher switch. The old launcher is preserved inside the
    //    production subtree before the compatibility file replaces it.
    writeWorkspaceMarker(paths.productionWorkspace, 'production');
    let legacyLauncherPreserved = false;
    if (plan.sourceLauncher) {
      fs.copyFileSync(plan.sourceLauncher, path.join(paths.productionRoot, 'config.json.legacy'));
      legacyLauncherPreserved = true;
    }

    writeJsonFile(paths.productionLauncher, {
      version: 1,
      workspacePath: paths.productionWorkspace,
      profile: 'production' satisfies DataProfile,
    });

    let launcherWritten = false;
    if (plan.sourceLauncher) {
      writeCompatibilityLauncher(plan.sourceLauncher, paths.productionWorkspace, now);
      launcherWritten = true;
    }

    state.steps.launcher = true;
    state.status = 'complete';
    state.updatedAt = timestamp(now);
    writeMigrationState(paths.stateFile, state);

    return {
      home: paths.home,
      sourceWorkspace: plan.sourceWorkspace,
      sourceUserData: plan.sourceUserData,
      destinationWorkspace: paths.productionWorkspace,
      destinationUserData: paths.productionUserData,
      mode,
      workspaceMoved: true,
      userDataCopied,
      verification,
      launcherWritten,
      legacyLauncherPreserved,
      stateFile: paths.stateFile,
      rollback: rollbackInstructions(state, plan.sourceWorkspace),
    };
  } finally {
    releaseLock(paths.lockFile, process.pid);
  }
}

export function rollbackInstructions(state: MigrationState, sourceWorkspace: string): string[] {
  const lines = [
    `Stop the app before rolling back.`,
    `1. Move ${state.destination.workspacePath} back to ${sourceWorkspace}.`,
  ];
  if (state.source.launcherPath) {
    lines.push(
      `2. Restore ${path.join(state.destination.workspacePath, '..', 'config.json.legacy')} over ${state.source.launcherPath}.`
    );
  }
  if (state.source.userDataPath) {
    lines.push(
      `3. Optionally move ${state.destination.userDataPath} contents back to ${state.source.userDataPath}.`
    );
  }
  lines.push(
    `4. Remove ${path.join(state.destination.workspacePath, '..')} metadata; nothing is deleted automatically.`
  );
  return lines;
}

export function formatPlan(plan: MigrationPlan): string {
  const lines = [
    'Migration plan (dry run: no filesystem writes)',
    `  data home          ${plan.paths.home}`,
    `  legacy launcher    ${plan.sourceLauncher ?? '(missing)'}`,
    `  source workspace   ${plan.sourceWorkspace}${plan.workspaceExists ? '' : ' (missing)'}`,
    `  destination        ${plan.paths.productionWorkspace}`,
    `  source user data   ${plan.sourceUserData ?? '(missing)'}`,
    `  user data dest     ${plan.paths.productionUserData}`,
    `  workspace mode     ${plan.workspaceMode}`,
    `  workspace size     ${plan.workspaceBytes} bytes`,
    `  user data size     ${plan.userDataBytes} bytes`,
    `  free space         ${plan.freeBytes == null ? 'unknown' : `${plan.freeBytes} bytes`}`,
    `  space check        ${plan.enoughSpace ? 'ok' : 'INSUFFICIENT'}`,
    `  migration state    ${plan.state?.status ?? 'none'}`,
    '  verification       blob count/bytes, sampled SHA-256 (max 20), PRAGMA integrity_check + quick_check',
  ];
  if (plan.alreadyComplete) {
    lines.push('  status             already complete; nothing would change');
  }
  return lines.join('\n');
}

export function formatReport(report: MigrationReport): string {
  const lines = [
    'Migration complete',
    `  data home          ${report.home}`,
    `  workspace          ${report.destinationWorkspace}`,
    `  workspace mode     ${report.mode}`,
    `  user data          ${report.destinationUserData}${report.userDataCopied ? ' (copied)' : ' (already in place)'}`,
    `  legacy launcher    ${report.legacyLauncherPreserved ? 'preserved as config.json.legacy' : 'not present'}`,
    `  compatibility      ${report.launcherWritten ? 'written' : 'not written'}`,
  ];
  if (report.verification) {
    lines.push(
      `  verified           ${report.verification.blobCount} blobs / ${report.verification.blobBytes} bytes, ${report.verification.sampled} SHA-256 samples`,
      `  sqlite             integrity_check=${report.verification.integrity}, quick_check=${report.verification.quickCheck}`
    );
  }
  lines.push(`  state              ${report.stateFile}`);
  lines.push('Rollback:');
  for (const line of report.rollback) {
    lines.push(`  ${line}`);
  }
  return lines.join('\n');
}

export { DATA_HOME_LAYOUT_VERSION, WORKSPACE_MARKER_FILE };
