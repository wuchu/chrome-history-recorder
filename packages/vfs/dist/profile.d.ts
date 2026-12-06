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
export declare const DATA_HOME_DIR_NAME = ".capture-browser";
export declare const DATA_HOME_LAYOUT_VERSION = 1;
export declare const WORKSPACE_MARKER_FILE = ".workspace-profile.json";
export type DataProfile = 'production' | 'development' | 'test';
export type ProductFace = 'desktop' | 'standalone';
export type DataProfileSource = 'desktop' | 'app' | 'test';
export declare const DATA_PROFILES: readonly DataProfile[];
export type ProfileErrorCode = 'invalid-profile' | 'opt-in-required' | 'invalid-layout' | 'layout-version' | 'invalid-marker' | 'marker-mismatch' | 'marker-missing' | 'containment' | 'missing-data-home';
export declare class ProfileIsolationError extends Error {
    readonly code: ProfileErrorCode;
    constructor(code: ProfileErrorCode, message: string);
}
export declare function isDataProfile(value: unknown): value is DataProfile;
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
export declare function resolveProfile(context?: ProfileContext): DataProfile;
export declare function expandHomePath(value: string, homedir?: string): string;
/**
 * Resolve the data home: `BMR_HOME` when set, otherwise
 * `~/.capture-browser`. Always returns an absolute path.
 */
export declare function resolveDataHome(env?: NodeJS.ProcessEnv, homedir?: string): string;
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
export declare function profilePaths(home: string, profile: DataProfile): ProfilePaths;
export interface DefaultPorts {
    ws: number;
    http: number;
    /** Loopback Chrome bridge port; desktop face only. */
    bridge?: number;
}
export declare function defaultPorts(profile: DataProfile, face: ProductFace): DefaultPorts;
export declare function readDataHomeLayout(home: string): DataHomeLayout | null;
/**
 * Create the data home and its layout file when missing. Refuses a layout
 * version newer than this build understands.
 */
export declare function ensureDataHome(home: string): DataHomeLayout;
export declare function readProfileManifest(home: string, profile: DataProfile): ProfileManifest | null;
/**
 * Create the profile subtree: profile manifest, user data, default workspace
 * with a marker, and (for development) archive and extension profile.
 * Idempotent and non-destructive.
 */
export declare function ensureProfileData(home: string, profile: DataProfile, options?: {
    appVersion?: string;
}): ProfilePaths;
export interface WorkspaceMarker {
    profile: DataProfile;
    createdAt: string;
}
/**
 * Read the workspace marker. Missing markers return null; malformed markers
 * are refused rather than silently downgraded.
 */
export declare function readWorkspaceMarker(workspacePath: string): WorkspaceMarker | null;
export declare function writeWorkspaceMarker(workspacePath: string, profile: DataProfile): WorkspaceMarker;
/**
 * Resolve a path for containment checks. Existing paths are fully resolved
 * (which follows symlinks); missing paths are anchored at their nearest
 * existing ancestor.
 */
export declare function resolveForContainment(target: string): string;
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
export declare function assertWorkspaceAdmitted(options: WorkspaceAdmissionOptions): WorkspaceAdmissionResult;
//# sourceMappingURL=profile.d.ts.map