import { describe, expect, it } from 'vitest';
import type { ViewLayout } from '../src/window/layout';
import {
  computeFloatingGlassRegion,
  computeGlassRegions,
  FLOATING_CHAT_RADIUS,
  type GlassRegion,
} from '../src/window/glass-regions';
import { resolveGlassState } from '../src/window/glass-state';

const baseInput = {
  platform: 'darwin' as NodeJS.Platform,
  disabled: false,
  reduceTransparency: false,
  fullscreen: false,
  liquidSupported: true,
};

function layout(overrides: Partial<ViewLayout> = {}): ViewLayout {
  return {
    chrome: { x: 0, y: 0, width: 1200, height: 800 },
    content: { x: 56, y: 96, width: 744, height: 704 },
    backdrop: { x: 56, y: 96, width: 744, height: 704 },
    navWidth: 56,
    contentTop: 96,
    section: 'home',
    chatRect: { x: 800, y: 44, width: 400, height: 756 },
    ...overrides,
  };
}

function overlaps(a: GlassRegion, b: GlassRegion): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

describe('resolveGlassState', () => {
  it('activates the liquid backend on macOS 26', () => {
    expect(resolveGlassState(baseInput)).toEqual({
      active: true,
      backend: 'liquid',
      reason: 'liquid',
      fullscreen: false,
    });
  });

  it('falls back to vibrancy when NSGlassEffectView is unavailable', () => {
    expect(resolveGlassState({ ...baseInput, liquidSupported: false })).toMatchObject({
      active: true,
      backend: 'vibrancy',
    });
  });

  it('stays opaque outside macOS', () => {
    expect(resolveGlassState({ ...baseInput, platform: 'win32' })).toMatchObject({
      active: false,
      backend: 'opaque',
      reason: 'macOS only',
    });
  });

  it('honors the env kill switch', () => {
    expect(resolveGlassState({ ...baseInput, disabled: true })).toMatchObject({
      active: false,
      backend: 'opaque',
      reason: 'BMR_DISABLE_GLASS',
    });
  });

  it('honors Reduce Transparency', () => {
    expect(resolveGlassState({ ...baseInput, reduceTransparency: true })).toMatchObject({
      active: false,
      backend: 'opaque',
      reason: 'reduce-transparency',
    });
  });

  it('turns the material off in fullscreen but reports the backend', () => {
    expect(resolveGlassState({ ...baseInput, fullscreen: true })).toEqual({
      active: false,
      backend: 'liquid',
      reason: 'fullscreen',
      fullscreen: true,
    });
  });
});

describe('computeGlassRegions', () => {
  it('tiles the chrome without overlap on Home with a docked chat', () => {
    const regions = computeGlassRegions(layout(), { section: 'home', chatDock: 'docked' });
    expect(regions.map((region) => region.id)).toEqual(['titlebar', 'nav', 'toolbar', 'chat']);
    for (let i = 0; i < regions.length; i += 1) {
      for (let j = i + 1; j < regions.length; j += 1) {
        expect(overlaps(regions[i], regions[j]), `${regions[i].id} × ${regions[j].id}`).toBe(false);
      }
    }
  });

  it('omits the toolbar outside Home', () => {
    const regions = computeGlassRegions(layout({ section: 'library' }), {
      section: 'library',
      chatDock: 'docked',
    });
    expect(regions.map((region) => region.id)).toEqual(['titlebar', 'nav', 'chat']);
  });

  it('omits the chat region while the chat floats', () => {
    const regions = computeGlassRegions(layout(), { section: 'home', chatDock: 'floating' });
    expect(regions.map((region) => region.id)).toEqual(['titlebar', 'nav', 'toolbar']);
    expect(regions[2]).toMatchObject({ x: 56, width: 1144 });
  });

  it('spans the title band across the full width', () => {
    const [titlebar] = computeGlassRegions(layout(), { section: 'home', chatDock: 'off' });
    expect(titlebar).toMatchObject({ x: 0, y: 0, width: 1200, height: 44 });
  });
});

describe('computeFloatingGlassRegion', () => {
  it('covers the floating chat with rounded corners', () => {
    expect(computeFloatingGlassRegion(400, 756)).toEqual({
      id: 'chat-floating',
      x: 0,
      y: 0,
      width: 400,
      height: 756,
      cornerRadius: FLOATING_CHAT_RADIUS,
    });
  });

  it('returns null for empty sizes', () => {
    expect(computeFloatingGlassRegion(0, 400)).toBeNull();
  });
});
