import { app, type BaseWindow, type Rectangle } from 'electron';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const requireNative = createRequire(__filename);

export type WindowOrderMode = 'native' | 'js';

export interface WindowOrderBackend {
  readonly mode: WindowOrderMode;
  /** Human-readable reason for the backend choice; logged once at startup. */
  readonly detail: string;
  orderBelow(parent: BaseWindow, child: BaseWindow): void;
  detach(parent: BaseWindow, child: BaseWindow): void;
  animateFrame(window: BaseWindow, rect: Rectangle, durationMs: number): void;
  setFrame(window: BaseWindow, rect: Rectangle): void;
}

interface WindowOrderAddon {
  orderBelow(parent: Buffer, child: Buffer): boolean;
  detach(parent: Buffer, child: Buffer): boolean;
  animateFrame(handle: Buffer, rect: Rectangle, durationMs: number): boolean;
  setFrame(handle: Buffer, rect: Rectangle): boolean;
  isSupported(): boolean;
}

const ADDON_RELATIVE_PATH = path.join(
  'native',
  'window-order',
  'build',
  'Release',
  'window_order.node'
);

export function resolveWindowOrderAddonPath(): string | null {
  const candidates: string[] = [];
  if (app.isPackaged) {
    candidates.push(path.join(app.getAppPath(), ADDON_RELATIVE_PATH));
  }
  candidates.push(path.join(__dirname, '..', '..', ADDON_RELATIVE_PATH));
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

export interface LoadWindowOrderOptions {
  platform?: NodeJS.Platform;
  resolvePath?: () => string | null;
}

export function loadWindowOrderAddon(options: LoadWindowOrderOptions = {}): {
  addon: WindowOrderAddon | null;
  reason: string;
} {
  const platform = options.platform ?? process.platform;
  if (platform !== 'darwin') {
    return { addon: null, reason: 'macOS only' };
  }
  const addonPath = (options.resolvePath ?? resolveWindowOrderAddonPath)();
  if (!addonPath) {
    return { addon: null, reason: 'window_order.node not built (run pnpm build:native)' };
  }
  try {
    const addon = requireNative(addonPath) as WindowOrderAddon;
    if (!addon.isSupported()) return { addon: null, reason: 'addon reported unsupported' };
    return { addon, reason: addonPath };
  } catch (error) {
    return { addon: null, reason: error instanceof Error ? error.message : String(error) };
  }
}

function createNativeBackend(addon: WindowOrderAddon, detail: string): WindowOrderBackend {
  return {
    mode: 'native',
    detail,
    orderBelow(parent, child) {
      addon.orderBelow(parent.getNativeWindowHandle(), child.getNativeWindowHandle());
    },
    detach(parent, child) {
      addon.detach(parent.getNativeWindowHandle(), child.getNativeWindowHandle());
    },
    animateFrame(window, rect, durationMs) {
      addon.animateFrame(window.getNativeWindowHandle(), rect, durationMs);
    },
    setFrame(window, rect) {
      addon.setFrame(window.getNativeWindowHandle(), rect);
    },
  };
}

/**
 * JS fallback: sibling windows without native child-ordering. The coordinator
 * calls `main.moveTop()` on chat show/move/focus, and frames use the
 * system-animated `setBounds(bounds, true)` (~200ms).
 */
function createJsBackend(detail: string): WindowOrderBackend {
  return {
    mode: 'js',
    detail,
    orderBelow() {},
    detach() {},
    animateFrame(window, rect) {
      window.setBounds(rect, true);
    },
    setFrame(window, rect) {
      window.setBounds(rect, false);
    },
  };
}

let cached: WindowOrderBackend | null = null;

export function windowOrderBackend(): WindowOrderBackend {
  if (cached) return cached;
  const { addon, reason } = loadWindowOrderAddon();
  if (addon) {
    cached = createNativeBackend(addon, reason);
    console.log('[window-order] native backend:', reason);
  } else {
    cached = createJsBackend(reason);
    console.warn('[window-order] JS fallback:', reason);
  }
  return cached;
}
