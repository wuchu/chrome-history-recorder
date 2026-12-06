import { describe, expect, it } from 'vitest';
import {
  CAPTURE_WIDTH,
  CHAT_DOCK_WIDTH,
  NAV_WIDTH_COLLAPSED,
  NAV_WIDTH_EXPANDED,
  SECTION_HEADER_HEIGHT,
  TITLEBAR_HEIGHT,
  TOOLBAR_HEIGHT,
  TRAFFIC_LIGHT_RESERVE_WIDTH,
  computeCapturePanel,
  computeLayout,
  computeOmniboxOverlayRect,
  resolveChatDock,
  OMNIBOX_MAX_ROWS,
  OMNIBOX_PANEL_PADDING,
  OMNIBOX_ROW_HEIGHT,
} from '../src/window/layout';

describe('computeLayout', () => {
  it('keeps the Home chrome budget at the title band plus address row', () => {
    expect(TITLEBAR_HEIGHT).toBe(44);
    expect(TOOLBAR_HEIGHT).toBe(TITLEBAR_HEIGHT + 52);
    expect(TRAFFIC_LIGHT_RESERVE_WIDTH).toBeGreaterThanOrEqual(80);
  });

  it('extends the workspace flush from the rail to the window edge', () => {
    const result = computeLayout({ width: 1280, height: 860 });

    expect(result.chrome).toEqual({ x: 0, y: 0, width: 1280, height: 860 });
    expect(result.section).toBe('home');
    expect(result.navWidth).toBe(NAV_WIDTH_COLLAPSED);
    expect(result.contentTop).toBe(TOOLBAR_HEIGHT);
    expect(result.chatRect).toBeNull();
    expect(result.content).toEqual({
      x: NAV_WIDTH_COLLAPSED,
      y: TOOLBAR_HEIGHT,
      width: 1280 - NAV_WIDTH_COLLAPSED,
      height: 860 - TOOLBAR_HEIGHT,
    });
  });

  it('does not reserve width for a floating chat sidecar', () => {
    const result = computeLayout({ width: 1280, height: 860 }, { chatDock: 'floating' });
    expect(result.chatRect).toBeNull();
    expect(result.content.width).toBe(1280 - NAV_WIDTH_COLLAPSED);
  });

  it('docks the chat flush from the title band to the bottom', () => {
    const result = computeLayout({ width: 1280, height: 860 }, { chatDock: 'docked' });

    expect(result.chatRect).toEqual({
      x: 1280 - CHAT_DOCK_WIDTH,
      y: TITLEBAR_HEIGHT,
      width: CHAT_DOCK_WIDTH,
      height: 860 - TITLEBAR_HEIGHT,
    });
    expect(result.content.width).toBe(1280 - NAV_WIDTH_COLLAPSED - CHAT_DOCK_WIDTH);
  });

  it('moves the workspace edge when the rail is expanded', () => {
    const result = computeLayout({ width: 1280, height: 860 }, { navCollapsed: false });
    expect(result.navWidth).toBe(NAV_WIDTH_EXPANDED);
    expect(result.content.x).toBe(NAV_WIDTH_EXPANDED);
    expect(result.content.width).toBe(1280 - NAV_WIDTH_EXPANDED);
  });

  it('starts section pages directly under the title band', () => {
    const result = computeLayout(
      { width: 1280, height: 860 },
      { section: 'library', navCollapsed: true, chatDock: 'docked' }
    );
    expect(result.section).toBe('library');
    expect(SECTION_HEADER_HEIGHT).toBe(TITLEBAR_HEIGHT);
    expect(result.contentTop).toBe(TITLEBAR_HEIGHT);
    expect(result.content.y).toBe(TITLEBAR_HEIGHT);
    expect(result.content.height).toBe(860 - TITLEBAR_HEIGHT);
    expect(result.chatRect?.y).toBe(TITLEBAR_HEIGHT);
  });

  it('narrows the Home content by the capture dock width when open', () => {
    const result = computeLayout(
      { width: 1280, height: 860 },
      { chatDock: 'docked', captureOpen: true }
    );

    expect(result.content.width).toBe(1280 - NAV_WIDTH_COLLAPSED - CHAT_DOCK_WIDTH - CAPTURE_WIDTH);
    expect(result.content.height).toBe(860 - TOOLBAR_HEIGHT);
  });

  it('expands the Home content when the capture panel closes', () => {
    const closed = computeLayout({ width: 1280, height: 860 }, { chatDock: 'docked' });
    const open = computeLayout(
      { width: 1280, height: 860 },
      { chatDock: 'docked', captureOpen: true }
    );

    expect(open.content.width).toBe(closed.content.width - CAPTURE_WIDTH);
    expect(open.content.height).toBe(closed.content.height);
  });

  it('does not narrow non-Home sections when the capture panel is open', () => {
    const result = computeLayout(
      { width: 1280, height: 860 },
      { section: 'library', chatDock: 'docked', captureOpen: true }
    );

    expect(result.content.width).toBe(1280 - NAV_WIDTH_COLLAPSED - CHAT_DOCK_WIDTH);
  });

  it('clamps content dimensions at zero for tiny windows', () => {
    const result = computeLayout({ width: 100, height: 40 });

    expect(result.content.x).toBe(NAV_WIDTH_COLLAPSED);
    expect(result.content.y).toBe(TOOLBAR_HEIGHT);
    expect(result.content.width).toBe(100 - NAV_WIDTH_COLLAPSED);
    expect(result.content.height).toBe(0);
    expect(computeLayout({ width: 40, height: 40 }).content.width).toBe(0);
  });

  it('covers the Home content rectangle with the backdrop', () => {
    const result = computeLayout({ width: 1280, height: 860 });

    expect(result.backdrop).toEqual(result.content);
  });

  it('starts the backdrop under the title band on sections', () => {
    const result = computeLayout({ width: 1280, height: 860 }, { section: 'library' });

    expect(result.backdrop).toEqual({
      x: NAV_WIDTH_COLLAPSED,
      y: TITLEBAR_HEIGHT,
      width: 1280 - NAV_WIDTH_COLLAPSED,
      height: 860 - TITLEBAR_HEIGHT,
    });
  });

  it('keeps the backdrop under the capture panel but stops at the chat dock', () => {
    const result = computeLayout(
      { width: 1280, height: 860 },
      { chatDock: 'docked', captureOpen: true }
    );

    expect(result.backdrop).toEqual({
      x: NAV_WIDTH_COLLAPSED,
      y: TOOLBAR_HEIGHT,
      width: 1280 - NAV_WIDTH_COLLAPSED - CHAT_DOCK_WIDTH,
      height: 860 - TOOLBAR_HEIGHT,
    });
    expect(result.backdrop.width).toBe(result.content.width + CAPTURE_WIDTH);
  });

  it('clamps the backdrop dimensions at zero for tiny windows', () => {
    const result = computeLayout({ width: 100, height: 40 });

    expect(result.backdrop).toEqual({
      x: NAV_WIDTH_COLLAPSED,
      y: TOOLBAR_HEIGHT,
      width: 100 - NAV_WIDTH_COLLAPSED,
      height: 0,
    });
  });

  it('clamps the dock width to the window width', () => {
    const result = computeLayout({ width: 300, height: 500 }, { chatDock: 'docked' });
    expect(result.chatRect?.width).toBe(300);
    expect(result.chatRect?.x).toBe(0);
    expect(result.content.width).toBe(0);
  });

  it('floors fractional window sizes', () => {
    const result = computeLayout({ width: 1280.9, height: 860.9 });

    expect(result.chrome.width).toBe(1280);
    expect(result.chrome.height).toBe(860);
  });
});

describe('computeCapturePanel', () => {
  it('returns null when the capture panel is closed', () => {
    expect(computeCapturePanel({ width: 1280, height: 860 }, { chatDock: 'docked' })).toBeNull();
  });

  it('returns null outside Home', () => {
    expect(
      computeCapturePanel({ width: 1280, height: 860 }, { section: 'library', captureOpen: true })
    ).toBeNull();
  });

  it('docks flush to the right of Home, left of the chat column', () => {
    const result = computeCapturePanel(
      { width: 1280, height: 860 },
      { chatDock: 'docked', captureOpen: true }
    );

    expect(result).toEqual({
      x: 1280 - CHAT_DOCK_WIDTH - CAPTURE_WIDTH,
      y: TOOLBAR_HEIGHT,
      width: CAPTURE_WIDTH,
      height: 860 - TOOLBAR_HEIGHT,
    });
    expect(result!.x + result!.width).toBe(1280 - CHAT_DOCK_WIDTH);
  });

  it('never overlaps the chat dock or rail and matches the shrunken page width', () => {
    const size = { width: 1280, height: 860 };
    const layout = computeLayout(size, { chatDock: 'docked', captureOpen: true });
    const panel = computeCapturePanel(size, { chatDock: 'docked', captureOpen: true });
    const chatLeft = size.width - CHAT_DOCK_WIDTH;

    expect(panel).not.toBeNull();
    expect(panel!.x).toBe(NAV_WIDTH_COLLAPSED + layout.content.width);
    expect(panel!.x + panel!.width).toBe(chatLeft);
  });

  it('extends to the window edge when the chat is floating', () => {
    const result = computeCapturePanel(
      { width: 1280, height: 860 },
      { chatDock: 'floating', captureOpen: true }
    );

    expect(result).toEqual({
      x: 1280 - CAPTURE_WIDTH,
      y: TOOLBAR_HEIGHT,
      width: CAPTURE_WIDTH,
      height: 860 - TOOLBAR_HEIGHT,
    });
  });

  it('clamps the panel width to the available content area', () => {
    const result = computeCapturePanel(
      { width: 100, height: 40 },
      { chatDock: 'off', captureOpen: true }
    );

    expect(result).toEqual({
      x: 56,
      y: TOOLBAR_HEIGHT,
      width: 44,
      height: 0,
    });
  });

  it('floors fractional window sizes', () => {
    const result = computeCapturePanel(
      { width: 1280.9, height: 860.9 },
      { chatDock: 'off', captureOpen: true }
    );

    expect(result).toEqual({
      x: 1280 - CAPTURE_WIDTH,
      y: TOOLBAR_HEIGHT,
      width: CAPTURE_WIDTH,
      height: 860 - TOOLBAR_HEIGHT,
    });
  });
});

describe('resolveChatDock', () => {
  it('floats only with the native addon and at least 380px of room', () => {
    expect(resolveChatDock({ nativeAvailable: true, fullscreen: false, spaceRight: 380 })).toBe(
      'floating'
    );
    expect(resolveChatDock({ nativeAvailable: true, fullscreen: false, spaceRight: 379 })).toBe(
      'docked'
    );
    expect(resolveChatDock({ nativeAvailable: true, fullscreen: false, spaceRight: 0 })).toBe(
      'docked'
    );
  });

  it('docks without the native addon or while fullscreen', () => {
    expect(resolveChatDock({ nativeAvailable: false, fullscreen: false, spaceRight: 900 })).toBe(
      'docked'
    );
    expect(resolveChatDock({ nativeAvailable: true, fullscreen: true, spaceRight: 900 })).toBe(
      'docked'
    );
  });
});

describe('computeOmniboxOverlayRect', () => {
  it('positions the overlay directly below the address field', () => {
    const rect = computeOmniboxOverlayRect({ x: 120, y: 60, width: 480, height: 32 }, 4, {
      width: 1280,
      height: 860,
    });

    expect(rect).toEqual({
      x: 120,
      y: 92,
      width: 480,
      height: 4 * OMNIBOX_ROW_HEIGHT + OMNIBOX_PANEL_PADDING,
    });
  });

  it('caps the overlay at the maximum number of rows', () => {
    const rect = computeOmniboxOverlayRect({ x: 120, y: 60, width: 480, height: 32 }, 20, {
      width: 1280,
      height: 860,
    });
    expect(rect.height).toBe(OMNIBOX_MAX_ROWS * OMNIBOX_ROW_HEIGHT + OMNIBOX_PANEL_PADDING);
  });

  it('clamps the rectangle inside the window', () => {
    const rect = computeOmniboxOverlayRect({ x: 1100, y: 700, width: 400, height: 32 }, 8, {
      width: 1280,
      height: 760,
    });
    expect(rect.x).toBe(1100);
    expect(rect.y).toBe(732);
    expect(rect.width).toBe(180);
    expect(rect.height).toBe(28);
  });

  it('returns a zero-height rectangle without rows', () => {
    const rect = computeOmniboxOverlayRect({ x: 120, y: 60, width: 480, height: 32 }, 0, {
      width: 1280,
      height: 860,
    });
    expect(rect.height).toBe(OMNIBOX_PANEL_PADDING);
  });
});
