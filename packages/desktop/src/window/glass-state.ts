import type { GlassBackend, GlassState } from '../ipc/contract';

export interface ResolveGlassInput {
  platform: NodeJS.Platform;
  disabled: boolean;
  reduceTransparency: boolean;
  fullscreen: boolean;
  liquidSupported: boolean;
}

/**
 * Decide whether translucent material is visible. The backend is chosen from
 * capability first; `fullscreen`, Reduce Transparency, and the env kill switch
 * only turn the material off, so callers can still report what would run.
 */
export function resolveGlassState(input: ResolveGlassInput): GlassState {
  if (input.platform !== 'darwin') {
    return { active: false, backend: 'opaque', reason: 'macOS only', fullscreen: input.fullscreen };
  }
  if (input.disabled) {
    return {
      active: false,
      backend: 'opaque',
      reason: 'BMR_DISABLE_GLASS',
      fullscreen: input.fullscreen,
    };
  }
  if (input.reduceTransparency) {
    return {
      active: false,
      backend: 'opaque',
      reason: 'reduce-transparency',
      fullscreen: input.fullscreen,
    };
  }
  const backend: GlassBackend = input.liquidSupported ? 'liquid' : 'vibrancy';
  if (input.fullscreen) {
    return { active: false, backend, reason: 'fullscreen', fullscreen: true };
  }
  return { active: true, backend, reason: backend, fullscreen: false };
}
