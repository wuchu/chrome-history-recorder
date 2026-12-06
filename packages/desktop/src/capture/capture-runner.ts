import {
  DEFAULT_CAPTURE_CONFIG,
  type CaptureConfig,
  type CaptureSessionSnapshot,
  type CaptureSink,
  type CaptureStatus,
  type CompletedTrack,
  type VideoMode,
} from './types';
import { CaptureSessionStore } from './session-store';
import { PageSession } from './page-session';
import { TrackPairer, type Muxer, type TrackPair } from './mux';
import type { CaptureTarget } from './target';
import { resolveVideoCaptureMode } from './video-mode';

export interface CaptureRunnerOptions {
  tabId: string;
  sink: CaptureSink;
  muxer: Muxer;
  config?: Partial<CaptureConfig>;
  onState?: (snapshot: CaptureSessionSnapshot) => void;
}

/** One tab's capture state: session store, live page session, and overrides. */
export class CaptureRunner {
  readonly tabId: string;
  private readonly sink: CaptureSink;
  private readonly muxer: Muxer;
  private readonly session: CaptureSessionStore;
  private config: CaptureConfig;
  private pageSession: PageSession | null = null;
  private pairer: TrackPairer | null = null;
  private active = false;
  private defaultVideoMode: VideoMode;
  private videoModeByHost: Record<string, VideoMode> = {};
  private gapFillDefault: boolean;
  /** Explicit panel choice for this tab; beats host derivation. */
  private videoOverride: VideoMode | null = null;
  private gapFillOverride: boolean | null = null;

  constructor(options: CaptureRunnerOptions) {
    this.tabId = options.tabId;
    this.sink = options.sink;
    this.muxer = options.muxer;
    this.config = { ...DEFAULT_CAPTURE_CONFIG, ...options.config };
    this.defaultVideoMode = this.config.videoMode;
    this.gapFillDefault = this.config.gapFill;
    this.session = new CaptureSessionStore(options.tabId, options.onState);
    this.session.setVideoMode(this.config.videoMode);
    this.session.setGapFill(this.config.gapFill);
  }

  isActive(): boolean {
    return this.active;
  }

  getSnapshot(): CaptureSessionSnapshot {
    return this.session.snapshot();
  }

  /** Explicit mode choice for this tab's session. */
  setVideoMode(mode: VideoMode): void {
    this.videoOverride = mode;
    this.config.videoMode = mode;
    this.session.setVideoMode(mode);
    this.pageSession?.updateConfig({ videoMode: mode });
  }

  /** Explicit gap-fill choice for this tab's session. */
  setGapFill(enabled: boolean): void {
    this.gapFillOverride = enabled;
    this.config.gapFill = enabled;
    this.session.setGapFill(enabled);
    this.pageSession?.updateConfig({ gapFill: enabled });
  }

  /** Apply global default changes; per-tab overrides still win. */
  updateDefaults(
    defaultMode: VideoMode,
    byHost: Readonly<Record<string, VideoMode>>,
    gapFillDefault: boolean
  ): void {
    this.defaultVideoMode = defaultMode;
    this.videoModeByHost = { ...byHost };
    this.gapFillDefault = gapFillDefault;
    if (this.videoOverride === null) {
      this.config.videoMode = defaultMode;
      this.session.setVideoMode(defaultMode);
      this.pageSession?.updateConfig({ videoMode: defaultMode });
    }
    if (this.gapFillOverride === null) {
      this.config.gapFill = gapFillDefault;
      this.session.setGapFill(gapFillDefault);
      this.pageSession?.updateConfig({ gapFill: gapFillDefault });
    }
  }

  applyConfig(update: Partial<CaptureConfig>): void {
    this.config = { ...this.config, ...update };
    this.pageSession?.updateConfig(update);
  }

  async start(target: CaptureTarget, view: 'page' | 'agent'): Promise<void> {
    if (this.active) return;

    const mode =
      this.videoOverride ??
      resolveVideoCaptureMode(target.getUrl(), this.defaultVideoMode, this.videoModeByHost);
    this.config.videoMode = mode;
    this.session.setVideoMode(mode);
    if (this.gapFillOverride === null) {
      this.config.gapFill = this.gapFillDefault;
      this.session.setGapFill(this.gapFillDefault);
    }

    this.session.start({
      pageUrl: target.getUrl(),
      view,
      target: target.kind,
      targetId: target.id,
      targetLabel: target.label,
    });
    this.pairer = new TrackPairer({
      onPair: (pair) => {
        void this.muxPair(pair);
      },
      onUnpaired: (track) => {
        void this.saveStandalone(track);
      },
    });

    const pageSession = new PageSession(target, this.config, {
      onEvent: (event) => {
        this.session.record(event);
        if (event.kind === 'detached' && event.reason !== 'requested') {
          void this.stop(String(event.reason ?? 'detached'), 'error');
        }
      },
      onImage: (input) => {
        void this.saveImage(input);
      },
      onTrack: (track) => {
        this.pairer?.add(track);
      },
    });

    try {
      await pageSession.attach();
    } catch (error) {
      this.pairer.dispose();
      this.pairer = null;
      this.session.stop(String(error), 'error');
      throw error;
    }

    this.pageSession = pageSession;
    this.active = true;
  }

  async stop(reason?: string, status: CaptureStatus = 'stopped'): Promise<void> {
    const pageSession = this.pageSession;
    this.pageSession = null;
    this.active = false;

    if (pageSession) {
      await pageSession.detach().catch(() => undefined);
    }

    const pairer = this.pairer;
    this.pairer = null;
    pairer?.flush();
    pairer?.dispose();

    this.session.stop(reason, status);
    this.videoOverride = null;
    this.gapFillOverride = null;
    this.config.videoMode = this.defaultVideoMode;
    this.session.setVideoMode(this.defaultVideoMode);
    this.config.gapFill = this.gapFillDefault;
    this.session.setGapFill(this.gapFillDefault);
  }

  private async saveImage(input: {
    bytes: Buffer;
    mimeType: string;
    sourceUrl: string;
    pageUrl: string;
    capturedAt: string;
  }): Promise<void> {
    try {
      const saved = await this.sink.save({
        bytes: input.bytes,
        mimeType: input.mimeType,
        sourceUrl: input.sourceUrl,
        pageUrl: input.pageUrl,
        capturedAt: input.capturedAt,
      });
      this.session.record({
        kind: saved.duplicate ? 'image-duplicate' : 'image-saved',
        hash: saved.hash,
        size: saved.size,
        mimeType: saved.mimeType,
        sourceUrl: input.sourceUrl,
      });
    } catch (error) {
      this.session.record({
        kind: 'image-failed',
        url: input.sourceUrl,
        error: String(error),
      });
    }
  }

  private async muxPair(pair: TrackPair): Promise<void> {
    this.session.record({
      kind: 'video-muxing',
      videoUrl: pair.video.sourceUrl,
      audioUrl: pair.audio.sourceUrl,
    });

    try {
      const bytes = await this.muxer.mux(pair.video, pair.audio);
      const saved = await this.sink.save({
        bytes,
        mimeType: 'video/mp4',
        sourceUrl: pair.video.sourceUrl,
        pageUrl: pair.video.pageUrl,
      });
      this.session.record({
        kind: saved.duplicate ? 'video-duplicate' : 'video-muxed',
        hash: saved.hash,
        size: saved.size,
        mimeType: saved.mimeType,
        sourceUrl: pair.video.sourceUrl,
        trackKind: 'av',
      });
    } catch (error) {
      this.session.record({
        kind: 'video-mux-failed',
        url: pair.video.sourceUrl,
        error: String(error),
      });
      await this.saveStandalone(pair.video);
      await this.saveStandalone(pair.audio);
    }
  }

  private async saveStandalone(track: CompletedTrack): Promise<void> {
    try {
      const saved = await this.sink.save({
        bytes: track.bytes,
        mimeType: track.mimeType,
        sourceUrl: track.sourceUrl,
        pageUrl: track.pageUrl,
      });
      const unpaired = track.trackKind !== 'av';
      this.session.record({
        kind: saved.duplicate ? 'video-duplicate' : 'video-saved',
        hash: saved.hash,
        size: saved.size,
        mimeType: saved.mimeType,
        sourceUrl: track.sourceUrl,
        trackKind: track.trackKind,
        via: track.via,
        unpaired,
      });
      if (unpaired) {
        this.session.record({ kind: 'video-incomplete', url: track.sourceUrl });
      }
    } catch (error) {
      this.session.record({
        kind: 'video-failed',
        url: track.sourceUrl,
        error: String(error),
        trackKind: track.trackKind,
      });
    }
  }
}
