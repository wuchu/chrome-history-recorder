/**
 * Data profile resolution and workspace isolation.
 *
 * A profile is resolved exactly once per process and every durable path is
 * derived from it. Workspaces carry a marker file and are admitted by a
 * profile-specific matrix before they can be opened.
 *
 * This module is intentionally free of native or transport dependencies so it
 * can be shared by the vfs library, the app backend, and the desktop host.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';

export const DATA_HOME_DIR_NAME = '.capture-browser';
export const DATA_HOME_LAYOUT_VERSION = 1;
export const WORKSPACE_MARKER_FILE = '.workspace-profile.json';

export type DataProfile = 'production' | 'development' | 'test';
export type ProductFace = 'desktop' | 'standalone';
export type DataProfileSource = 'desktop' | 'app' | 'test';

export const DATA_PROFILES: readonly DataProfile[] = ['production', 'development', 'test'];

export type ProfileErrorCode =
  | 'invalid-profile'
  | 'opt-in-required'
  | 'invalid-layout'
  | 'layout-version'
  | 'invalid-marker'
  | 'marker-mismatch'
  | 'marker-missing'
  | 'containment'
  | 'missing-data-home';

export class ProfileIsolationError extends Error {
  readonly code: ProfileErrorCode;

  constructor(code: ProfileErrorCode, message: string) {
    super(message);
    this.name = 'ProfileIsolationError';
    this.code = code;
  }
}

export function isDataProfile(value: unknown): value is DataProfile {
  return typeof value === 'string' && (DATA_PROFILES as readonly string[]).includes(value);
}

export interface ProfileContext {
  env?: NodeJS.ProcessEnv;
  isPackaged?: boolean;
  homedir?: string;
}

/**
 * Resolve the single data profile for this process.
 *
 * - An explicit valid `BMR_PROFILE` wins.
 * - Packaged builds default to production; everything else defaults to
 *   development.
 * - A non-packaged process asking for production must also set
 *   `BMR_ALLOW_REAL_DATA=1` (double opt-in).
 */
export function resolveProfile(context: ProfileContext = {}): DataProfile {
  const env = context.env ?? process.env;
  const explicit = env.BMR_PROFILE?.trim();

  if (explicit) {
    if (!isDataProfile(explicit)) {
      throw new ProfileIsolationError(
        'invalid-profile',
        `Invalid BMR_PROFILE "${explicit}"; supported values: ${DATA_PROFILES.join(', ')}`
      );
    }
    if (
      explicit === 'production' &&
      context.isPackaged !== true &&
      env.BMR_ALLOW_REAL_DATA?.trim() !== '1'
    ) {
      throw new ProfileIsolationError(
        'opt-in-required',
        'Opening production data from a non-packaged build requires BMR_ALLOW_REAL_DATA=1 in addition to BMR_PROFILE=production'
      );
    }
    return explicit;
  }

  return context.isPackaged === true ? 'production' : 'development';
}

export function expandHomePath(value: string, homedir: string = os.homedir()): string {
  if (value === '~') return homedir;
  if (value.startsWith('~/') || value.startsWith('~\\')) {
    return path.join(homedir, value.slice(2));
  }
  return value;
}

/**
 * Resolve the data home: `BMR_HOME` when set, otherwise
 * `~/.capture-browser`. Always returns an absolute path.
 */
export function resolveDataHome(
  env: NodeJS.ProcessEnv = process.env,
  homedir: string = os.homedir()
): string {
  const configured = env.BMR_HOME?.trim();
  const raw = configured
    ? expandHomePath(configured, homedir)
    : path.join(homedir, DATA_HOME_DIR_NAME);
  return path.resolve(raw);
}

export interface DataHomeLayout {
  version: number;
  createdAt: string;
}

export interface ProfileManifest {
  kind: DataProfile;
  createdAt: string;
  appVersion?: string;
}

export interface ProfilePaths {
  home: string;
  profile: DataProfile;
  root: string;
  manifestPath: string;
  launcherPath: string;
  userDataPath: string;
  workspacePath: string;
  archivePath?: string;
  extensionProfilePath?: string;
}

/**
 * Derive every profile-scoped path from the data home and profile kind.
 */
export function profilePaths(home: string, profile: DataProfile): ProfilePaths {
  const root = path.join(home, profile);
  const paths: ProfilePaths = {
    home,
    profile,
    root,
    manifestPath: path.join(root, 'profile.json'),
    launcherPath: path.join(root, 'launcher.json'),
    userDataPath: path.join(root, 'user-data'),
    workspacePath: path.join(root, 'workspace'),
  };

  if (profile === 'development') {
    paths.archivePath = path.join(root, 'archive');
    paths.extensionProfilePath = path.join(root, 'extension-profile');
  }

  return paths;
}

export interface DefaultPorts {
  ws: number;
  http: number;
  /** Loopback Chrome bridge port; desktop face only. */
  bridge?: number;
}

export function defaultPorts(profile: DataProfile, face: ProductFace): DefaultPorts {
  if (profile === 'test') {
    return face === 'desktop' ? { ws: 0, http: 0, bridge: 0 } : { ws: 0, http: 0 };
  }

  if (face === 'desktop') {
    if (profile === 'production') return { ws: 18765, http: 18766, bridge: 18768 };
    return { ws: 18775, http: 18776, bridge: 18778 };
  }

  return profile === 'production' ? { ws: 8765, http: 8766 } : { ws: 9765, http: 9766 };
}

function writeJsonFile(filePath: string, value: unknown): void {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
}

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
  }
}

export function readDataHomeLayout(home: string): DataHomeLayout | null {
  const layoutPath = path.join(home, 'layout.json');
  if (!fs.existsSync(layoutPath)) return null;

  try {
    const parsed = JSON.parse(fs.readFileSync(layoutPath, 'utf-8')) as Partial<DataHomeLayout>;
    const version = typeof parsed.version === 'number' ? parsed.version : NaN;
    if (!Number.isFinite(version)) {
      throw new ProfileIsolationError(
        'invalid-layout',
        `Invalid data home layout at ${layoutPath}: missing numeric version`
      );
    }
    return {
      version,
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
    };
  } catch (error) {
    if (error instanceof ProfileIsolationError) throw error;
    throw new ProfileIsolationError(
      'invalid-layout',
      `Invalid data home layout at ${layoutPath}: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

/**
 * Create the data home and its layout file when missing. Refuses a layout
 * version newer than this build understands.
 */
export function ensureDataHome(home: string): DataHomeLayout {
  ensureDir(home);

  const existing = readDataHomeLayout(home);
  if (existing) {
    if (existing.version > DATA_HOME_LAYOUT_VERSION) {
      throw new ProfileIsolationError(
        'layout-version',
        `Data home ${home} uses layout version ${existing.version}, but this build supports up to ${DATA_HOME_LAYOUT_VERSION}`
      );
    }
    return existing;
  }

  const layout: DataHomeLayout = {
    version: DATA_HOME_LAYOUT_VERSION,
    createdAt: new Date().toISOString(),
  };
  writeJsonFile(path.join(home, 'layout.json'), layout);
  return layout;
}

export function readProfileManifest(home: string, profile: DataProfile): ProfileManifest | null {
  const { manifestPath } = profilePaths(home, profile);
  if (!fs.existsSync(manifestPath)) return null;

  try {
    const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as Partial<ProfileManifest>;
    if (!isDataProfile(parsed.kind)) {
      throw new ProfileIsolationError(
        'invalid-marker',
        `Invalid profile manifest at ${manifestPath}: unsupported kind`
      );
    }
    if (parsed.kind !== profile) {
      throw new ProfileIsolationError(
        'marker-mismatch',
        `Profile manifest at ${manifestPath} declares ${parsed.kind}, expected ${profile}`
      );
    }
    return {
      kind: parsed.kind,
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
      ...(typeof parsed.appVersion === 'string' ? { appVersion: parsed.appVersion } : {}),
    };
  } catch (error) {
    if (error instanceof ProfileIsolationError) throw error;
    throw new ProfileIsolationError(
      'invalid-marker',
      `Invalid profile manifest at ${manifestPath}: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

/**
 * Create the profile subtree: profile manifest, user data, default workspace
 * with a marker, and (for development) archive and extension profile.
 * Idempotent and non-destructive.
 */
export function ensureProfileData(
  home: string,
  profile: DataProfile,
  options: { appVersion?: string } = {}
): ProfilePaths {
  ensureDataHome(home);
  const paths = profilePaths(home, profile);

  ensureDir(paths.root);
  ensureDir(paths.userDataPath);

  if (!fs.existsSync(paths.manifestPath)) {
    const manifest: ProfileManifest = {
      kind: profile,
      createdAt: new Date().toISOString(),
      ...(options.appVersion ? { appVersion: options.appVersion } : {}),
    };
    writeJsonFile(paths.manifestPath, manifest);
  } else {
    readProfileManifest(home, profile);
  }

  ensureDir(paths.workspacePath);
  const marker = readWorkspaceMarker(paths.workspacePath);
  if (!marker) {
    writeWorkspaceMarker(paths.workspacePath, profile);
  } else if (marker.profile !== profile) {
    throw new ProfileIsolationError(
      'marker-mismatch',
      `Workspace ${paths.workspacePath} is marked ${marker.profile}, expected ${profile}`
    );
  }

  if (paths.archivePath) ensureDir(paths.archivePath);
  if (paths.extensionProfilePath) ensureDir(paths.extensionProfilePath);

  return paths;
}

export interface WorkspaceMarker {
  profile: DataProfile;
  createdAt: string;
}

/**
 * Read the workspace marker. Missing markers return null; malformed markers
 * are refused rather than silently downgraded.
 */
export function readWorkspaceMarker(workspacePath: string): WorkspaceMarker | null {
  const markerPath = path.join(workspacePath, WORKSPACE_MARKER_FILE);
  if (!fs.existsSync(markerPath)) return null;

  try {
    const parsed = JSON.parse(fs.readFileSync(markerPath, 'utf-8')) as Partial<WorkspaceMarker>;
    if (!isDataProfile(parsed.profile)) {
      throw new ProfileIsolationError(
        'invalid-marker',
        `Invalid workspace marker at ${markerPath}: unsupported profile`
      );
    }
    return {
      profile: parsed.profile,
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : '',
    };
  } catch (error) {
    if (error instanceof ProfileIsolationError) throw error;
    throw new ProfileIsolationError(
      'invalid-marker',
      `Invalid workspace marker at ${markerPath}: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

export function writeWorkspaceMarker(workspacePath: string, profile: DataProfile): WorkspaceMarker {
  ensureDir(workspacePath);
  const marker: WorkspaceMarker = { profile, createdAt: new Date().toISOString() };
  const markerPath = path.join(workspacePath, WORKSPACE_MARKER_FILE);
  const tempPath = `${markerPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(marker, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tempPath, markerPath);
  return marker;
}

/**
 * Resolve a path for containment checks. Existing paths are fully resolved
 * (which follows symlinks); missing paths are anchored at their nearest
 * existing ancestor.
 */
export function resolveForContainment(target: string): string {
  let current = path.resolve(target);
  const tail: string[] = [];

  for (let depth = 0; depth < 64; depth += 1) {
    try {
      const real = fs.realpathSync(current);
      return path.join(real, ...tail.reverse());
    } catch {
      const parent = path.dirname(current);
      if (parent === current) {
        return path.resolve(target);
      }
      tail.push(path.basename(current));
      current = parent;
    }
  }

  return path.resolve(target);
}

function assertInside(child: string, parent: string, message: string): void {
  const relative = path.relative(parent, child);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new ProfileIsolationError('containment', message);
  }
}

export interface WorkspaceAdmissionOptions {
  workspacePath: string;
  profile: DataProfile;
  dataHome?: string;
  tmpDir?: string;
  /**
   * Require a workspace marker (default). Set false to validate placement and
   * marker compatibility for a workspace that will be initialized on start.
   */
  requireMarker?: boolean;
}

export interface WorkspaceAdmissionResult {
  marker: WorkspaceMarker | null;
  /** Production adopted an unmarked (legacy) workspace. */
  adopted: boolean;
  realPath: string;
}

/**
 * Apply the profile admission matrix. Throws `ProfileIsolationError` on a
 * marker mismatch, missing development/test marker, or containment violation.
 */
export function assertWorkspaceAdmitted(
  options: WorkspaceAdmissionOptions
): WorkspaceAdmissionResult {
  const workspacePath = path.resolve(options.workspacePath);
  const marker = readWorkspaceMarker(workspacePath);
  const realPath = resolveForContainment(workspacePath);

  if (marker && marker.profile !== options.profile) {
    throw new ProfileIsolationError(
      'marker-mismatch',
      `Workspace ${workspacePath} is marked ${marker.profile}, but the running profile is ${options.profile}`
    );
  }

  if (options.profile === 'production') {
    return { marker, adopted: marker === null, realPath };
  }

  if (options.profile === 'development') {
    if (!options.dataHome) {
      throw new ProfileIsolationError(
        'missing-data-home',
        'Development workspace admission requires the data home'
      );
    }
    const developmentRoot = resolveForContainment(path.join(options.dataHome, 'development'));
    assertInside(
      realPath,
      developmentRoot,
      `Development workspace ${workspacePath} must stay inside ${developmentRoot}`
    );
  } else {
    const tmpRoot = resolveForContainment(options.tmpDir ?? os.tmpdir());
    assertInside(realPath, tmpRoot, `Test workspace ${workspacePath} must stay inside ${tmpRoot}`);
  }

  if (!marker && options.requireMarker !== false) {
    throw new ProfileIsolationError(
      'marker-missing',
      `Workspace ${workspacePath} has no ${WORKSPACE_MARKER_FILE} marker for the ${options.profile} profile`
    );
  }

  return { marker, adopted: false, realPath };
}
