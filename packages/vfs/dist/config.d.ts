/**
 * VFS Service - Configuration Module
 *
 * Handles workspace configuration and CLI arguments.
 */
import { type DataProfile } from './profile';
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
export declare function parseArgs(args: string[], env?: NodeJS.ProcessEnv): VFSConfig;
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
export declare function getDefaultWorkspacePath(options?: DefaultWorkspaceOptions): string;
/**
 * Expand ~ to home directory
 */
export declare function expandPath(filePath: string): string;
//# sourceMappingURL=config.d.ts.map