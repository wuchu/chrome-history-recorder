/**
 * Workspace path resolution and launcher configuration.
 *
 * The profile is resolved once by the app entry. Every path below is derived
 * from that profile: the launcher file lives at
 * `<data-home>/<profile>/launcher.json`, the default workspace at
 * `<data-home>/<profile>/workspace`, and every resolved workspace must pass
 * the profile admission rules before it is opened.
 */
import { type DataProfile, type WorkspaceSource } from 'vfs';
export type AppWorkspaceSource = WorkspaceSource | 'config';
export interface LauncherConfig {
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
export type WorkspaceErrorCode = 'invalid-path' | 'forbidden-path' | 'parent-missing' | 'not-writable' | 'not-a-directory' | 'not-a-workspace' | 'volume-missing' | 'override-active' | 'profile-mismatch' | 'profile-containment' | 'missing-data-home';
export declare class WorkspaceConfigError extends Error {
    readonly code: WorkspaceErrorCode;
    constructor(code: WorkspaceErrorCode, messageText: string);
}
export interface WorkspaceOptions {
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
    homedir?: string;
    profile?: DataProfile;
    dataHome?: string;
    launcherConfigPath?: string;
}
export interface ValidateWorkspaceOptions extends WorkspaceOptions {
    currentPath?: string;
}
export interface WorkspaceUpdateResult {
    pendingPath: string;
}
/**
 * Resolve the profile-scoped launcher configuration path on every platform.
 */
export declare function getLauncherConfigPath(options?: WorkspaceOptions): string;
/**
 * Read the launcher configuration. Missing, malformed, unreadable, or
 * profile-mismatched files are treated as "not configured". Legacy platform
 * launcher files are never read.
 */
export declare function readLauncherConfig(configPath?: string, expectedProfile?: DataProfile): LauncherConfig | null;
/**
 * Atomically persist the launcher configuration with owner-only permissions.
 */
export declare function writeLauncherConfig(workspacePath: string, profile: DataProfile, configPath?: string): void;
/**
 * Resolve the workspace path using CLI, environment, the profile launcher
 * configuration, then the profile default.
 */
export declare function resolveWorkspace(argv: string[], options?: WorkspaceOptions): WorkspaceResolution;
/**
 * Validate a candidate workspace path. Returns the normalized absolute path.
 *
 * When `currentPath` is provided, paths equal to or inside the running
 * workspace are rejected. Startup validation omits it because the candidate is
 * the workspace being opened.
 */
export declare function validateWorkspaceTarget(target: string, options?: ValidateWorkspaceOptions): string;
/**
 * Describe the current workspace and any path that will apply after restart.
 */
export declare function getWorkspaceInfo(resolution: WorkspaceResolution, options?: WorkspaceOptions): WorkspaceInfo;
/**
 * Validate and persist a new workspace path. The running workspace is not
 * changed; the caller reports that a restart is required.
 */
export declare function updateWorkspacePath(target: string, resolution: WorkspaceResolution, options?: WorkspaceOptions): WorkspaceUpdateResult;
/**
 * Validate and create the workspace for startup. Throws when the configured
 * workspace is unusable so the caller can fail fast.
 */
export declare function prepareWorkspaceAtStartup(resolution: WorkspaceResolution, options?: WorkspaceOptions): string;
export declare function describeWorkspaceSource(source: AppWorkspaceSource): string;
/**
 * Build the startup failure message with recovery instructions.
 */
export declare function formatWorkspaceStartupError(resolution: WorkspaceResolution, error: unknown): string;
//# sourceMappingURL=workspace-config.d.ts.map