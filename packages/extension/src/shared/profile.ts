/**
 * Extension build profile and endpoint resolution.
 *
 * The profile is baked in at build time by `wxt.config.ts` (which converts
 * `BMR_PROFILE` into a Vite `define`). A development build therefore talks to
 * the development backend on 9765/9766, while a production build talks to the
 * real backend on 8765/8766.
 */

export type ExtensionProfile = 'production' | 'development' | 'test';

/** WebSocket close code sent by the backend when the advertised profile differs. */
export const PROFILE_MISMATCH_CLOSE_CODE = 4403;

/** Query parameter used to advertise the extension profile to the backend. */
export const PROFILE_QUERY_PARAM = 'profile';

const PORTS: Record<ExtensionProfile, { ws: number; http: number }> = {
  production: { ws: 8765, http: 8766 },
  development: { ws: 9765, http: 9766 },
  test: { ws: 9765, http: 9766 },
};

function normalizeProfile(value: string | undefined): ExtensionProfile {
  return value === 'development' || value === 'test' ? value : 'production';
}

/** Profile baked into this build. */
export const BUILD_PROFILE: ExtensionProfile = normalizeProfile(
  typeof __BMR_PROFILE__ === 'string' ? __BMR_PROFILE__ : undefined
);

/** Ports used by this build profile. */
export const WS_PORT = PORTS[BUILD_PROFILE].ws;
export const HTTP_PORT = PORTS[BUILD_PROFILE].http;

/**
 * WebSocket URL advertised with `?profile=<kind>` so the backend can reject a
 * build that points at the wrong data set.
 */
export function wsUrl(profile: ExtensionProfile = BUILD_PROFILE): string {
  return `ws://localhost:${PORTS[profile].ws}/?${PROFILE_QUERY_PARAM}=${profile}`;
}

/** HTTP base URL for this build profile. */
export function httpBaseUrl(profile: ExtensionProfile = BUILD_PROFILE): string {
  return `http://localhost:${PORTS[profile].http}`;
}

export const VFS_WS_URL = wsUrl();
export const VFS_HTTP_BASE_URL = httpBaseUrl();
export const VFS_UPLOAD_URL = `${VFS_HTTP_BASE_URL}/upload`;
export const VFS_HEALTH_URL = `${VFS_HTTP_BASE_URL}/health`;

/**
 * Namespaced storage key so a development or test build can never read the
 * production extension's UI state.
 */
export function profileStorageKey(key: string, profile: ExtensionProfile = BUILD_PROFILE): string {
  return `bmr.${profile}.${key}`;
}

/** Translate a 4403 close reason into a readable mismatch message. */
export function formatProfileMismatch(reason: string | undefined): string {
  const detail = reason?.trim();
  if (detail) return detail;
  return `This ${BUILD_PROFILE} build connected to a backend with a different profile`;
}
