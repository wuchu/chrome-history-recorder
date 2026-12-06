import { DEFAULT_CAPTURE_CONFIG } from './types';
import type {
  CaptureConfig,
  CaptureSessionSnapshot,
  CaptureSink,
  CaptureStatus,
  CompletedTrack,
  MediaCandidate,
  VideoMode,
} from './types';
import { CaptureSessionStore } from './session-store';
import { PageSession } from './page-session';
import { TrackPairer, type Muxer, type TrackPair } from './mux';
import { saveCandidates, scanPage, type OneShotSaveResult } from './one-shot';
import type { CaptureTarget } from './target';
import type { PageScanResult } from './types';
import { resolveVideoCaptureMode } from './video-mode';

export interface CaptureServiceOptions {
  sink: CaptureSink;
  muxer: Muxer;
  onState?: (snapshot: CaptureSessionSnapshot) => void;
  config?: Partial<CaptureConfig>;
}

export class CaptureService {
  private readonly sink: CaptureSink;
  private readonly muxer: Muxer;
  private readonly session: CaptureSessionStore;
  private config: CaptureConfig;
  private pageSession: PageSession | null = null;
  private pairer: TrackPairer | null = null;
  private active = false;
  /** Host-derived mode applied when a session starts. */
  private defaultVideoMode: VideoMode;
  private videoModeByHost: Record<string, VideoMode> = {};
  /** Explicit panel choice for the current session; beats host derivation. */
  private sessionVideoOverride: VideoMode | null = null;

  constructor(options: CaptureServiceOptions) {
    this.sink = options.sink;
    this.muxer = options.muxer;
    this.config = { ...DEFAULT_CAPTURE_CONFIG, ...options.config };
    this.defaultVideoMode = this.config.videoMode;
    this.session = new CaptureSessionStore(options.onState);
    this.session.setVideoMode(this.config.videoMode);
    this.session.setGapFill(this.config.gapFill);
  }

  isActive(): boolean {
    return this.active;
  }

  getSnapshot(): CaptureSessionSnapshot {
    return this.session.snapshot();
  }

  /** Explicit mode choice, e.g. the capture panel; overrides host defaults for the session. */
  setVideoMode(mode: VideoMode): void {
    this.sessionVideoOverride = mode;
    this.config.videoMode = mode;
    this.session.setVideoMode(mode);
    this.pageSession?.updateConfig({ videoMode: mode });
  }

  /** Persisted defaults; an explicit session choice still wins. */
  setVideoModeDefaults(defaultMode: VideoMode, byHost: Readonly<Record<string, VideoMode>>): void {
    this.defaultVideoMode = defaultMode;
    this.videoModeByHost = { ...byHost };
    if (!this.active && this.sessionVideoOverride === null) {
      this.config.videoMode = defaultMode;
      this.session.setVideoMode(defaultMode);
    }
  }

  /** Persisted size limits; clamped to positive values. */
  setSizeLimits(limits: { maxImageBytes?: number; maxVideoBytes?: number }): void {
    const update: Partial<CaptureConfig> = {};
    if (typeof limits.maxImageBytes === 'number' && limits.maxImageBytes > 0) {
      update.maxImageBytes = Math.floor(limits.maxImageBytes);
    }
    if (typeof limits.maxVideoBytes === 'number' && limits.maxVideoBytes > 0) {
      update.maxVideoBytes = Math.floor(limits.maxVideoBytes);
      update.maxStreamBytes = Math.floor(limits.maxVideoBytes);
    }
    if (Object.keys(update).length === 0) return;
    this.config = { ...this.config, ...update };
    this.pageSession?.updateConfig(update);
  }

  setGapFill(enabled: boolean): void {
    this.config.gapFill = enabled;
    this.session.setGapFill(enabled);
    this.pageSession?.updateConfig({ gapFill: enabled });
  }

  /** App-level video switch; disables video/audio capture when false. */
  setCaptureVideos(enabled: boolean): void {
    this.config.captureVideos = enabled;
    this.pageSession?.updateConfig({ captureVideos: enabled });
  }

  /** MIME allowlist derived from the app config. */
  setEnabledVideoTypes(types: string[]): void {
    this.config.enabledVideoTypes = [...types];
    this.pageSession?.updateConfig({ enabledVideoTypes: [...types] });
  }

  async start(target: CaptureTarget, view: 'page' | 'agent'): Promise<void> {
    if (this.active) await this.stop();

    if (this.sessionVideoOverride === null) {
      const mode = resolveVideoCaptureMode(
        target.getUrl(),
        this.defaultVideoMode,
        this.videoModeByHost
      );
      this.config.videoMode = mode;
      this.session.setVideoMode(mode);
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
    this.sessionVideoOverride = null;
  }

  async scan(target: CaptureTarget): Promise<PageScanResult> {
    return scanPage(target);
  }

  async saveSelected(
    target: CaptureTarget,
    candidates: MediaCandidate[]
  ): Promise<OneShotSaveResult> {
    return saveCandidates(target, candidates, this.sink, {
      maxBytes: this.config.maxImageBytes,
      attempts: 2,
      retryDelayMs: 150,
    });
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
