import { redactEvent } from '../diagnostics/redact';
import type {
  CaptureCounters,
  CaptureEvent,
  CaptureEventInput,
  CaptureMediaItem,
  CaptureSessionSnapshot,
  CaptureStatus,
  CaptureTargetKind,
  VideoMode,
} from './types';

const MAX_EVENTS = 200;
const MAX_RECENT_ITEMS = 20;

function emptyCounters(): CaptureCounters {
  return {
    saved: 0,
    duplicate: 0,
    skipped: 0,
    failed: 0,
    bytesSaved: 0,
    imagesSaved: 0,
    videosSaved: 0,
    videosQueued: 0,
    videosDownloading: 0,
    videosComplete: 0,
    videosIncomplete: 0,
    videosMuxed: 0,
  };
}

export class CaptureSessionStore {
  private readonly tabId: string;
  private status: CaptureStatus = 'idle';
  private startedAt: string | null = null;
  private stoppedAt: string | null = null;
  private errorReason: string | null = null;
  private pageUrl = '';
  private view: 'page' | 'agent' = 'page';
  private target: CaptureTargetKind = 'local';
  private targetId: string | null = null;
  private targetLabel: string | null = null;
  private videoMode: VideoMode = 'off';
  private gapFill = true;
  private counters = emptyCounters();
  private events: CaptureEvent[] = [];
  private recentItems: CaptureMediaItem[] = [];
  private savedHashes = new Set<string>();
  private readonly onChange?: (snapshot: CaptureSessionSnapshot) => void;

  constructor(tabId: string, onChange?: (snapshot: CaptureSessionSnapshot) => void) {
    this.tabId = tabId;
    this.onChange = onChange;
  }

  setVideoMode(mode: VideoMode): void {
    this.videoMode = mode;
    this.emit();
  }

  setGapFill(enabled: boolean): void {
    this.gapFill = enabled;
    this.emit();
  }

  start(input: {
    pageUrl: string;
    view: 'page' | 'agent';
    target: CaptureTargetKind;
    targetId: string;
    targetLabel: string;
  }): void {
    this.status = 'active';
    this.startedAt = new Date().toISOString();
    this.stoppedAt = null;
    this.errorReason = null;
    this.pageUrl = input.pageUrl;
    this.view = input.view;
    this.target = input.target;
    this.targetId = input.targetId;
    this.targetLabel = input.targetLabel;
    this.counters = emptyCounters();
    this.events = [];
    this.recentItems = [];
    this.savedHashes = new Set();
    this.record({
      kind: 'session-started',
      tabId: this.tabId,
      pageUrl: input.pageUrl,
      view: input.view,
      target: input.target,
      label: input.targetLabel,
    });
  }

  stop(reason?: string, status: CaptureStatus = 'stopped'): void {
    if (this.status !== 'active') return;
    this.status = status;
    this.stoppedAt = new Date().toISOString();
    this.errorReason = status === 'error' ? (reason ?? 'unknown') : null;
    this.record({ kind: status === 'error' ? 'session-error' : 'session-stopped', reason });
  }

  isActive(): boolean {
    return this.status === 'active';
  }

  record(input: CaptureEventInput): CaptureEvent {
    const event = redactEvent<CaptureEvent>({ at: new Date().toISOString(), ...input });
    this.apply(event);
    this.events = [event, ...this.events].slice(0, MAX_EVENTS);
    this.emit();
    return event;
  }

  snapshot(): CaptureSessionSnapshot {
    return {
      tabId: this.tabId,
      status: this.status,
      startedAt: this.startedAt,
      stoppedAt: this.stoppedAt,
      errorReason: this.errorReason,
      pageUrl: this.pageUrl,
      view: this.view,
      target: this.target,
      targetId: this.targetId,
      targetLabel: this.targetLabel,
      videoMode: this.videoMode,
      gapFill: this.gapFill,
      counters: { ...this.counters },
      events: [...this.events],
      recentItems: [...this.recentItems],
    };
  }

  private addRecent(event: CaptureEvent, duplicate = false): void {
    if (typeof event.hash !== 'string') return;
    const item: CaptureMediaItem = {
      hash: event.hash,
      mimeType: typeof event.mimeType === 'string' ? event.mimeType : 'application/octet-stream',
      size: typeof event.size === 'number' ? event.size : 0,
      sourceUrl: typeof event.sourceUrl === 'string' ? event.sourceUrl : undefined,
      capturedAt: event.at,
      duplicate,
    };
    this.recentItems = [item, ...this.recentItems].slice(0, MAX_RECENT_ITEMS);
  }

  private apply(event: CaptureEvent): void {
    const size = typeof event.size === 'number' ? event.size : 0;
    const mimeType = typeof event.mimeType === 'string' ? event.mimeType : '';

    switch (event.kind) {
      case 'image-saved':
      case 'video-saved':
      case 'video-muxed': {
        this.counters.saved += 1;
        this.counters.bytesSaved += size;
        if (event.kind === 'image-saved' || mimeType.startsWith('image/')) {
          this.counters.imagesSaved += 1;
        } else {
          this.counters.videosSaved += 1;
        }
        if (event.kind === 'video-muxed') this.counters.videosMuxed += 1;
        if (
          event.kind === 'video-muxed' ||
          (event.kind === 'video-saved' && event.unpaired !== true)
        ) {
          this.counters.videosComplete += 1;
        }
        if (typeof event.hash === 'string' && !this.savedHashes.has(event.hash)) {
          this.savedHashes.add(event.hash);
          this.addRecent(event);
        }
        break;
      }
      case 'image-duplicate':
      case 'video-duplicate': {
        this.counters.duplicate += 1;
        this.addRecent(event, true);
        break;
      }
      case 'image-skipped':
      case 'video-skipped':
      case 'video-mux-failed': {
        if (event.kind === 'video-mux-failed') this.counters.failed += 1;
        else this.counters.skipped += 1;
        break;
      }
      case 'image-failed':
      case 'video-failed': {
        this.counters.failed += 1;
        break;
      }
      case 'video-candidate': {
        this.counters.videosQueued += 1;
        break;
      }
      case 'video-incomplete': {
        this.counters.videosIncomplete += 1;
        break;
      }
      default:
        break;
    }
  }

  private emit(): void {
    this.onChange?.(this.snapshot());
  }
}
