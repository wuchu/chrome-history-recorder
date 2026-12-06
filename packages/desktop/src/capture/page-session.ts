import { BufferLedger } from './ledger';
import {
  detectTrackKind,
  evaluateVideoResponse,
  getHeader,
  isAudioMime,
  isSupportedImageMime,
  isVideoMime,
  normalizeHeaders,
  parseContentRange,
  resolveMimeType,
} from './filters';
import type { CaptureTarget } from './target';
import type { CaptureConfig, CaptureEventInput, CompletedTrack, TrackKind } from './types';

const COMPLETION_IDLE_MS = 1500;
const MAX_GAP_COUNT = 20;
const REMOTE_COVERAGE_SLACK_BYTES = 64 * 1024;

export interface PageSessionCallbacks {
  onEvent: (event: CaptureEventInput) => void;
  onImage: (input: {
    bytes: Buffer;
    mimeType: string;
    sourceUrl: string;
    pageUrl: string;
    capturedAt: string;
  }) => void;
  onTrack: (track: CompletedTrack) => void;
}

interface RequestRecord {
  requestId: string;
  url: string;
  mimeType: string;
  status: number;
  headers: Record<string, string>;
  pageUrl: string;
  contentLength: number;
  startOffset?: number;
  total?: number;
  trackKind: TrackKind;
  startedAt: number;
}

interface StreamState {
  requestId: string;
  url: string;
  start: number;
  length: number;
  received: number;
  pending: string[];
  ready: boolean;
  failed: boolean;
  command: Promise<void>;
}

interface VideoMeta {
  mimeType: string;
  trackKind: TrackKind;
  pageUrl: string;
  startedAt: number;
}

function refererHeaders(pageUrl: string): Record<string, string> {
  if (!pageUrl) return {};
  try {
    return { Referer: new URL(pageUrl).origin + '/' };
  } catch {
    return {};
  }
}

export class PageSession {
  private readonly target: CaptureTarget;
  private config: CaptureConfig;
  private readonly callbacks: PageSessionCallbacks;
  private attached = false;
  private requests = new Map<string, RequestRecord>();
  private ledgers = new Map<string, BufferLedger>();
  private streams = new Map<string, StreamState>();
  private seenVideoUrls = new Set<string>();
  private downloadingUrls = new Set<string>();
  private finishedUrls = new Set<string>();
  private completionTimers = new Map<string, NodeJS.Timeout>();
  private completionInProgress = new Set<string>();
  private videoMeta = new Map<string, VideoMeta>();
  private unsubscribeMessage: (() => void) | null = null;
  private unsubscribeDetach: (() => void) | null = null;

  private readonly boundDetach = (reason: string): void => {
    this.attached = false;
    this.clearTimers();
    this.callbacks.onEvent({ kind: 'detached', reason });
  };

  constructor(target: CaptureTarget, config: CaptureConfig, callbacks: PageSessionCallbacks) {
    this.target = target;
    this.config = { ...config };
    this.callbacks = callbacks;
  }

  isAttached(): boolean {
    return this.attached;
  }

  updateConfig(patch: Partial<CaptureConfig>): void {
    this.config = { ...this.config, ...patch };
  }

  async attach(): Promise<void> {
    if (this.attached) await this.detach();

    this.requests.clear();
    this.ledgers.clear();
    this.streams.clear();
    this.seenVideoUrls.clear();
    this.downloadingUrls.clear();
    this.finishedUrls.clear();
    this.videoMeta.clear();
    this.clearTimers();

    await this.target.channel.attach();
    this.unsubscribeMessage = this.target.channel.onMessage((method, params) =>
      this.onMessage(method, params)
    );
    this.unsubscribeDetach = this.target.channel.onDetach(this.boundDetach);
    await this.target.channel.sendCommand('Network.enable', {});
    this.attached = true;
    this.callbacks.onEvent({
      kind: 'attached',
      pageUrl: this.pageUrl(),
      target: this.target.kind,
      label: this.target.label,
    });
  }

  async detach(): Promise<void> {
    if (!this.attached) return;
    this.attached = false;
    this.clearTimers();
    this.unsubscribeMessage?.();
    this.unsubscribeDetach?.();
    this.unsubscribeMessage = null;
    this.unsubscribeDetach = null;
    try {
      await this.target.channel.detach();
    } catch {
      // Ignore detach failures.
    }
    this.callbacks.onEvent({ kind: 'detached', reason: 'requested' });
  }

  private pageUrl(): string {
    return this.target.getUrl();
  }

  private emit(event: CaptureEventInput): void {
    this.callbacks.onEvent(event);
  }

  private clearTimers(): void {
    for (const timer of this.completionTimers.values()) clearTimeout(timer);
    this.completionTimers.clear();
  }

  private onMessage(method: string, params: any): void {
    if (method === 'Network.responseReceived') {
      this.onResponseReceived(params);
    } else if (method === 'Network.dataReceived') {
      this.onDataReceived(params);
    } else if (method === 'Network.loadingFinished') {
      void this.onLoadingFinished(params);
    } else if (method === 'Network.loadingFailed') {
      this.onLoadingFailed(params);
    }
  }

  private onResponseReceived(params: any): void {
    const response = params.response ?? {};
    const headers = normalizeHeaders(response.headers);
    const url = String(response.url ?? '');
    const mimeType =
      resolveMimeType(getHeader(headers, 'content-type'), response.mimeType, url) ?? '';
    const status = Number(response.status ?? 0);
    const contentLength = Number(getHeader(headers, 'content-length') ?? 0);
    const range = parseContentRange(headers);
    const trackKind = detectTrackKind(url, mimeType);
    const existingMeta = this.videoMeta.get(url);

    const record: RequestRecord = {
      requestId: String(params.requestId),
      url,
      mimeType,
      status,
      headers,
      pageUrl: this.pageUrl(),
      contentLength,
      startOffset: range?.start,
      total: range?.total ?? (status === 200 ? contentLength : undefined),
      trackKind,
      startedAt: existingMeta?.startedAt ?? Date.now(),
    };
    this.requests.set(record.requestId, record);

    if (isSupportedImageMime(mimeType)) return;

    if (!isVideoMime(mimeType) && !isAudioMime(mimeType)) return;

    const seenForEvaluation =
      this.config.videoMode === 're-download' ? this.seenVideoUrls : new Set<string>();
    const evaluation = evaluateVideoResponse({
      url,
      mimeType,
      status,
      headers,
      contentLength,
      config: this.config,
      seenUrls: seenForEvaluation,
    });

    if (!evaluation.eligible) {
      if (!evaluation.silent) {
        this.emit({
          kind: 'video-skipped',
          url,
          reason: evaluation.reason ?? 'ineligible',
          total: evaluation.totalSize,
        });
      }
      return;
    }

    if (this.config.videoMode === 're-download') {
      if (this.downloadingUrls.has(url)) return;
      this.downloadingUrls.add(url);
      this.videoMeta.set(url, {
        mimeType,
        trackKind,
        pageUrl: record.pageUrl,
        startedAt: record.startedAt,
      });
      this.emit({
        kind: 'video-candidate',
        url,
        mimeType,
        trackKind,
        total: evaluation.totalSize,
      });
      void this.reDownload(record);
      return;
    }

    if (this.config.videoMode === 'buffer-only') {
      if (!this.seenVideoUrls.has(url)) {
        this.seenVideoUrls.add(url);
        this.videoMeta.set(url, {
          mimeType,
          trackKind,
          pageUrl: record.pageUrl,
          startedAt: record.startedAt,
        });
        this.emit({
          kind: 'video-candidate',
          url,
          mimeType,
          trackKind,
          total: evaluation.totalSize,
        });
      }
      this.startStream(record);
    }
  }

  private async reDownload(record: RequestRecord): Promise<void> {
    this.emit({
      kind: 'video-downloading',
      url: record.url,
      trackKind: record.trackKind,
      total: record.total ?? record.contentLength,
    });

    try {
      const bytes = await this.target.fetcher.fetchBytes(record.url, {
        headers: refererHeaders(record.pageUrl),
        maxBytes: this.config.maxVideoBytes,
      });

      if (bytes.length > this.config.maxVideoBytes) {
        this.emit({
          kind: 'video-skipped',
          url: record.url,
          reason: 'video-too-large',
          size: bytes.length,
          trackKind: record.trackKind,
        });
        return;
      }

      this.emit({
        kind: 'video-downloaded',
        url: record.url,
        size: bytes.length,
        trackKind: record.trackKind,
        via: 're-download',
      });

      this.callbacks.onTrack({
        bytes,
        mimeType: record.mimeType,
        sourceUrl: record.url,
        pageUrl: record.pageUrl,
        trackKind: record.trackKind,
        startedAt: record.startedAt,
        via: 're-download',
      });
    } catch (error) {
      this.emit({
        kind: 'video-skipped',
        url: record.url,
        reason: 'redownload-error',
        error: String(error),
        trackKind: record.trackKind,
      });
    }
  }

  private startStream(record: RequestRecord): void {
    if (this.finishedUrls.has(record.url)) return;

    const start = record.startOffset ?? 0;
    const length =
      record.contentLength > 0
        ? record.contentLength
        : record.total !== undefined
          ? record.total - start
          : 0;
    if (length <= 0) return;

    let ledger = this.ledgers.get(record.url);
    if (!ledger) {
      ledger = new BufferLedger();
      this.ledgers.set(record.url, ledger);
    }
    if (record.total !== undefined) ledger.setTotal(record.total);

    const stream: StreamState = {
      requestId: record.requestId,
      url: record.url,
      start,
      length,
      received: 0,
      pending: [],
      ready: false,
      failed: false,
      command: Promise.resolve(),
    };
    this.streams.set(record.requestId, stream);

    if (this.target.kind === 'chrome') {
      // Metadata-only bridge events cannot stream payloads; coverage is tracked
      // from dataReceived lengths and the body is fetched once on finish.
      stream.ready = true;
      return;
    }

    stream.command = this.target.channel
      .sendCommand('Network.streamResourceContent', { requestId: record.requestId })
      .then((result) => {
        const buffered = (result as { bufferedData?: string } | undefined)?.bufferedData;
        stream.ready = true;
        if (typeof buffered === 'string' && buffered.length > 0) {
          this.appendStreamChunk(stream, buffered);
        }
        const pending = stream.pending.splice(0);
        for (const chunk of pending) this.appendStreamChunk(stream, chunk);
      })
      .catch((error: unknown) => {
        stream.failed = true;
        this.emit({
          kind: 'stream-resource-content-failed',
          requestId: record.requestId,
          error: String(error),
        });
      });
  }

  private onDataReceived(params: any): void {
    const stream = this.streams.get(String(params.requestId));
    if (!stream) return;

    if (this.target.kind === 'chrome') {
      const dataLength = Number(params.dataLength ?? 0);
      if (Number.isFinite(dataLength) && dataLength > 0) stream.received += dataLength;
      return;
    }

    const data = params.data;
    if (typeof data !== 'string' || data.length === 0) return;
    if (!stream.ready) {
      stream.pending.push(data);
      return;
    }
    this.appendStreamChunk(stream, data);
  }

  private appendStreamChunk(stream: StreamState, base64: string): void {
    if (stream.failed) return;
    let bytes: Buffer;
    try {
      bytes = Buffer.from(base64, 'base64');
    } catch {
      stream.failed = true;
      return;
    }
    if (bytes.length === 0) return;
    if (stream.received + bytes.length > stream.length) {
      stream.failed = true;
      return;
    }
    const ledger = this.ledgers.get(stream.url);
    if (!ledger) {
      stream.failed = true;
      return;
    }
    ledger.addChunk(stream.start + stream.received, bytes);
    stream.received += bytes.length;
  }

  private async onLoadingFinished(params: any): Promise<void> {
    const record = this.requests.get(String(params.requestId));
    if (!record) return;

    try {
      if (isSupportedImageMime(record.mimeType)) {
        await this.captureImage(record);
      } else if (isVideoMime(record.mimeType) || isAudioMime(record.mimeType)) {
        if (this.config.videoMode === 'buffer-only') {
          await this.finishStream(record);
        }
      }
    } catch (error) {
      this.emit({
        kind: 'capture-error',
        requestId: record.requestId,
        url: record.url,
        error: String(error),
      });
    } finally {
      this.requests.delete(record.requestId);
    }
  }

  private async captureImage(record: RequestRecord): Promise<void> {
    if (record.contentLength > this.config.maxImageBytes) {
      this.emit({
        kind: 'image-skipped',
        url: record.url,
        reason: 'too-large',
        size: record.contentLength,
      });
      return;
    }

    let body: { bytes: Buffer; via: string };
    try {
      body = await this.target.channel.readBody(record.requestId, this.config.maxImageBytes);
    } catch (error) {
      this.emit({ kind: 'image-failed', url: record.url, error: String(error) });
      return;
    }

    if (body.bytes.length < this.config.minImageBytes) {
      this.emit({
        kind: 'image-skipped',
        url: record.url,
        reason: 'too-small',
        size: body.bytes.length,
      });
      return;
    }
    if (body.bytes.length > this.config.maxImageBytes) {
      this.emit({
        kind: 'image-skipped',
        url: record.url,
        reason: 'too-large-after-read',
        size: body.bytes.length,
      });
      return;
    }

    this.callbacks.onImage({
      bytes: body.bytes,
      mimeType: record.mimeType,
      sourceUrl: record.url,
      pageUrl: record.pageUrl,
      capturedAt: new Date().toISOString(),
    });
  }

  private async finishStream(record: RequestRecord): Promise<void> {
    if (this.target.kind === 'chrome') {
      await this.finishRemoteStream(record);
      return;
    }

    const stream = this.streams.get(record.requestId);
    const ledger = this.ledgers.get(record.url);
    if (!ledger) return;

    if (stream) {
      await stream.command;
      this.streams.delete(record.requestId);
      if (stream.failed || stream.received !== stream.length) {
        this.emit({
          kind: 'video-stream-failed',
          url: record.url,
          received: stream.received,
          length: stream.length,
          failed: stream.failed,
        });
        const fallback = await this.target.channel
          .readBody(record.requestId, this.config.maxVideoBytes)
          .catch(() => null);
        if (fallback && fallback.bytes.length > 0) {
          ledger.addChunk(record.startOffset ?? 0, fallback.bytes);
        }
      }
    } else if (record.status === 200) {
      const fallback = await this.target.channel
        .readBody(record.requestId, this.config.maxVideoBytes)
        .catch(() => null);
      if (fallback && fallback.bytes.length > 0) {
        ledger.addChunk(0, fallback.bytes);
      }
    }

    if (ledger.total === undefined && record.total !== undefined) {
      ledger.setTotal(record.total);
    }
    this.scheduleCompletionCheck(record.url);
  }

  /**
   * Remote buffer-only path: bridge events carry no payload, so the body is
   * re-fetched through the bridge once the response finishes. Coverage from
   * dataReceived gates the fetch unless gap fill is enabled.
   */
  private async finishRemoteStream(record: RequestRecord): Promise<void> {
    const stream = this.streams.get(record.requestId);
    this.streams.delete(record.requestId);

    const length = stream?.length ?? record.total ?? record.contentLength;
    const observed = stream?.received ?? 0;
    if (!this.config.gapFill && length > 0 && observed + REMOTE_COVERAGE_SLACK_BYTES < length) {
      this.emit({
        kind: 'video-skipped',
        url: record.url,
        reason: 'incomplete-coverage',
        coverage: length > 0 ? observed / length : 0,
        total: length,
        gapFill: false,
      });
      this.emit({
        kind: 'video-incomplete',
        url: record.url,
        coverage: length > 0 ? observed / length : 0,
      });
      this.finishedUrls.add(record.url);
      return;
    }

    let bytes: Buffer;
    try {
      bytes = await this.target.fetcher.fetchBytes(record.url, {
        headers: refererHeaders(record.pageUrl),
        maxBytes: this.config.maxVideoBytes,
      });
    } catch (error) {
      this.emit({
        kind: 'video-skipped',
        url: record.url,
        reason: 'redownload-error',
        error: String(error),
        trackKind: record.trackKind,
      });
      this.finishedUrls.add(record.url);
      return;
    }

    if (bytes.length < this.config.minVideoBytes) {
      this.emit({
        kind: 'video-skipped',
        url: record.url,
        reason: 'video-too-small',
        size: bytes.length,
        trackKind: record.trackKind,
      });
      this.finishedUrls.add(record.url);
      return;
    }
    if (bytes.length > this.config.maxVideoBytes) {
      this.emit({
        kind: 'video-skipped',
        url: record.url,
        reason: 'video-too-large',
        size: bytes.length,
        trackKind: record.trackKind,
      });
      this.finishedUrls.add(record.url);
      return;
    }

    const meta = this.videoMeta.get(record.url);
    this.finishedUrls.add(record.url);
    this.ledgers.delete(record.url);
    this.emit({
      kind: 'video-assembled',
      url: record.url,
      size: bytes.length,
      trackKind: record.trackKind,
      via: 'buffer-only',
    });
    this.callbacks.onTrack({
      bytes,
      mimeType: record.mimeType,
      sourceUrl: record.url,
      pageUrl: record.pageUrl,
      trackKind: record.trackKind,
      startedAt: meta?.startedAt ?? record.startedAt,
      via: 'buffer-only',
    });
  }

  private scheduleCompletionCheck(url: string): void {
    const existing = this.completionTimers.get(url);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.completionTimers.delete(url);
      void this.evaluateCompletion(url);
    }, COMPLETION_IDLE_MS);

    this.completionTimers.set(url, timer);
  }

  private async evaluateCompletion(url: string): Promise<void> {
    if (this.completionInProgress.has(url) || this.finishedUrls.has(url)) return;
    const ledger = this.ledgers.get(url);
    if (!ledger || ledger.total === undefined) return;

    this.completionInProgress.add(url);
    try {
      if (ledger.isComplete) {
        this.finishVideo(url, ledger);
        return;
      }

      const snapshot = ledger.snapshot();
      if (!this.config.gapFill) {
        this.emit({
          kind: 'video-skipped',
          url,
          reason: 'incomplete-coverage',
          coverage: snapshot.coverage,
          total: snapshot.total,
          gapFill: false,
        });
        this.emit({ kind: 'video-incomplete', url, coverage: snapshot.coverage });
        this.ledgers.delete(url);
        this.finishedUrls.add(url);
        return;
      }

      const gaps = ledger.missing();
      if (gaps.length === 0) return;

      this.emit({ kind: 'video-gap-fill', url, gaps });
      const meta = this.videoMeta.get(url);
      let filled = 0;

      for (const gap of gaps.slice(0, MAX_GAP_COUNT)) {
        const gapBytes = gap.end - gap.start + 1;
        if (gapBytes > this.config.maxGapBytes) {
          this.emit({
            kind: 'video-gap-skipped',
            url,
            reason: 'gap-too-large',
            gap,
            size: gapBytes,
          });
          continue;
        }

        try {
          const result = await this.target.fetcher.fetchRange(url, gap, {
            headers: refererHeaders(meta?.pageUrl ?? ''),
            maxBytes: this.config.maxGapBytes,
          });
          if (result.status !== 206) {
            this.emit({
              kind: 'video-gap-failed',
              url,
              gap,
              reason: 'range-not-honored',
              status: result.status,
            });
            continue;
          }
          ledger.addChunk(gap.start, result.bytes);
          filled += result.bytes.length;
          this.emit({ kind: 'video-gap-filled', url, gap, size: result.bytes.length });
        } catch (error) {
          this.emit({ kind: 'video-gap-failed', url, gap, error: String(error) });
        }
      }

      if (ledger.isComplete) {
        this.finishVideo(url, ledger);
      } else {
        const finalSnapshot = ledger.snapshot();
        this.emit({
          kind: 'video-skipped',
          url,
          reason: 'incomplete-after-gap-fill',
          coverage: finalSnapshot.coverage,
          total: finalSnapshot.total,
          filled,
        });
        this.emit({ kind: 'video-incomplete', url, coverage: finalSnapshot.coverage });
        this.ledgers.delete(url);
        this.finishedUrls.add(url);
      }
    } finally {
      this.completionInProgress.delete(url);
    }
  }

  private finishVideo(url: string, ledger: BufferLedger): void {
    const bytes = ledger.assemble();
    if (!bytes) return;

    const meta = this.videoMeta.get(url);
    const trackKind: TrackKind = meta?.trackKind ?? detectTrackKind(url, 'video/mp4');

    this.ledgers.delete(url);
    this.finishedUrls.add(url);

    this.emit({
      kind: 'video-assembled',
      url,
      size: bytes.length,
      trackKind,
      via: 'buffer-only',
    });

    this.callbacks.onTrack({
      bytes,
      mimeType: meta?.mimeType ?? 'video/mp4',
      sourceUrl: url,
      pageUrl: meta?.pageUrl ?? this.pageUrl(),
      trackKind,
      startedAt: meta?.startedAt ?? Date.now(),
      via: 'buffer-only',
    });
  }

  private onLoadingFailed(params: any): void {
    const record = this.requests.get(String(params.requestId));
    if (!record) return;
    this.requests.delete(record.requestId);

    if (isVideoMime(record.mimeType) || isAudioMime(record.mimeType)) {
      const errorText = String(params.errorText ?? 'loading-failed');
      const aborted = params.canceled === true || errorText.includes('ERR_ABORTED');
      this.emit({
        kind: aborted ? 'video-aborted' : 'video-failed',
        url: record.url,
        error: errorText,
        trackKind: record.trackKind,
      });
    }
  }
}
