/**
 * Extension build profile.
 *
 * The profile is baked in at build time by `wxt.config.ts` (which converts
 * `BMR_PROFILE` into a Vite `define`). The bridge client uses it to choose the
 * loopback port and to advertise the matching desktop profile during the
 * handshake.
 */

export type ExtensionProfile = 'production' | 'development' | 'test';

function normalizeProfile(value: string | undefined): ExtensionProfile {
  return value === 'development' || value === 'test' ? value : 'production';
}

/** Profile baked into this build. */
export const BUILD_PROFILE: ExtensionProfile = normalizeProfile(
  typeof __BMR_PROFILE__ === 'string' ? __BMR_PROFILE__ : undefined
);
