import { BaseWindow, screen, WebContentsView, type Rectangle, type WebContents } from 'electron';
import path from 'node:path';
import type { GlassBackend } from '../ipc/contract';
import { hardenChromeView } from '../security';
import { createGlassController, type GlassRegionController } from '../window/glass';
import { computeFloatingGlassRegion } from '../window/glass-regions';
import { windowOrderBackend, type WindowOrderBackend } from '../window/window-order';

export const CHAT_WINDOW_WIDTH = 400;
/** The chat window tucks 28px behind the main window's right edge when open. */
export const CHAT_WINDOW_OVERLAP = 28;
export const CHAT_SLIDE_DURATION_MS = 380;
const CHAT_HIDE_DELAY_MS = CHAT_SLIDE_DURATION_MS + 40;
const CHAT_REVEAL_SETTLE_MS = 50;

export type ChatPresentation = 'off' | 'floating' | 'docked';

export interface ChatFloatingGeometry {
  open: Rectangle;
  closed: Rectangle;
}

/**
 * Floating chat geometry in Electron screen coordinates. Open tucks 28px under
 * the main window; closed moves the whole 400px window under it.
 */
export function computeChatFloatingGeometry(main: Rectangle): ChatFloatingGeometry {
  const right = main.x + main.width;
  const base = { y: main.y, width: CHAT_WINDOW_WIDTH, height: main.height };
  return {
    open: { ...base, x: right - CHAT_WINDOW_OVERLAP },
    closed: { ...base, x: right - CHAT_WINDOW_WIDTH },
  };
}

export interface ChatWindowHostOptions {
  getMainWindow: () => BaseWindow | null;
  loadContent: (contents: WebContents) => Promise<void>;
  backgroundColor?: string;
  glassBackend?: GlassBackend;
  glassTint?: string;
  backend?: WindowOrderBackend;
  /** Called after main-window or display geometry changes settle. */
  onGeometryChange?: () => void;
}

interface FrameAnimation {
  from: Rectangle;
  to: Rectangle;
  durationMs: number;
  startedAt: number;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Owns the single chat renderer across both presentations. Floating mode uses
 * one frameless, opaque `BaseWindow`; docked mode reparents the same
 * `WebContentsView` into the main window so drafts, scroll, and tool state
 * survive the switch without a reload.
 */
export class ChatWindowHost {
  private readonly getMainWindow: ChatWindowHostOptions['getMainWindow'];
  private readonly loadContent: ChatWindowHostOptions['loadContent'];
  private backgroundColor: string;
  private glassBackend: GlassBackend;
  private glassTint: string;
  private glassController: GlassRegionController | null = null;
  private readonly backend: WindowOrderBackend;
  private readonly onGeometryChange?: () => void;

  private chatWindow: BaseWindow | null = null;
  private chatView: WebContentsView | null = null;
  private loadPromise: Promise<void> | null = null;
  private presentation: ChatPresentation = 'off';
  private visible = false;
  private attached = false;
  private docked = false;
  private animation: FrameAnimation | null = null;
  private animationTimer: NodeJS.Timeout | null = null;
  private hideTimer: NodeJS.Timeout | null = null;
  private destroyed = false;

  /**
   * Native child windows follow the parent on their own, so move events only
   * re-evaluate the presentation. The JS fallback has no native binding and
   * syncs the frame manually.
   */
  private readonly handleMainMove = (): void => {
    if (this.backend.mode !== 'native') this.syncGeometry();
    this.onGeometryChange?.();
  };
  /** Resizing does not move native children; always sync height and anchor. */
  private readonly handleGeometryChange = (): void => {
    this.syncGeometry();
    this.onGeometryChange?.();
  };
  private readonly handleDisplayChange = (): void => {
    this.syncGeometry();
    this.onGeometryChange?.();
  };
  private readonly handleMainFocus = (): void => {
    if (this.presentation !== 'floating') return;
    if (this.backend.mode === 'native') {
      // Hidden windows drop their child relationship; re-press on focus so a
      // stale binding can never leave the sidecar floating unattached.
      if (this.visible) this.attachBelowMain();
      return;
    }
    this.getMainWindow()?.moveTop();
  };

  constructor(options: ChatWindowHostOptions) {
    this.getMainWindow = options.getMainWindow;
    this.loadContent = options.loadContent;
    this.backgroundColor = options.backgroundColor ?? '#F1EDE6';
    this.glassBackend = options.glassBackend ?? 'opaque';
    this.glassTint = options.glassTint ?? '#EFEFEE';
    this.backend = options.backend ?? windowOrderBackend();
    this.onGeometryChange = options.onGeometryChange;

    const main = this.getMainWindow();
    main?.on('move', this.handleMainMove);
    main?.on('resize', this.handleGeometryChange);
    main?.on('focus', this.handleMainFocus);
    screen.on('display-metrics-changed', this.handleDisplayChange);
  }

  currentPresentation(): ChatPresentation {
    return this.presentation;
  }

  isVisible(): boolean {
    return this.visible || this.docked;
  }

  get view(): WebContentsView | null {
    return this.chatView;
  }

  get window(): BaseWindow | null {
    return this.chatWindow;
  }

  /** Update the window canvas so unused areas match the active theme. */
  setBackgroundColor(color: string): void {
    this.backgroundColor = color;
    if (this.chatWindow && !this.chatWindow.isDestroyed()) {
      this.chatWindow.setBackgroundColor(color);
    }
  }

  /** Re-tint the native material when the resolved theme changes. */
  setGlassTint(tint: string): void {
    this.glassTint = tint;
    this.glassController?.setTint(tint);
  }

  /**
   * Move the chat to the requested presentation. `dockRect` is required for
   * `docked` and ignored otherwise. Switching between floating and docked
   * reparents the live view; toggling interrupted slides resume from the
   * computed in-flight frame.
   */
  async apply(
    presentation: ChatPresentation,
    dockRect: Rectangle | null = null,
    options: { animate?: boolean; focus?: boolean } = {}
  ): Promise<void> {
    if (this.destroyed) return;
    const main = this.getMainWindow();
    if (!main) return;
    const target: ChatPresentation = presentation === 'docked' && !dockRect ? 'off' : presentation;
    const animate = options.animate !== false;
    const previous = this.presentation;
    this.presentation = target;

    if (target === 'docked') {
      this.ensureWindow();
      if (!this.chatWindow) return;
      await this.loadPromise;
      if (this.destroyed || this.presentation !== 'docked' || !this.chatWindow) return;
      this.clearHideTimer();
      this.clearAnimationTimer();
      this.animation = null;
      if (this.visible) {
        this.visible = false;
        this.chatWindow.hide();
      }
      if (this.attached) {
        try {
          this.backend.detach(main, this.chatWindow);
        } catch {
          // Window may already be gone.
        }
        this.attached = false;
      }
      this.dock(main, dockRect as Rectangle);
      return;
    }

    if (this.docked) this.undock();
    if (target === 'off') {
      this.close(animate);
      return;
    }

    this.ensureWindow();
    if (!this.chatWindow) return;
    await this.loadPromise;
    if (this.destroyed || this.presentation !== 'floating' || !this.chatWindow) return;

    if (!main.isVisible()) {
      await this.whenMainVisible(main);
      if (this.destroyed || this.presentation !== 'floating' || !this.chatWindow) return;
      if (main.isDestroyed()) return;
    }

    const geometry = computeChatFloatingGeometry(main.getBounds());
    this.clearHideTimer();
    const revealed = !this.visible;
    if (revealed) {
      this.terminateAnimation(geometry.closed);
      if (options.focus === false) this.chatWindow.showInactive();
      else this.chatWindow.show();
      this.visible = true;
    }
    this.attachBelowMain();
    if (this.backend.mode === 'js') main.moveTop();
    if (previous === 'docked') {
      // Keep the docked size until the window is visible, then open instantly.
      this.terminateAnimation(geometry.open);
      return;
    }
    if (revealed) {
      // The window is fully covered by the main window here, so the settle
      // cannot expose an unpainted canvas.
      await this.settleBeforeReveal();
      if (this.destroyed || this.presentation !== 'floating' || !this.chatWindow) return;
    }
    const open = computeChatFloatingGeometry(main.getBounds()).open;
    if (animate) {
      this.startAnimation(open, CHAT_SLIDE_DURATION_MS);
    } else {
      this.terminateAnimation(open);
    }
  }

  /** Update the docked frame after a layout pass (no animation). */
  updateDockRect(rect: Rectangle): void {
    if (this.presentation !== 'docked' || !this.chatView) return;
    this.chatView.setBounds(rect);
  }

  /**
   * `BaseWindow` does not lay out child views, so the chat renderer only fills
   * the window if we mirror every content-size change onto the view. Docked
   * bounds stay owned by the layout `chatRect`.
   */
  private syncViewToWindow(): void {
    if (this.docked || !this.chatWindow || !this.chatView) return;
    if (this.chatWindow.isDestroyed() || this.chatView.webContents.isDestroyed()) return;
    const [width, height] = this.chatWindow.getContentSize();
    this.chatView.setBounds({ x: 0, y: 0, width, height });
  }

  /** Keep height and the horizontal anchor in sync without animating. */
  syncGeometry(): void {
    if (this.presentation === 'docked') return;
    if (!this.chatWindow || !this.visible) return;
    if (this.animation) {
      if (Date.now() - this.animation.startedAt < this.animation.durationMs) return;
      // The animator finished without a completion callback (or one was lost);
      // clear the stale state so synchronization resumes.
      this.clearAnimationTimer();
      this.animation = null;
    }
    const main = this.getMainWindow();
    if (!main) return;
    const geometry = computeChatFloatingGeometry(main.getBounds());
    this.backend.setFrame(this.chatWindow, geometry.open);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.clearHideTimer();
    this.clearAnimationTimer();
    this.animation = null;
    this.glassController?.dispose();
    this.glassController = null;
    const main = this.getMainWindow();
    main?.removeListener('move', this.handleMainMove);
    main?.removeListener('resize', this.handleGeometryChange);
    main?.removeListener('focus', this.handleMainFocus);
    screen.removeListener('display-metrics-changed', this.handleDisplayChange);
    if (this.docked && main && this.chatView) {
      try {
        main.contentView.removeChildView(this.chatView);
      } catch {
        // Main window may already be gone.
      }
    }
    this.docked = false;
    if (this.chatWindow) {
      if (this.attached) {
        try {
          this.backend.detach(main as BaseWindow, this.chatWindow);
        } catch {
          // Window may already be gone.
        }
      }
      if (this.chatView && !this.chatView.webContents.isDestroyed()) {
        this.chatView.webContents.close();
      }
      if (!this.chatWindow.isDestroyed()) this.chatWindow.destroy();
    }
    this.attached = false;
    this.chatWindow = null;
    this.chatView = null;
    this.visible = false;
  }

  private close(animate: boolean): void {
    if (!this.chatWindow || !this.visible) return;
    const main = this.getMainWindow();
    if (!main) return;
    this.clearHideTimer();
    const geometry = computeChatFloatingGeometry(main.getBounds());
    if (!animate) {
      this.terminateAnimation(geometry.closed);
      this.visible = false;
      this.chatWindow.hide();
      this.attached = false;
      return;
    }
    this.startAnimation(geometry.closed, CHAT_SLIDE_DURATION_MS);
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      if (this.presentation === 'off' && this.chatWindow) {
        this.visible = false;
        this.chatWindow.hide();
        // macOS drops the child relationship when a window is ordered out.
        this.attached = false;
      }
    }, CHAT_HIDE_DELAY_MS);
  }

  private startAnimation(target: Rectangle, durationMs: number): void {
    if (!this.chatWindow) return;
    const from = this.animation ? this.animationFrame() : this.chatWindow.getBounds();
    const previousTimer = this.hideTimer;
    this.hideTimer = null;
    if (previousTimer) clearTimeout(previousTimer);
    this.clearAnimationTimer();
    this.backend.animateFrame(this.chatWindow, target, durationMs);
    this.animation = { from, to: target, durationMs, startedAt: Date.now() };
    // The AppKit animator has no completion callback; expire the state so
    // geometry synchronization re-enables once the slide is over, and pin the
    // final frame because the animator can be skipped (inactive app, reduced
    // motion, fully occluded window).
    this.animationTimer = setTimeout(() => {
      this.animationTimer = null;
      this.animation = null;
      if (!this.chatWindow || this.chatWindow.isDestroyed()) return;
      this.backend.setFrame(this.chatWindow, target);
    }, durationMs + 20);
  }

  private animationFrame(): Rectangle {
    const animation = this.animation as FrameAnimation;
    const t = clamp01((Date.now() - animation.startedAt) / animation.durationMs);
    const eased = easeInOut(t);
    return {
      x: Math.round(lerp(animation.from.x, animation.to.x, eased)),
      y: Math.round(lerp(animation.from.y, animation.to.y, eased)),
      width: Math.round(lerp(animation.from.width, animation.to.width, eased)),
      height: Math.round(lerp(animation.from.height, animation.to.height, eased)),
    };
  }

  /** Cancel any in-flight animation by snapping to `frame` immediately. */
  private terminateAnimation(frame: Rectangle): void {
    if (!this.chatWindow) return;
    this.clearAnimationTimer();
    this.backend.setFrame(this.chatWindow, frame);
    this.animation = null;
  }

  /**
   * One short tick so a window that was just shown can commit its first frame
   * before the slide starts exposing it past the main window's edge.
   */
  private settleBeforeReveal(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, CHAT_REVEAL_SETTLE_MS));
  }

  /** Wait for the main window so the sidecar is never visible on its own. */
  private whenMainVisible(main: BaseWindow): Promise<void> {
    if (main.isDestroyed() || main.isVisible()) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const finish = (): void => {
        if (settled) return;
        settled = true;
        clearInterval(timer);
        main.removeListener('closed', onClosed);
        resolve();
      };
      const onClosed = (): void => finish();
      // BaseWindow does not emit 'show', so poll visibility instead.
      const timer = setInterval(() => {
        if (this.destroyed || main.isDestroyed() || main.isVisible()) finish();
      }, 16);
      main.once('closed', onClosed);
    });
  }

  private ensureWindow(): void {
    if (this.chatWindow) return;
    const glass = this.glassBackend !== 'opaque';
    const win = new BaseWindow({
      width: CHAT_WINDOW_WIDTH,
      height: 600,
      show: false,
      frame: false,
      transparent: glass,
      backgroundColor: glass ? '#00000000' : this.backgroundColor,
      ...(this.glassBackend === 'vibrancy'
        ? { vibrancy: 'under-window' as const, visualEffectState: 'followWindow' as const }
        : {}),
      roundedCorners: true,
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      title: 'Copilot',
    });

    const view = new WebContentsView({
      webPreferences: {
        partition: 'persist:ui',
        preload: path.join(__dirname, '..', 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: false,
        webviewTag: false,
      },
    });
    win.contentView.addChildView(view);
    view.setBounds({ x: 0, y: 0, width: CHAT_WINDOW_WIDTH, height: 600 });
    if (glass) view.setBackgroundColor('#00000000');
    hardenChromeView(view);

    this.chatWindow = win;
    this.chatView = view;
    this.glassController =
      this.glassBackend === 'liquid' ? createGlassController(win, this.glassTint) : null;
    this.syncGlass();
    this.loadPromise = this.loadContent(view.webContents);

    // Mirror every frame change (open, main-window resize, undock restore)
    // onto the view so the renderer viewport matches the window content area.
    win.on('resize', () => {
      this.syncViewToWindow();
      this.syncGlass();
    });

    win.on('close', () => {
      this.glassController?.dispose();
      this.glassController = null;
    });

    win.on('closed', () => {
      this.glassController?.dispose();
      this.glassController = null;
      if (this.chatWindow === win) {
        this.chatWindow = null;
        this.chatView = null;
        this.visible = false;
        this.attached = false;
        this.docked = false;
      }
    });
  }

  /** The floating sidecar gets one full-window material region, corners included. */
  private syncGlass(): void {
    if (!this.glassController) return;
    if (!this.chatWindow || this.chatWindow.isDestroyed()) return;
    const [width, height] = this.chatWindow.getContentSize();
    const region = computeFloatingGlassRegion(width, height);
    this.glassController.sync(region ? [region] : []);
  }

  private clearHideTimer(): void {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  private clearAnimationTimer(): void {
    if (this.animationTimer) {
      clearTimeout(this.animationTimer);
      this.animationTimer = null;
    }
  }

  private attachBelowMain(): void {
    if (!this.chatWindow) return;
    const main = this.getMainWindow();
    if (!main) return;
    if (this.backend.mode !== 'native') return;
    try {
      // AppKit drops the child binding when a window is ordered out, and
      // addChildWindow: is a no-op while one already exists. Always detach
      // first so every show re-presses the sidecar beneath the parent.
      try {
        this.backend.detach(main, this.chatWindow);
      } catch {
        // Window was not currently a child.
      }
      this.backend.orderBelow(main, this.chatWindow);
      this.attached = true;
    } catch (error) {
      this.attached = false;
      console.warn('[chat-host] failed to attach chat below main:', String(error));
    }
  }

  private dock(main: BaseWindow, rect: Rectangle): void {
    if (!this.chatView || !this.chatWindow || this.docked) {
      if (this.docked) this.chatView?.setBounds(rect);
      return;
    }
    this.chatWindow.contentView.removeChildView(this.chatView);
    main.contentView.addChildView(this.chatView);
    this.chatView.setBounds(rect);
    this.docked = true;
  }

  private undock(): void {
    if (!this.docked) return;
    this.docked = false;
    const view = this.chatView;
    const main = this.getMainWindow();
    if (!view || !this.chatWindow) return;
    if (main) {
      try {
        main.contentView.removeChildView(view);
      } catch {
        // View may already be detached.
      }
    }
    const [width, height] = this.chatWindow.getContentSize();
    this.chatWindow.contentView.addChildView(view);
    view.setBounds({ x: 0, y: 0, width: width || CHAT_WINDOW_WIDTH, height });
  }
}
