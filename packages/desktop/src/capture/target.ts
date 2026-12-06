/**
 * Capture target seams.
 *
 * `PageSession` no longer talks to Electron directly: it drives a target made
 * of a debugger channel and a page fetcher. Local targets wrap a
 * `WebContents`; Chrome targets wrap bridge requests.
 */

export type CaptureTargetKind = 'local' | 'chrome';

export interface FetchResponseLike {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface FetchOptions {
  headers?: Record<string, string>;
  redirect?: 'follow';
}

export interface FetchBytesOptions {
  headers?: Record<string, string>;
  maxBytes: number;
  timeoutMs?: number;
}

export interface FetchRangeResult {
  status: number;
  bytes: Buffer;
}

export interface PageFetcher {
  getUrl(): string;
  getTitle(): string;
  executeJavaScript<T>(code: string, userGesture?: boolean): Promise<T>;
  fetch(url: string, init?: FetchOptions): Promise<FetchResponseLike>;
  fetchBytes(url: string, options: FetchBytesOptions): Promise<Buffer>;
  fetchRange(
    url: string,
    range: { start: number; end: number },
    options: FetchBytesOptions
  ): Promise<FetchRangeResult>;
}

export interface DebuggerChannel {
  attach(): Promise<void>;
  detach(): Promise<void>;
  sendCommand(method: string, params?: Record<string, unknown>): Promise<unknown>;
  onMessage(listener: (method: string, params: unknown) => void): () => void;
  onDetach(listener: (reason: string) => void): () => void;
  /** Whole response bytes for a captured request. */
  readBody(requestId: string, maxBytes: number): Promise<{ bytes: Buffer; via: string }>;
}

export interface CaptureTarget {
  kind: CaptureTargetKind;
  /** Stable target id; for Chrome it is connection-scoped. */
  id: string;
  label: string;
  channel: DebuggerChannel;
  fetcher: PageFetcher;
  getUrl(): string;
  getTitle(): string;
}
