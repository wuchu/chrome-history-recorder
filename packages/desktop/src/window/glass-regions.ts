import {
  TITLEBAR_HEIGHT,
  TOOLBAR_HEIGHT,
  type ChatDock,
  type SectionId,
  type ViewLayout,
} from './layout';

export type GlassRegionId = 'titlebar' | 'nav' | 'toolbar' | 'chat' | 'chat-floating';

export interface GlassRegion {
  id: GlassRegionId;
  x: number;
  y: number;
  width: number;
  height: number;
  cornerRadius: number;
}

export interface GlassRegionOptions {
  section?: SectionId;
  chatDock?: ChatDock;
}

/** Radius of the full-window material behind the floating chat sidecar. */
export const FLOATING_CHAT_RADIUS = 16;

/**
 * Regions are expressed in content-view coordinates (top-left origin), the same
 * space `computeLayout` uses, so the native side only has to flip them once.
 * The title band spans the full width; the rail and toolbar tile the space
 * below it without overlapping.
 */
export function computeGlassRegions(
  layout: ViewLayout,
  options: GlassRegionOptions = {}
): GlassRegion[] {
  const width = Math.max(0, Math.floor(layout.chrome.width));
  const height = Math.max(0, Math.floor(layout.chrome.height));
  if (width === 0 || height === 0) return [];

  const section = options.section ?? layout.section;
  const chatDock: ChatDock = options.chatDock ?? (layout.chatRect !== null ? 'docked' : 'off');
  const navWidth = Math.max(0, Math.min(layout.navWidth, width));
  const titleHeight = Math.max(0, Math.min(TITLEBAR_HEIGHT, height));

  const regions: GlassRegion[] = [
    { id: 'titlebar', x: 0, y: 0, width, height: titleHeight, cornerRadius: 0 },
  ];

  const belowBand = Math.max(0, height - TITLEBAR_HEIGHT);
  if (navWidth > 0 && belowBand > 0) {
    regions.push({
      id: 'nav',
      x: 0,
      y: TITLEBAR_HEIGHT,
      width: navWidth,
      height: belowBand,
      cornerRadius: 0,
    });
  }

  const chatRect = chatDock === 'docked' ? layout.chatRect : null;
  const toolbarRight = chatRect ? chatRect.x : width;
  if (section === 'home' && height > TITLEBAR_HEIGHT) {
    const toolbarWidth = Math.max(0, toolbarRight - navWidth);
    const toolbarHeight = Math.min(TOOLBAR_HEIGHT - TITLEBAR_HEIGHT, height - TITLEBAR_HEIGHT);
    if (toolbarWidth > 0 && toolbarHeight > 0) {
      regions.push({
        id: 'toolbar',
        x: navWidth,
        y: TITLEBAR_HEIGHT,
        width: toolbarWidth,
        height: toolbarHeight,
        cornerRadius: 0,
      });
    }
  }

  if (chatRect && chatRect.width > 0 && chatRect.height > 0) {
    regions.push({
      id: 'chat',
      x: chatRect.x,
      y: chatRect.y,
      width: chatRect.width,
      height: chatRect.height,
      cornerRadius: 0,
    });
  }

  return regions;
}

export function computeFloatingGlassRegion(width: number, height: number): GlassRegion | null {
  if (width <= 0 || height <= 0) return null;
  return {
    id: 'chat-floating',
    x: 0,
    y: 0,
    width: Math.floor(width),
    height: Math.floor(height),
    cornerRadius: FLOATING_CHAT_RADIUS,
  };
}
