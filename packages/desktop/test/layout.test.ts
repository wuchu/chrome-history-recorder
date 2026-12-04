import { describe, expect, it } from 'vitest';
import {
  CAPTURE_HEIGHT,
  CHAT_WIDTH,
  NAV_WIDTH_COLLAPSED,
  NAV_WIDTH_EXPANDED,
  SECTION_HEADER_HEIGHT,
  TITLEBAR_HEIGHT,
  TOOLBAR_HEIGHT,
  TRAFFIC_LIGHT_RESERVE_WIDTH,
  computeCaptureOverlay,
  computeLayout,
  computeOmniboxOverlayRect,
  OMNIBOX_MAX_ROWS,
  OMNIBOX_PANEL_PADDING,
  OMNIBOX_ROW_HEIGHT,
} from '../src/window/layout';

describe('computeLayout', () => {
  it('keeps the Home chrome budget at the title band plus address row', () => {
    expect(TOOLBAR_HEIGHT).toBe(TITLEBAR_HEIGHT + 52);
    expect(TRAFFIC_LIGHT_RESERVE_WIDTH).toBeGreaterThanOrEqual(80);
  });

  it('lays out Home beside the collapsed rail and chat column', () => {
    const result = computeLayout({ width: 1280, height: 860 });

    expect(result.chrome).toEqual({ x: 0, y: 0, width: 1280, height: 860 });
    expect(result.section).toBe('home');
    expect(result.navWidth).toBe(NAV_WIDTH_COLLAPSED);
    expect(result.contentTop).toBe(TOOLBAR_HEIGHT);
    expect(result.content).toEqual({
      x: NAV_WIDTH_COLLAPSED,
      y: TOOLBAR_HEIGHT,
      width: 1280 - NAV_WIDTH_COLLAPSED - CHAT_WIDTH,
      height: 860 - TOOLBAR_HEIGHT,
    });
  });

  it('widens the content region when the rail is expanded', () => {
    const result = computeLayout({ width: 1280, height: 860 }, { navCollapsed: false });
    expect(result.navWidth).toBe(NAV_WIDTH_EXPANDED);
    expect(result.content.x).toBe(NAV_WIDTH_EXPANDED);
    expect(result.content.width).toBe(1280 - NAV_WIDTH_EXPANDED - CHAT_WIDTH);
  });

  it('uses the title band height for non-Home sections', () => {
    const result = computeLayout(
      { width: 1280, height: 860 },
      { section: 'library', navCollapsed: true, chatOpen: true }
    );
    expect(result.section).toBe('library');
    expect(SECTION_HEADER_HEIGHT).toBe(TITLEBAR_HEIGHT);
    expect(result.contentTop).toBe(TITLEBAR_HEIGHT);
    expect(result.content.y).toBe(TITLEBAR_HEIGHT);
    expect(result.content.height).toBe(860 - TITLEBAR_HEIGHT);
  });

  it('expands content when the chat column is closed', () => {
    const result = computeLayout(
      { width: 1280, height: 860 },
      { chatOpen: false, captureOpen: false }
    );
    expect(result.content.width).toBe(1280 - NAV_WIDTH_COLLAPSED);
    expect(result.content.height).toBe(860 - TOOLBAR_HEIGHT);
  });

  it('keeps content height when the capture panel opens', () => {
    const closed = computeLayout(
      { width: 1280, height: 860 },
      { chatOpen: true, captureOpen: false }
    );
    const open = computeLayout({ width: 1280, height: 860 }, { chatOpen: true, captureOpen: true });
    expect(open.content).toEqual(closed.content);
  });

  it('clamps content dimensions at zero for tiny windows', () => {
    const result = computeLayout({ width: 100, height: 40 });

    expect(result.content.width).toBe(0);
    expect(result.content.height).toBe(0);
  });

  it('floors fractional window sizes', () => {
    const result = computeLayout({ width: 1280.9, height: 860.9 });

    expect(result.chrome.width).toBe(1280);
    expect(result.chrome.height).toBe(860);
  });
});

describe('computeCaptureOverlay', () => {
  it('returns null when the capture panel is closed', () => {
    expect(computeCaptureOverlay({ width: 1280, height: 860 }, { chatOpen: true })).toBeNull();
  });

  it('returns null outside Home', () => {
    expect(
      computeCaptureOverlay({ width: 1280, height: 860 }, { section: 'library', captureOpen: true })
    ).toBeNull();
  });

  it('anchors the overlay to the bottom of the Home content area', () => {
    const result = computeCaptureOverlay(
      { width: 1280, height: 860 },
      { chatOpen: true, captureOpen: true }
    );

    expect(result).toEqual({
      x: NAV_WIDTH_COLLAPSED,
      y: 860 - CAPTURE_HEIGHT,
      width: 1280 - NAV_WIDTH_COLLAPSED - CHAT_WIDTH,
      height: CAPTURE_HEIGHT,
    });
  });

  it('never overlaps the chat column or rail', () => {
    const size = { width: 1280, height: 860 };
    const layout = computeLayout(size, { chatOpen: true, captureOpen: true });
    const overlay = computeCaptureOverlay(size, { chatOpen: true, captureOpen: true });
    const chatLeft = size.width - CHAT_WIDTH;

    expect(overlay).not.toBeNull();
    expect(overlay!.x).toBe(NAV_WIDTH_COLLAPSED);
    expect(overlay!.x + overlay!.width).toBeLessThanOrEqual(chatLeft);
    expect(overlay!.x + overlay!.width).toBe(layout.content.width + NAV_WIDTH_COLLAPSED);
  });

  it('spans the remaining width when the chat column is closed', () => {
    const result = computeCaptureOverlay(
      { width: 1280, height: 860 },
      { chatOpen: false, captureOpen: true }
    );

    expect(result).toEqual({
      x: NAV_WIDTH_COLLAPSED,
      y: 860 - CAPTURE_HEIGHT,
      width: 1280 - NAV_WIDTH_COLLAPSED,
      height: CAPTURE_HEIGHT,
    });
  });

  it('clamps the panel height to the available content area', () => {
    const result = computeCaptureOverlay(
      { width: 100, height: 40 },
      { chatOpen: false, captureOpen: true }
    );

    expect(result).toEqual({
      x: NAV_WIDTH_COLLAPSED,
      y: 40,
      width: 100 - NAV_WIDTH_COLLAPSED,
      height: 0,
    });
  });

  it('floors fractional window sizes', () => {
    const result = computeCaptureOverlay(
      { width: 1280.9, height: 860.9 },
      { chatOpen: false, captureOpen: true }
    );

    expect(result).toEqual({
      x: NAV_WIDTH_COLLAPSED,
      y: 860 - CAPTURE_HEIGHT,
      width: 1280 - NAV_WIDTH_COLLAPSED,
      height: CAPTURE_HEIGHT,
    });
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
