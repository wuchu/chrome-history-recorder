/**
 * Workspace path resolution and launcher configuration.
 *
 * The profile is resolved once by the app entry. Every path below is derived
 * from that profile: the launcher file lives at
 * `<data-home>/<profile>/launcher.json`, the default workspace at
 * `<data-home>/<profile>/workspace`, and every resolved workspace must pass
 * the profile admission rules before it is opened.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  WORKSPACE_MARKER_FILE,
  assertWorkspaceAdmitted,
  ensureProfileData,
  ensureWorkspace,
  expandHomePath,
  expandPath,
  getDefaultWorkspacePath,
  parseArgs,
  profilePaths,
  readWorkspaceMarker,
  resolveDataHome,
  resolveProfile,
  type DataProfile,
  type WorkspaceSource,
} from 'vfs';

const LAUNCHER_CONFIG_VERSION = 1;

type AppWorkspaceSource = WorkspaceSource | 'config';

interface LauncherConfig {
  version: number;
  workspacePath: string;
  profile: DataProfile;
}

export interface WorkspaceResolution {
  workspacePath: string;
  defaultPath: string;
  source: AppWorkspaceSource;
  launcherConfigPath: string;
  profile: DataProfile;
  dataHomePath: string;
}

export interface WorkspaceInfo {
  path: string;
  defaultPath: string;
  source: AppWorkspaceSource;
  profile: DataProfile;
  dataHomePath: string;
  /** Profile recorded in the workspace marker, or null when unmarked. */
  markerProfile: DataProfile | null;
  /** Populated when the marker exists but cannot be read. */
  markerError?: string;
  pendingPath?: string;
}

type WorkspaceErrorCode =
  | 'invalid-path'
  | 'forbidden-path'
  | 'parent-missing'
  | 'not-writable'
  | 'not-a-directory'
  | 'not-a-workspace'
  | 'volume-missing'
  | 'override-active'
  | 'profile-mismatch'
  | 'profile-containment'
  | 'missing-data-home';

export type { WorkspaceErrorCode };

export class WorkspaceConfigError extends Error {
  readonly code: WorkspaceErrorCode;
  /** Values interpolated into the Chinese `message`, for localized rendering. */
  readonly params?: Record<string, string>;

  constructor(code: WorkspaceErrorCode, messageText: string, params?: Record<string, string>) {
    super(messageText);
    this.name = 'WorkspaceConfigError';
    this.code = code;
    this.params = params;
  }
}

interface WorkspaceOptions {
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  homedir?: string;
  profile?: DataProfile;
  dataHome?: string;
  launcherConfigPath?: string;
}

interface ValidateWorkspaceOptions extends WorkspaceOptions {
  currentPath?: string;
}

export interface WorkspaceUpdateResult {
  pendingPath: string;
}

interface ResolvedContext {
  profile: DataProfile;
  dataHomePath: string;
}

function resolveContext(options: WorkspaceOptions = {}): ResolvedContext {
  const env = options.env ?? process.env;
  const profile = options.profile ?? resolveProfile({ env });
  const dataHomePath = options.dataHome ?? resolveDataHome(env, options.homedir);
  return { profile, dataHomePath };
}

/**
 * Resolve the profile-scoped launcher configuration path on every platform.
 */
export function getLauncherConfigPath(options: WorkspaceOptions = {}): string {
  if (options.launcherConfigPath) {
    return options.launcherConfigPath;
  }
  const { profile, dataHomePath } = resolveContext(options);
  return profilePaths(dataHomePath, profile).launcherPath;
}

/**
 * Read the launcher configuration. Missing, malformed, unreadable, or
 * profile-mismatched files are treated as "not configured". Legacy platform
 * launcher files are never read.
 */
export function readLauncherConfig(
  configPath = getLauncherConfigPath(),
  expectedProfile?: DataProfile
): LauncherConfig | null {
  try {
    if (!fs.existsSync(configPath)) {
      return null;
    }

    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as Partial<LauncherConfig>;
    const workspacePath =
      typeof parsed.workspacePath === 'string' ? parsed.workspacePath.trim() : '';
    if (!workspacePath) {
      return null;
    }

    const profile = parsed.profile;
    if (profile !== 'production' && profile !== 'development' && profile !== 'test') {
      console.warn(`[Workspace] Ignoring launcher config without a valid profile at ${configPath}`);
      return null;
    }
    if (expectedProfile && profile !== expectedProfile) {
      console.warn(
        `[Workspace] Ignoring launcher config at ${configPath}: profile ${profile} does not match ${expectedProfile}`
      );
      return null;
    }

    return {
      version: typeof parsed.version === 'number' ? parsed.version : LAUNCHER_CONFIG_VERSION,
      workspacePath,
      profile,
    };
  } catch (error) {
    console.warn(`[Workspace] Failed to read launcher config at ${configPath}:`, error);
    return null;
  }
}

/**
 * Atomically persist the launcher configuration with owner-only permissions.
 */
export function writeLauncherConfig(
  workspacePath: string,
  profile: DataProfile,
  configPath = getLauncherConfigPath({ profile })
): void {
  const dir = path.dirname(configPath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    // Permissions are best-effort on filesystems that do not model them.
  }

  const tempPath = path.join(dir, `.${path.basename(configPath)}.${process.pid}.${Date.now()}.tmp`);
  const payload: LauncherConfig = {
    version: LAUNCHER_CONFIG_VERSION,
    workspacePath,
    profile,
  };

  try {
    fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), { mode: 0o600 });
    fs.renameSync(tempPath, configPath);
  } catch (error) {
    try {
      if (fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
    } catch (cleanupError) {
      console.warn('[Workspace] Failed to clean up temporary config file:', cleanupError);
    }
    throw error;
  }
}

/**
 * Resolve the workspace path using CLI, environment, the profile launcher
 * configuration, then the profile default.
 */
export function resolveWorkspace(
  argv: string[],
  options: WorkspaceOptions = {}
): WorkspaceResolution {
  const env = options.env ?? process.env;
  const { profile, dataHomePath } = resolveContext(options);
  const launcherConfigPath = getLauncherConfigPath({ ...options, profile, dataHome: dataHomePath });
  const defaultPath =
    profile === 'test'
      ? getDefaultWorkspacePath({ profile, env, homedir: options.homedir })
      : profilePaths(dataHomePath, profile).workspacePath;
  const parsed = parseArgs(argv, env);

  const base = { defaultPath, launcherConfigPath, profile, dataHomePath };

  if (parsed.source !== 'default') {
    return { ...base, workspacePath: parsed.workspacePath, source: parsed.source };
  }

  const launcher = readLauncherConfig(launcherConfigPath, profile);
  if (launcher) {
    return {
      ...base,
      workspacePath: expandHomePath(launcher.workspacePath, options.homedir),
      source: 'config',
    };
  }

  return { ...base, workspacePath: defaultPath, source: 'default' };
}

function comparisonKey(value: string, platform: NodeJS.Platform): string {
  const resolved = path.resolve(value);
  return platform === 'darwin' || platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isSameOrInside(parent: string, child: string, platform: NodeJS.Platform): boolean {
  const relative = path.relative(comparisonKey(parent, platform), comparisonKey(child, platform));
  return !relative || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function assertWritable(target: string, messageText: string, params: Record<string, string>): void {
  try {
    fs.accessSync(target, fs.constants.W_OK);
  } catch {
    throw new WorkspaceConfigError('not-writable', messageText, params);
  }
}

/**
 * Validate a candidate workspace path. Returns the normalized absolute path.
 *
 * When `currentPath` is provided, paths equal to or inside the running
 * workspace are rejected. Startup validation omits it because the candidate is
 * the workspace being opened.
 */
export function validateWorkspaceTarget(
  target: string,
  options: ValidateWorkspaceOptions = {}
): string {
  const platform = options.platform ?? process.platform;
  const raw = target.trim();
  if (!raw) {
    throw new WorkspaceConfigError('invalid-path', '请输入工作区绝对路径');
  }

  const expanded = expandPath(raw);
  if (!path.isAbsolute(expanded)) {
    throw new WorkspaceConfigError('invalid-path', '工作区路径必须是绝对路径');
  }

  const resolved = path.resolve(expanded);
  const key = comparisonKey(resolved, platform);

  if (key === comparisonKey(path.parse(resolved).root, platform)) {
    throw new WorkspaceConfigError('forbidden-path', '不能把文件系统根目录作为工作区');
  }
  if (key === comparisonKey(os.homedir(), platform)) {
    throw new WorkspaceConfigError('forbidden-path', '不能把用户主目录本身作为工作区');
  }

  if (options.dataHome) {
    if (key === comparisonKey(options.dataHome, platform)) {
      throw new WorkspaceConfigError('forbidden-path', '不能把数据主页根目录作为工作区');
    }
  }

  if (options.currentPath) {
    if (isSameOrInside(options.currentPath, resolved, platform)) {
      throw new WorkspaceConfigError('forbidden-path', '新路径不能与当前工作区相同或位于其内部');
    }
  }

  if (platform === 'darwin' && resolved.startsWith(`/Volumes/`)) {
    const volumeName = resolved.slice('/Volumes/'.length).split('/')[0];
    const volumeRoot = path.join('/Volumes', volumeName);
    if (!fs.existsSync(volumeRoot)) {
      throw new WorkspaceConfigError('volume-missing', `外置卷 ${volumeRoot} 未挂载`, {
        volume: volumeRoot,
      });
    }
  }

  let stats: fs.Stats | null = null;
  try {
    stats = fs.statSync(resolved);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      throw new WorkspaceConfigError(
        'invalid-path',
        `无法访问目标路径：${error instanceof Error ? error.message : String(error)}`,
        { path: resolved }
      );
    }
  }

  if (stats) {
    if (!stats.isDirectory()) {
      throw new WorkspaceConfigError('not-a-directory', '目标路径不是目录', { path: resolved });
    }

    assertWritable(resolved, '目标目录不可写', { path: resolved });

    const entries = fs
      .readdirSync(resolved)
      .filter((entry) => entry !== '.DS_Store' && entry !== WORKSPACE_MARKER_FILE);
    if (entries.length === 0) {
      return resolved;
    }

    const dbPath = path.join(resolved, 'vfs.db');
    if (fs.existsSync(dbPath) && fs.statSync(dbPath).isFile()) {
      try {
        fs.accessSync(dbPath, fs.constants.R_OK);
      } catch {
        throw new WorkspaceConfigError('not-a-workspace', `工作区数据库不可读：${dbPath}`, {
          path: dbPath,
        });
      }
      return resolved;
    }

    // Development setup seeds config files before the first backend start. A
    // profile marker identifies the directory as an uninitialized workspace;
    // admission still validates the marker profile and SQLite creates vfs.db.
    if (readWorkspaceMarker(resolved)) {
      return resolved;
    }

    throw new WorkspaceConfigError(
      'not-a-workspace',
      '目标目录非空且不是已有工作区（缺少 vfs.db）',
      { path: resolved }
    );
  }

  const parent = path.dirname(resolved);
  if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) {
    throw new WorkspaceConfigError('parent-missing', `目标目录的父目录不存在：${parent}`, {
      parent,
    });
  }
  assertWritable(parent, `目标目录的父目录不可写：${parent}`, { path: parent });

  return resolved;
}

function toWorkspaceConfigError(error: unknown): WorkspaceConfigError {
  if (error instanceof WorkspaceConfigError) return error;
  const code = (error as { code?: string }).code;
  const messageText = error instanceof Error ? error.message : String(error);
  if (code === 'marker-mismatch' || code === 'invalid-marker' || code === 'marker-missing') {
    return new WorkspaceConfigError('profile-mismatch', messageText);
  }
  if (code === 'containment' || code === 'missing-data-home') {
    return new WorkspaceConfigError(
      code === 'missing-data-home' ? 'missing-data-home' : 'profile-containment',
      messageText
    );
  }
  return new WorkspaceConfigError('invalid-path', messageText);
}

function assertPlacement(
  workspacePath: string,
  profile: DataProfile,
  dataHomePath: string,
  requireMarker: boolean
): void {
  try {
    assertWorkspaceAdmitted({
      workspacePath,
      profile,
      dataHome: dataHomePath,
      requireMarker,
    });
  } catch (error) {
    throw toWorkspaceConfigError(error);
  }
}

/**
 * Describe the current workspace and any path that will apply after restart.
 */
export function getWorkspaceInfo(
  resolution: WorkspaceResolution,
  options: WorkspaceOptions = {}
): WorkspaceInfo {
  const platform = options.platform ?? process.platform;
  const info: WorkspaceInfo = {
    path: resolution.workspacePath,
    defaultPath: resolution.defaultPath,
    source: resolution.source,
    profile: resolution.profile,
    dataHomePath: resolution.dataHomePath,
    markerProfile: null,
  };

  try {
    info.markerProfile = readWorkspaceMarker(resolution.workspacePath)?.profile ?? null;
  } catch (error) {
    info.markerError = error instanceof Error ? error.message : String(error);
  }

  if (resolution.source === 'cli' || resolution.source === 'env') {
    return info;
  }

  const launcher = readLauncherConfig(resolution.launcherConfigPath, resolution.profile);
  if (!launcher) {
    return info;
  }

  const pending = expandHomePath(launcher.workspacePath, options.homedir);
  if (comparisonKey(pending, platform) !== comparisonKey(resolution.workspacePath, platform)) {
    info.pendingPath = pending;
  }

  return info;
}

/**
 * Validate and persist a new workspace path. The running workspace is not
 * changed; the caller reports that a restart is required.
 */
export function updateWorkspacePath(
  target: string,
  resolution: WorkspaceResolution,
  options: WorkspaceOptions = {}
): WorkspaceUpdateResult {
  if (resolution.source === 'cli' || resolution.source === 'env') {
    throw new WorkspaceConfigError(
      'override-active',
      '当前工作区由启动参数或环境变量指定，Options 修改不会生效'
    );
  }

  const validated = validateWorkspaceTarget(target, {
    ...options,
    dataHome: resolution.dataHomePath,
    currentPath: resolution.workspacePath,
  });
  assertPlacement(validated, resolution.profile, resolution.dataHomePath, false);
  writeLauncherConfig(validated, resolution.profile, resolution.launcherConfigPath);
  return { pendingPath: validated };
}

/**
 * Validate and create the workspace for startup. Throws when the configured
 * workspace is unusable so the caller can fail fast.
 */
export function prepareWorkspaceAtStartup(
  resolution: WorkspaceResolution,
  options: WorkspaceOptions = {}
): string {
  if (resolution.profile !== 'test') {
    try {
      ensureProfileData(resolution.dataHomePath, resolution.profile);
    } catch (error) {
      throw toWorkspaceConfigError(error);
    }
  }

  const validated = validateWorkspaceTarget(resolution.workspacePath, {
    ...options,
    dataHome: resolution.dataHomePath,
  });

  assertPlacementValidated(validated, resolution, options);

  try {
    ensureWorkspace(validated, {
      profile: resolution.profile,
      dataHome: resolution.dataHomePath,
    });
  } catch (error) {
    throw toWorkspaceConfigError(error);
  }

  return validated;
}

function assertPlacementValidated(
  validated: string,
  resolution: WorkspaceResolution,
  options: WorkspaceOptions
): void {
  try {
    assertWorkspaceAdmitted({
      workspacePath: validated,
      profile: resolution.profile,
      dataHome: resolution.dataHomePath,
      tmpDir: options.env?.TMPDIR,
      requireMarker: false,
    });
  } catch (error) {
    throw toWorkspaceConfigError(error);
  }
}

const SOURCE_LABELS: Record<AppWorkspaceSource, string> = {
  cli: '启动参数 (--workspace)',
  env: '环境变量 (VFS_WORKSPACE)',
  config: 'launcher 配置',
  default: '默认值',
};

function describeWorkspaceSource(source: AppWorkspaceSource): string {
  return SOURCE_LABELS[source];
}

/**
 * Build the startup failure message with recovery instructions.
 */
export function formatWorkspaceStartupError(
  resolution: WorkspaceResolution,
  error: unknown
): string {
  const reason = error instanceof Error ? error.message : String(error);
  return [
    `无法使用工作区：${resolution.workspacePath}`,
    `原因：${reason}`,
    `配置来源：${describeWorkspaceSource(resolution.source)}`,
    `数据配置 (profile)：${resolution.profile}`,
    `数据主页：${resolution.dataHomePath}`,
    `launcher 配置：${resolution.launcherConfigPath}`,
    `默认路径：${resolution.defaultPath}`,
    '恢复方式：',
    '  1. 确认路径存在且可访问（外置磁盘请先挂载）后重新启动',
    '  2. 或使用 --workspace <path> 临时指定符合当前 profile 的工作区',
    `  3. 或从 launcher 配置中移除自定义路径，回到默认 ${resolution.defaultPath}`,
  ].join('\n');
}
