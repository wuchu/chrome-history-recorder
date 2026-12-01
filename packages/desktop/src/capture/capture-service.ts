import type { WebContents } from 'electron';
import { DEFAULT_CAPTURE_CONFIG } from './types';
import type {
  CaptureConfig,
  CaptureSessionSnapshot,
  CaptureSink,
  CompletedTrack,
  MediaCandidate,
  VideoMode,
} from './types';
import { CaptureSessionStore } from './session-store';
import { PageSession } from './page-session';
import { TrackPairer, type Muxer, type TrackPair } from './mux';
import { saveCandidates, scanPage, type OneShotSaveResult } from './one-shot';
import type { PageScanResult } from './types';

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

  constructor(options: CaptureServiceOptions) {
    this.sink = options.sink;
    this.muxer = options.muxer;
    this.config = { ...DEFAULT_CAPTURE_CONFIG, ...options.config };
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

  setVideoMode(mode: VideoMode): void {
    this.config.videoMode = mode;
    this.session.setVideoMode(mode);
    this.pageSession?.updateConfig({ videoMode: mode });
  }

  setGapFill(enabled: boolean): void {
    this.config.gapFill = enabled;
    this.session.setGapFill(enabled);
    this.pageSession?.updateConfig({ gapFill: enabled });
  }

  async start(webContents: WebContents, view: 'page' | 'agent'): Promise<void> {
    if (this.active) await this.stop();

    this.session.start({ pageUrl: webContents.getURL(), view });
    this.pairer = new TrackPairer({
      onPair: (pair) => {
        void this.muxPair(pair);
      },
      onUnpaired: (track) => {
        void this.saveStandalone(track);
      },
    });

    const pageSession = new PageSession(webContents, this.config, {
      onEvent: (event) => {
        this.session.record(event);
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
      this.session.stop();
      throw error;
    }

    this.pageSession = pageSession;
    this.active = true;
  }

  async stop(): Promise<void> {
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

    this.session.stop();
  }

  async scan(webContents: WebContents): Promise<PageScanResult> {
    return scanPage(webContents);
  }

  async saveSelected(
    webContents: WebContents,
    candidates: MediaCandidate[]
  ): Promise<OneShotSaveResult> {
    return saveCandidates(webContents, candidates, this.sink, {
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
