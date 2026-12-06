import {
  DEFAULT_CAPTURE_CONFIG,
  type CaptureConfig,
  type CaptureSessionSnapshot,
  type CaptureSink,
} from './types';
import type { CaptureStatus, MediaCandidate, PageScanResult, VideoMode } from './types';
import type { Muxer } from './mux';
import { saveCandidates, scanPage, type OneShotSaveResult } from './one-shot';
import type { CaptureTarget } from './target';
import { CaptureRunner } from './capture-runner';

export interface CaptureManagerOptions {
  sink: CaptureSink;
  muxer: Muxer;
  onState?: (snapshot: CaptureSessionSnapshot) => void;
  config?: Partial<CaptureConfig>;
}

/** Owns one capture runner per page tab plus shared capture configuration. */
export class CaptureManager {
  private readonly sink: CaptureSink;
  private readonly muxer: Muxer;
  private readonly onState?: (snapshot: CaptureSessionSnapshot) => void;
  private readonly runners = new Map<string, CaptureRunner>();
  private config: CaptureConfig;
  private defaultVideoMode: VideoMode;
  private videoModeByHost: Record<string, VideoMode> = {};
  private gapFillDefault: boolean;

  constructor(options: CaptureManagerOptions) {
    this.sink = options.sink;
    this.muxer = options.muxer;
    this.onState = options.onState;
    this.config = { ...DEFAULT_CAPTURE_CONFIG, ...options.config };
    this.defaultVideoMode = this.config.videoMode;
    this.gapFillDefault = this.config.gapFill;
  }

  isCapturing(tabId: string): boolean {
    return this.runners.get(tabId)?.isActive() ?? false;
  }

  capturingTabIds(): string[] {
    return [...this.runners.entries()]
      .filter(([, runner]) => runner.isActive())
      .map(([tabId]) => tabId);
  }

  getSnapshot(tabId: string): CaptureSessionSnapshot | null {
    return this.runners.get(tabId)?.getSnapshot() ?? null;
  }

  setVideoMode(tabId: string, mode: VideoMode): void {
    this.ensureRunner(tabId).setVideoMode(mode);
  }

  setGapFill(tabId: string, enabled: boolean): void {
    this.ensureRunner(tabId).setGapFill(enabled);
  }

  setVideoModeDefaults(defaultMode: VideoMode, byHost: Readonly<Record<string, VideoMode>>): void {
    this.defaultVideoMode = defaultMode;
    this.videoModeByHost = { ...byHost };
    for (const runner of this.runners.values()) {
      runner.updateDefaults(defaultMode, byHost, this.gapFillDefault);
    }
  }

  setGapFillDefault(enabled: boolean): void {
    this.gapFillDefault = enabled;
    this.config.gapFill = enabled;
    for (const runner of this.runners.values()) {
      runner.updateDefaults(this.defaultVideoMode, this.videoModeByHost, enabled);
    }
  }

  setSizeLimits(limits: { maxImageBytes?: number; maxVideoBytes?: number }): void {
    const update: Partial<CaptureConfig> = {};
    if (typeof limits.maxImageBytes === 'number' && limits.maxImageBytes > 0) {
      update.maxImageBytes = Math.floor(limits.maxImageBytes);
    }
    if (typeof limits.maxVideoBytes === 'number' && limits.maxVideoBytes > 0) {
      update.maxVideoBytes = Math.floor(limits.maxVideoBytes);
      update.maxStreamBytes = Math.floor(limits.maxVideoBytes);
    }
    this.applyConfig(update);
  }

  setCaptureVideos(enabled: boolean): void {
    this.applyConfig({ captureVideos: enabled });
  }

  setEnabledVideoTypes(types: string[]): void {
    this.applyConfig({ enabledVideoTypes: [...types] });
  }

  async start(tabId: string, target: CaptureTarget, view: 'page' | 'agent'): Promise<void> {
    await this.ensureRunner(tabId).start(target, view);
  }

  async stop(tabId: string, reason?: string, status: CaptureStatus = 'stopped'): Promise<void> {
    await this.runners.get(tabId)?.stop(reason, status);
  }

  async dispose(tabId: string): Promise<void> {
    const runner = this.runners.get(tabId);
    if (!runner) return;
    await runner.stop();
    this.runners.delete(tabId);
  }

  async stopAll(): Promise<void> {
    await Promise.all(
      [...this.runners.values()].map((runner) => runner.stop().catch(() => undefined))
    );
  }

  async scan(target: CaptureTarget): Promise<PageScanResult> {
    return scanPage(target);
  }

  async saveSelected(
    _tabId: string,
    target: CaptureTarget,
    candidates: MediaCandidate[]
  ): Promise<OneShotSaveResult> {
    return saveCandidates(target, candidates, this.sink, {
      maxBytes: this.config.maxImageBytes,
      attempts: 2,
      retryDelayMs: 150,
    });
  }

  private ensureRunner(tabId: string): CaptureRunner {
    const existing = this.runners.get(tabId);
    if (existing) return existing;
    const runner = new CaptureRunner({
      tabId,
      sink: this.sink,
      muxer: this.muxer,
      config: this.config,
      onState: this.onState,
    });
    runner.updateDefaults(this.defaultVideoMode, this.videoModeByHost, this.gapFillDefault);
    this.runners.set(tabId, runner);
    return runner;
  }

  private applyConfig(update: Partial<CaptureConfig>): void {
    if (Object.keys(update).length === 0) return;
    this.config = { ...this.config, ...update };
    for (const runner of this.runners.values()) {
      runner.applyConfig(update);
    }
  }
}
