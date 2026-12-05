import type { BaseWindow } from 'electron';
import { createRequire } from 'node:module';
import type { GlassRegion } from './glass-regions';
import { resolveWindowOrderAddonPath } from './window-order';

export { resolveGlassState, type ResolveGlassInput } from './glass-state';

const requireNative = createRequire(__filename);

/** Material tints handed to the native regions; CSS repeats them as tokens. */
export const GLASS_TINTS: Record<'light' | 'dark', string> = {
  light: '#EFEFEE',
  dark: '#1F1F1F',
};

/** Native tint is deliberately light; the material supplies most of the color. */
const REGION_TINT_ALPHA = 0.22;

const FALLBACK_REGION: GlassRegion = {
  id: 'titlebar',
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  cornerRadius: 0,
};

interface NativeGlassAddon {
  isGlassSupported(): boolean;
  isReduceTransparencyEnabled(): boolean;
  addRegion(
    window: Buffer,
    rect: GlassRegion,
    options: { cornerRadius: number; tint: string; tintAlpha: number }
  ): number;
  setRegionFrame(id: number, rect: GlassRegion): void;
  setRegionOptions(
    id: number,
    options: { cornerRadius: number; tint: string; tintAlpha: number }
  ): void;
  removeRegion(id: number): void;
  removeAllRegions(window: Buffer): void;
}

export interface GlassSupport {
  /** `NSGlassEffectView` (macOS 26+) is available at runtime. */
  liquid: boolean;
  reduceTransparency: boolean;
  detail: string;
}

let supportCache: GlassSupport | null = null;
let addonCache: NativeGlassAddon | null = null;

function loadNativeAddon(): { addon: NativeGlassAddon | null; reason: string } {
  if (addonCache) return { addon: addonCache, reason: 'loaded' };
  if (process.platform !== 'darwin') return { addon: null, reason: 'macOS only' };
  const addonPath = resolveWindowOrderAddonPath();
  if (!addonPath) return { addon: null, reason: 'window_order.node not built' };
  try {
    const addon = requireNative(addonPath) as NativeGlassAddon;
    if (typeof addon.addRegion !== 'function') {
      return { addon: null, reason: 'addon lacks glass regions' };
    }
    addonCache = addon;
    return { addon, reason: addonPath };
  } catch (error) {
    return { addon: null, reason: error instanceof Error ? error.message : String(error) };
  }
}

/** Probe the runtime once; `NSGlassEffectView` only exists on macOS 26+. */
export function probeGlassSupport(): GlassSupport {
  if (supportCache) return supportCache;
  const { addon, reason } = loadNativeAddon();
  if (!addon) {
    supportCache = { liquid: false, reduceTransparency: false, detail: reason };
    return supportCache;
  }
  let liquid = false;
  let reduceTransparency = false;
  try {
    liquid = addon.isGlassSupported();
    reduceTransparency = addon.isReduceTransparencyEnabled();
  } catch {
    // Treat a throwing probe as unsupported; the vibrancy backend still runs.
  }
  supportCache = {
    liquid,
    reduceTransparency,
    detail: liquid ? reason : `${reason} (no NSGlassEffectView)`,
  };
  return supportCache;
}

export function glassTint(resolved: 'light' | 'dark'): string {
  return GLASS_TINTS[resolved];
}

/**
 * Keeps one native material region per layout slot. Frames are pushed in
 * content coordinates; re-syncing is idempotent so `layout()` can call it on
 * every resize without diffing window state.
 */
export class GlassRegionController {
  private readonly ids = new Map<GlassRegion['id'], number>();
  private readonly regions = new Map<GlassRegion['id'], GlassRegion>();

  constructor(
    private readonly window: BaseWindow,
    private readonly addon: NativeGlassAddon,
    private tint: string
  ) {}

  sync(regions: GlassRegion[]): void {
    if (this.window.isDestroyed()) return;
    let handle: Buffer;
    try {
      handle = this.window.getNativeWindowHandle();
    } catch {
      return;
    }
    const keep = new Set<GlassRegion['id']>();
    try {
      for (const region of regions) {
        if (region.width <= 0 || region.height <= 0) continue;
        keep.add(region.id);
        const existing = this.ids.get(region.id);
        if (existing === undefined) {
          const id = this.addon.addRegion(handle, region, this.optionsFor(region));
          this.ids.set(region.id, id);
          this.regions.set(region.id, region);
        } else {
          this.regions.set(region.id, region);
          this.addon.setRegionFrame(existing, region);
          this.addon.setRegionOptions(existing, this.optionsFor(region));
        }
      }
      for (const [id, nativeId] of this.ids) {
        if (keep.has(id)) continue;
        this.addon.removeRegion(nativeId);
        this.ids.delete(id);
        this.regions.delete(id);
      }
    } catch (error) {
      console.warn('[glass] region sync failed:', error instanceof Error ? error.message : error);
    }
  }

  setTint(tint: string): void {
    if (this.tint === tint || this.window.isDestroyed()) return;
    this.tint = tint;
    try {
      for (const [id, nativeId] of this.ids) {
        const region = this.regions.get(id);
        this.addon.setRegionOptions(nativeId, this.optionsFor(region ?? FALLBACK_REGION));
      }
    } catch {
      // The window may be mid-teardown; the next sync re-establishes options.
    }
  }

  clear(): void {
    if (this.window.isDestroyed()) {
      this.ids.clear();
      this.regions.clear();
      return;
    }
    try {
      this.addon.removeAllRegions(this.window.getNativeWindowHandle());
    } catch {
      // The window may already be gone.
    }
    this.ids.clear();
    this.regions.clear();
  }

  dispose(): void {
    this.clear();
  }

  private optionsFor(region: GlassRegion): {
    cornerRadius: number;
    tint: string;
    tintAlpha: number;
  } {
    return {
      cornerRadius: region.cornerRadius,
      tint: this.tint,
      tintAlpha: REGION_TINT_ALPHA,
    };
  }
}

/** Returns null when region glass is unavailable (opaque or vibrancy backend). */
export function createGlassController(
  window: BaseWindow,
  tint: string
): GlassRegionController | null {
  const support = probeGlassSupport();
  if (!support.liquid) return null;
  const { addon } = loadNativeAddon();
  if (!addon) return null;
  return new GlassRegionController(window, addon, tint);
}
