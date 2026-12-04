export type SectionId = 'home' | 'library' | 'tags' | 'tasks' | 'settings';

/** Full-width custom title band at the top of the window. */
export const TITLEBAR_HEIGHT = 44;
/** Leading space reserved for the native macOS traffic lights. */
export const TRAFFIC_LIGHT_RESERVE_WIDTH = 80;
/** Home total chrome height: title band plus address row. */
export const TOOLBAR_HEIGHT = 96;
/** @deprecated section titles render in the title band; kept as an alias. */
export const SECTION_HEADER_HEIGHT = TITLEBAR_HEIGHT;
export const NAV_WIDTH_COLLAPSED = 56;
export const NAV_WIDTH_EXPANDED = 200;
export const CHAT_WIDTH = 360;
export const CAPTURE_HEIGHT = 200;
/** @deprecated kept as an alias for the global chat column width. */
export const SIDEBAR_WIDTH = CHAT_WIDTH;
export const OMNIBOX_ROW_HEIGHT = 36;
export const OMNIBOX_PANEL_PADDING = 8;
export const OMNIBOX_MAX_ROWS = 8;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowSize {
  width: number;
  height: number;
}

export interface LayoutOptions {
  section?: SectionId;
  navCollapsed?: boolean;
  chatOpen?: boolean;
  captureOpen?: boolean;
}

export interface ViewLayout {
  chrome: Rect;
  content: Rect;
  navWidth: number;
  contentTop: number;
  section: SectionId;
}

export function resolveNavWidth(options: LayoutOptions = {}): number {
  return options.navCollapsed === false ? NAV_WIDTH_EXPANDED : NAV_WIDTH_COLLAPSED;
}

function contentTopFor(section: SectionId): number {
  return section === 'home' ? TOOLBAR_HEIGHT : TITLEBAR_HEIGHT;
}

export function computeLayout(size: WindowSize, options: LayoutOptions = {}): ViewLayout {
  const width = Math.max(0, Math.floor(size.width));
  const height = Math.max(0, Math.floor(size.height));
  const section = options.section ?? 'home';
  const chatOpen = options.chatOpen !== false;
  const navWidth = resolveNavWidth(options);
  const contentTop = contentTopFor(section);

  return {
    chrome: { x: 0, y: 0, width, height },
    navWidth,
    contentTop,
    section,
    content: {
      x: navWidth,
      y: contentTop,
      width: Math.max(0, width - navWidth - (chatOpen ? CHAT_WIDTH : 0)),
      height: Math.max(0, height - contentTop),
    },
  };
}

/**
 * Position the omnibox suggestion overlay directly below the address field.
 * `input` is the address field's rectangle in window coordinates; the result is
 * clamped to the window and sized by the number of suggestion rows.
 */
export function computeOmniboxOverlayRect(input: Rect, rows: number, size: WindowSize): Rect {
  const windowWidth = Math.max(0, Math.floor(size.width));
  const windowHeight = Math.max(0, Math.floor(size.height));
  const x = Math.max(0, Math.round(input.x));
  const y = Math.max(0, Math.round(input.y + input.height));
  const availableWidth = Math.max(0, windowWidth - x);
  const width = Math.min(Math.max(160, Math.round(input.width)), availableWidth);
  const rowCount = Math.max(0, Math.min(OMNIBOX_MAX_ROWS, Math.floor(rows)));
  const desired = rowCount * OMNIBOX_ROW_HEIGHT + OMNIBOX_PANEL_PADDING;
  const height = Math.max(0, Math.min(desired, windowHeight - y));
  return { x, y, width, height };
}

export function computeCaptureOverlay(size: WindowSize, options: LayoutOptions = {}): Rect | null {
  if (options.captureOpen !== true) return null;
  const section = options.section ?? 'home';
  if (section !== 'home') return null;

  const width = Math.max(0, Math.floor(size.width));
  const height = Math.max(0, Math.floor(size.height));
  const chatOpen = options.chatOpen !== false;
  const navWidth = resolveNavWidth(options);
  const availableHeight = Math.max(0, height - TOOLBAR_HEIGHT);
  const panelHeight = Math.min(CAPTURE_HEIGHT, availableHeight);

  return {
    x: navWidth,
    y: height - panelHeight,
    width: Math.max(0, width - navWidth - (chatOpen ? CHAT_WIDTH : 0)),
    height: panelHeight,
  };
}
