export type SectionId = 'home' | 'library' | 'tags' | 'automations' | 'settings';

/** Chat presentation: hidden, floating sidecar, or docked right column. */
export type ChatDock = 'off' | 'floating' | 'docked';

/**
 * Pick the chat presentation for a visible chat. Native macOS child windows can
 * float beside the app when there is enough screen room; everywhere else the
 * chat embeds in the main window.
 */
export function resolveChatDock(options: {
  nativeAvailable: boolean;
  fullscreen: boolean;
  spaceRight: number;
}): Exclude<ChatDock, 'off'> {
  if (!options.nativeAvailable || options.fullscreen) return 'docked';
  return options.spaceRight < CHAT_DOCK_THRESHOLD ? 'docked' : 'floating';
}

/** Full-width custom title band at the top of the window. */
export const TITLEBAR_HEIGHT = 44;
/** Leading space reserved for the native macOS traffic lights. */
export const TRAFFIC_LIGHT_RESERVE_WIDTH = 80;
/** Height of the Home address row under the title band. */
export const TOOLBAR_ROW_HEIGHT = 52;
/** Home content top: title band plus address row. */
export const TOOLBAR_HEIGHT = TITLEBAR_HEIGHT + TOOLBAR_ROW_HEIGHT;
/** @deprecated section titles render in the title band; kept as an alias. */
export const SECTION_HEADER_HEIGHT = TITLEBAR_HEIGHT;
export const NAV_WIDTH_COLLAPSED = 56;
export const NAV_WIDTH_EXPANDED = 200;
/** Docked chat column width; the floating sidecar uses the same 400px width. */
export const CHAT_DOCK_WIDTH = 400;
/** @deprecated the in-window chat column is replaced by the sidecar/dock. */
export const CHAT_WIDTH = 360;
export const CAPTURE_WIDTH = 320;
/** @deprecated kept as an alias for the docked chat column width. */
export const SIDEBAR_WIDTH = CHAT_DOCK_WIDTH;
export const OMNIBOX_ROW_HEIGHT = 36;
export const OMNIBOX_PANEL_PADDING = 8;
export const OMNIBOX_MAX_ROWS = 8;
/** Space required to the right of the main window before the chat docks. */
export const CHAT_DOCK_THRESHOLD = 380;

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
  chatDock?: ChatDock;
  captureOpen?: boolean;
}

export interface ViewLayout {
  chrome: Rect;
  content: Rect;
  /** Opaque fallback behind all content views; includes the capture dock, excludes the chat dock. */
  backdrop: Rect;
  navWidth: number;
  contentTop: number;
  section: SectionId;
  chatRect: Rect | null;
}

export function resolveNavWidth(options: LayoutOptions = {}): number {
  return options.navCollapsed === false ? NAV_WIDTH_EXPANDED : NAV_WIDTH_COLLAPSED;
}

/** Workspace top: below the address row on Home, right under the band elsewhere. */
function contentTopFor(section: SectionId): number {
  return section === 'home' ? TOOLBAR_HEIGHT : TITLEBAR_HEIGHT;
}

function isChatDocked(options: LayoutOptions): boolean {
  return options.chatDock === 'docked';
}

function resolveChatWidth(width: number, options: LayoutOptions): number {
  if (!isChatDocked(options)) return 0;
  return Math.min(CHAT_DOCK_WIDTH, Math.max(0, width));
}

function resolveCaptureWidth(
  width: number,
  navWidth: number,
  chatWidth: number,
  options: LayoutOptions
): number {
  const section = options.section ?? 'home';
  if (section !== 'home' || options.captureOpen !== true) return 0;
  const chatLeft = width - chatWidth;
  const available = Math.max(0, chatLeft - navWidth);
  return Math.min(CAPTURE_WIDTH, available);
}

export function computeLayout(size: WindowSize, options: LayoutOptions = {}): ViewLayout {
  const width = Math.max(0, Math.floor(size.width));
  const height = Math.max(0, Math.floor(size.height));
  const section = options.section ?? 'home';
  const navWidth = resolveNavWidth(options);
  const contentTop = contentTopFor(section);
  const chatWidth = resolveChatWidth(width, options);
  const captureWidth = resolveCaptureWidth(width, navWidth, chatWidth, options);
  const chatRect: Rect | null =
    chatWidth > 0
      ? {
          x: Math.max(0, width - chatWidth),
          y: TITLEBAR_HEIGHT,
          width: chatWidth,
          height: Math.max(0, height - TITLEBAR_HEIGHT),
        }
      : null;

  const contentRight = Math.max(0, width - chatWidth - captureWidth);

  return {
    chrome: { x: 0, y: 0, width, height },
    navWidth,
    contentTop,
    section,
    chatRect,
    content: {
      x: navWidth,
      y: contentTop,
      width: Math.max(0, contentRight - navWidth),
      height: Math.max(0, height - contentTop),
    },
    backdrop: {
      x: navWidth,
      y: contentTop,
      width: Math.max(0, width - chatWidth - navWidth),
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

export function computeCapturePanel(size: WindowSize, options: LayoutOptions = {}): Rect | null {
  if (options.captureOpen !== true) return null;
  const section = options.section ?? 'home';
  if (section !== 'home') return null;

  const width = Math.max(0, Math.floor(size.width));
  const height = Math.max(0, Math.floor(size.height));
  const navWidth = resolveNavWidth(options);
  const chatWidth = resolveChatWidth(width, options);
  const panelWidth = resolveCaptureWidth(width, navWidth, chatWidth, options);
  if (panelWidth <= 0) return null;
  const right = width - chatWidth;

  return {
    x: Math.max(0, right - panelWidth),
    y: TOOLBAR_HEIGHT,
    width: panelWidth,
    height: Math.max(0, height - TOOLBAR_HEIGHT),
  };
}
