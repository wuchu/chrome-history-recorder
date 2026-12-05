/**
 * Startup banner for the long-running backend.
 *
 * Kept separate from the entry point so the profile, data home, workspace, and
 * port values can be verified without starting servers.
 */
import type { DataProfile, ProductFace } from 'vfs';
export interface StartupBannerInput {
    profile: DataProfile;
    dataHomePath: string;
    workspacePath: string;
    source: string;
    websocketPort: number;
    httpPort: number;
}
export interface StartupBannerOptions {
    face?: ProductFace;
}
export declare function formatStartupBanner(input: StartupBannerInput, options?: StartupBannerOptions): string[];
//# sourceMappingURL=startup-banner.d.ts.map