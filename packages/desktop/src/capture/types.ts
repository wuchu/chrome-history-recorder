export type VideoMode = 'off' | 're-download' | 'buffer-only';
export type CaptureStatus = 'idle' | 'active' | 'stopped' | 'error';
export type TrackKind = 'audio' | 'video' | 'av';
export type CaptureTargetKind = 'local';

export interface CaptureConfig {
  videoMode: VideoMode;
  gapFill: boolean;
  /** App-level switch; when false, video/audio capture is skipped entirely. */
  captureVideos: boolean;
  /** MIME types eligible for video capture (from app config). */
  enabledVideoTypes: string[];
  maxImageBytes: number;
  minImageBytes: number;
  maxVideoBytes: number;
  minVideoBytes: number;
  maxGapBytes: number;
  maxStreamBytes: number;
}

export const DEFAULT_CAPTURE_CONFIG: CaptureConfig = {
  videoMode: 'off',
  gapFill: true,
  captureVideos: true,
  enabledVideoTypes: ['video/mp4', 'video/webm'],
  maxImageBytes: 50 * 1024 * 1024,
  minImageBytes: 10 * 1024,
  maxVideoBytes: 512 * 1024 * 1024,
  minVideoBytes: 100 * 1024,
  maxGapBytes: 16 * 1024 * 1024,
  maxStreamBytes: 256 * 1024 * 1024,
};

export interface CaptureEvent {
  at: string;
  kind: string;
  [key: string]: unknown;
}

export interface CaptureEventInput {
  kind: string;
  [key: string]: unknown;
}

export interface CaptureCounters {
  saved: number;
  duplicate: number;
  skipped: number;
  failed: number;
  bytesSaved: number;
  imagesSaved: number;
  videosSaved: number;
  videosQueued: number;
  videosDownloading: number;
  videosComplete: number;
  videosIncomplete: number;
  videosMuxed: number;
}

export interface CaptureMediaItem {
  hash: string;
  mimeType: string;
  size: number;
  sourceUrl?: string;
  capturedAt: string;
  duplicate?: boolean;
}

export interface CaptureSessionSnapshot {
  tabId: string;
  status: CaptureStatus;
  startedAt: string | null;
  stoppedAt: string | null;
  errorReason: string | null;
  pageUrl: string;
  view: 'page' | 'agent';
  target: CaptureTargetKind;
  targetId: string | null;
  targetLabel: string | null;
  videoMode: VideoMode;
  gapFill: boolean;
  counters: CaptureCounters;
  events: CaptureEvent[];
  recentItems: CaptureMediaItem[];
}

export interface SaveMediaInput {
  bytes: Buffer;
  mimeType: string;
  sourceUrl?: string;
  pageUrl?: string;
  capturedAt?: string;
}

export interface SavedMedia {
  hash: string;
  size: number;
  mimeType: string;
  path: string;
  duplicate: boolean;
}

export interface CaptureSink {
  save(input: SaveMediaInput): Promise<SavedMedia>;
}

export interface MediaCandidate {
  id: string;
  kind: string;
  url: string;
  pageUrl: string;
  width?: number;
  height?: number;
  label?: string;
  mimeType?: string;
  /** Poster image for a video candidate, when available. */
  posterUrl?: string;
}

export interface PageScanResult {
  candidates: MediaCandidate[];
  totalFound: number;
  skippedSmall: number;
  skippedSvg: number;
  skippedIframes: number;
  capped: number;
}

export interface CompletedTrack {
  bytes: Buffer;
  mimeType: string;
  sourceUrl: string;
  pageUrl: string;
  trackKind: TrackKind;
  startedAt: number;
  via: 're-download' | 'buffer-only';
}
