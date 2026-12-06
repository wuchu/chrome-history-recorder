export interface MediaStorageInfo {
    path: string;
    defaultPath: string;
    custom: boolean;
    available: boolean;
    error?: string;
}
export declare function defaultMediaStoragePath(workspacePath: string): string;
export declare function resolveMediaStoragePath(workspacePath: string, configured: string): string;
/** Returns an actionable error for an invalid custom directory, or null. */
export declare function validateMediaStorageDirectory(target: string): string | null;
export declare function mediaStorageInfo(workspacePath: string, configured: string): MediaStorageInfo;
//# sourceMappingURL=media-storage.d.ts.map