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

export function formatStartupBanner(
  input: StartupBannerInput,
  options: StartupBannerOptions = {}
): string[] {
  const face = options.face ?? 'standalone';
  const lines = [
    'Media app started',
    `Face: ${face}`,
    `Profile: ${input.profile}`,
    `Data home: ${input.dataHomePath}`,
    `Workspace: ${input.workspacePath} (source: ${input.source})`,
    `WebSocket: ws://localhost:${input.websocketPort}`,
    `HTTP: http://localhost:${input.httpPort}`,
  ];

  if (input.profile !== 'production') {
    lines.push(`[${input.profile.toUpperCase()}] This process does not serve production data.`);
  }

  return lines;
}
