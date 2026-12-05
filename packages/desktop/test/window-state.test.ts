import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_WINDOW_SIZE,
  hasEnoughVisibleArea,
  loadWindowState,
  parseWindowState,
  resolveWindowBounds,
  saveWindowState,
  type WindowState,
} from '../src/window/window-state';

const PRIMARY = { x: 0, y: 25, width: 1440, height: 900 };
const SECONDARY = { x: 1440, y: 25, width: 1920, height: 1080 };

function tempFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bmr-window-state-'));
  return path.join(dir, 'window-state.json');
}

const createdDirs: string[] = [];

afterEach(() => {
  for (const dir of createdDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function trackedTempFile(): string {
  const file = tempFile();
  createdDirs.push(path.dirname(file));
  return file;
}

describe('window state parsing', () => {
  it('accepts valid geometry and flags', () => {
    expect(
      parseWindowState({
        bounds: { x: 120, y: 80, width: 1280, height: 860 },
        maximized: true,
        fullscreen: false,
      })
    ).toEqual({
      bounds: { x: 120, y: 80, width: 1280, height: 860 },
      maximized: true,
      fullscreen: false,
    });
  });

  it('rejects malformed, non-finite, and undersized values', () => {
    expect(parseWindowState(null)).toBeNull();
    expect(parseWindowState([])).toBeNull();
    expect(parseWindowState({ bounds: null })).toBeNull();
    expect(parseWindowState({ bounds: { x: 0, y: 0, width: 120, height: 80 } })).toBeNull();
    expect(
      parseWindowState({ bounds: { x: Number.NaN, y: 0, width: 800, height: 600 } })
    ).toBeNull();
    expect(parseWindowState({ bounds: { x: 0, y: 0, width: '800', height: 600 } })).toBeNull();
  });

  it('returns null for a missing or corrupted file', () => {
    const file = trackedTempFile();
    expect(loadWindowState(file)).toBeNull();
    fs.writeFileSync(file, '{ not json', 'utf8');
    expect(loadWindowState(file)).toBeNull();
  });
});

describe('window state persistence', () => {
  it('round-trips through an atomic write without leaving a temp file', () => {
    const file = trackedTempFile();
    const state: WindowState = {
      bounds: { x: 60, y: 60, width: 1280, height: 860 },
      maximized: false,
      fullscreen: true,
    };
    expect(saveWindowState(file, state)).toBe(true);
    expect(loadWindowState(file)).toEqual(state);
    expect(fs.existsSync(`${file}.tmp`)).toBe(false);
  });

  it('overwrites the previous state', () => {
    const file = trackedTempFile();
    saveWindowState(file, {
      bounds: { x: 0, y: 0, width: 800, height: 600 },
      maximized: false,
      fullscreen: false,
    });
    saveWindowState(file, {
      bounds: { x: 200, y: 140, width: 1024, height: 720 },
      maximized: true,
      fullscreen: false,
    });
    expect(loadWindowState(file)?.bounds).toEqual({ x: 200, y: 140, width: 1024, height: 720 });
    expect(loadWindowState(file)?.maximized).toBe(true);
  });
});

describe('window bounds resolution', () => {
  const state: WindowState = {
    bounds: { x: 1600, y: 100, width: 1200, height: 800 },
    maximized: false,
    fullscreen: false,
  };

  it('keeps saved bounds when they overlap a display', () => {
    expect(resolveWindowBounds(state, [PRIMARY, SECONDARY])).toEqual(state.bounds);
  });

  it('falls back to a centered default when the display is gone', () => {
    const stale = { ...state, bounds: { x: -4000, y: 100, width: 1200, height: 800 } };
    expect(resolveWindowBounds(stale, [PRIMARY])).toEqual({
      x: 80,
      y: 45,
      width: DEFAULT_WINDOW_SIZE.width,
      height: DEFAULT_WINDOW_SIZE.height,
    });
  });

  it('uses the default when no state exists', () => {
    expect(resolveWindowBounds(null, [PRIMARY])).toEqual({
      x: 80,
      y: 45,
      width: DEFAULT_WINDOW_SIZE.width,
      height: DEFAULT_WINDOW_SIZE.height,
    });
  });

  it('clamps the default size into a smaller work area', () => {
    const small = { x: 10, y: 30, width: 1000, height: 700 };
    expect(resolveWindowBounds(null, [small])).toEqual({
      x: 10,
      y: 30,
      width: 1000,
      height: 700,
    });
  });

  it('accepts partially off-screen but sufficiently visible windows', () => {
    const parked: WindowState = {
      bounds: { x: -400, y: 100, width: 1200, height: 800 },
      maximized: false,
      fullscreen: false,
    };
    expect(hasEnoughVisibleArea(parked.bounds, [PRIMARY])).toBe(true);
    expect(resolveWindowBounds(parked, [PRIMARY])).toEqual(parked.bounds);
  });

  it('rejects slivers with too little visible area', () => {
    const sliver: WindowState = {
      bounds: { x: 1380, y: 100, width: 1200, height: 800 },
      maximized: false,
      fullscreen: false,
    };
    expect(hasEnoughVisibleArea(sliver.bounds, [PRIMARY])).toBe(false);
    expect(resolveWindowBounds(sliver, [PRIMARY])).toEqual({
      x: 80,
      y: 45,
      width: DEFAULT_WINDOW_SIZE.width,
      height: DEFAULT_WINDOW_SIZE.height,
    });
  });
});
