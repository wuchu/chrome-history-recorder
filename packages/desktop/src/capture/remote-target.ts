import { BridgeRequestError, type ChromeBridgeHost } from '../chrome-bridge/host';
import { BRIDGE_FORWARDED_EVENTS } from '../chrome-bridge/protocol';
import type {
  CaptureTarget,
  DebuggerChannel,
  FetchBytesOptions,
  FetchOptions,
  FetchRangeResult,
  FetchResponseLike,
  PageFetcher,
} from './target';
import { parseDataUrl } from './filters';

export interface BridgeTargetOptions {
  host: ChromeBridgeHost;
  tabId: number;
  title: string;
  url: string;
}

function toArrayBuffer(bytes: Buffer): ArrayBuffer {
  const copy = new Uint8Array(bytes.length);
  copy.set(bytes);
  return copy.buffer;
}

/** Surface the structured bridge code so session errors stay actionable in the UI. */
function describeBridgeError(error: unknown): Error {
  if (error instanceof BridgeRequestError) {
    const wrapped = new Error(`bridge-${error.code}: ${error.message}`);
    wrapped.name = 'BridgeRequestError';
    return wrapped;
  }
  return error instanceof Error ? error : new Error(String(error));
}

export class BridgeDebuggerChannel implements DebuggerChannel {
  private readonly messageListeners = new Set<(method: string, params: unknown) => void>();
  private readonly detachListeners = new Set<(reason: string) => void>();
  private subscriptionStarted = false;
  private removed = false;
  private readonly offSessionDetach: () => void;
  private readonly offState: () => void;

  constructor(
    private readonly host: ChromeBridgeHost,
    private readonly sessionId: string,
    private readonly tabId: number
  ) {
    this.offSessionDetach = host.onSessionDetach((sessionId, reason) => {
      if (sessionId !== this.sessionId) return;
      this.emitDetach(reason);
    });
    this.offState = host.onState((state) => {
      if (!state.connected) this.emitDetach('bridge-disconnected');
    });
  }

  async attach(): Promise<void> {
    try {
      await this.host.attach(this.sessionId, this.tabId);
    } catch (error) {
      throw describeBridgeError(error);
    }
    this.removed = false;
  }

  async detach(): Promise<void> {
    if (this.removed) return;
    this.removed = true;
    this.offSessionDetach();
    this.offState();
    this.messageListeners.clear();
    try {
      await this.host.detach(this.sessionId);
    } catch {
      // The bridge may already be gone.
    }
    this.emitDetach('requested');
  }

  async sendCommand(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    try {
      return await this.host.sendCommand(this.sessionId, method, params);
    } catch (error) {
      throw describeBridgeError(error);
    }
  }

  onMessage(listener: (method: string, params: unknown) => void): () => void {
    this.messageListeners.add(listener);
    if (!this.subscriptionStarted) {
      this.subscriptionStarted = true;
      void this.host
        .subscribe(this.sessionId, BRIDGE_FORWARDED_EVENTS, (method, params) => {
          for (const current of this.messageListeners) current(method, params);
        })
        .catch((error: unknown) => {
          this.emitDetach(
            error instanceof Error && 'code' in error ? String(error.code) : String(error)
          );
        });
    }
    return () => this.messageListeners.delete(listener);
  }

  onDetach(listener: (reason: string) => void): () => void {
    this.detachListeners.add(listener);
    return () => this.detachListeners.delete(listener);
  }

  async readBody(requestId: string, maxBytes: number): Promise<{ bytes: Buffer; via: string }> {
    try {
      const bytes = await this.host.readResponseBody(this.sessionId, requestId, maxBytes);
      return { bytes, via: 'bridge-getResponseBody' };
    } catch (error) {
      throw describeBridgeError(error);
    }
  }

  private emitDetach(reason: string): void {
    for (const listener of this.detachListeners) listener(reason);
  }
}

export class BridgePageFetcher implements PageFetcher {
  constructor(
    private readonly host: ChromeBridgeHost,
    private readonly sessionId: string,
    private readonly tabId: number,
    private readonly initialUrl: string,
    private readonly initialTitle: string
  ) {}

  getUrl(): string {
    return this.initialUrl;
  }

  getTitle(): string {
    return this.initialTitle;
  }

  async executeJavaScript<T>(code: string): Promise<T> {
    return this.host.evalInPage<T>(this.sessionId, this.tabId, code);
  }

  async fetch(url: string, init?: FetchOptions): Promise<FetchResponseLike> {
    if (url.startsWith('data:')) {
      const decoded = parseDataUrl(url);
      if (!decoded) throw new Error('invalid-data-url');
      return {
        ok: true,
        status: 200,
        headers: { get: () => decoded.mimeType },
        arrayBuffer: async () => toArrayBuffer(decoded.bytes),
      };
    }
    if (url.startsWith('blob:')) {
      const result = await this.executeJavaScript<{ dataUrl?: string; error?: string }>(
        `(async () => {
          try {
            const response = await fetch(${JSON.stringify(url)});
            if (!response.ok) return { error: 'fetch-failed-' + response.status };
            const blob = await response.blob();
            const dataUrl = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = () => reject(reader.error);
              reader.readAsDataURL(blob);
            });
            return { dataUrl };
          } catch (error) {
            return { error: String(error) };
          }
        })()`
      );
      if (!result?.dataUrl) throw new Error(result?.error ?? 'blob-revoked');
      const decoded = parseDataUrl(result.dataUrl);
      if (!decoded) throw new Error('invalid-blob');
      return {
        ok: true,
        status: 200,
        headers: { get: () => decoded.mimeType },
        arrayBuffer: async () => toArrayBuffer(decoded.bytes),
      };
    }

    let bytes: Buffer;
    try {
      bytes = await this.host.readUrl(this.sessionId, url, init?.headers ?? {});
    } catch (error) {
      throw describeBridgeError(error);
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => null },
      arrayBuffer: async () => toArrayBuffer(bytes),
    };
  }

  async fetchBytes(url: string, options: FetchBytesOptions): Promise<Buffer> {
    if (url.startsWith('data:')) {
      const decoded = parseDataUrl(url);
      if (!decoded) throw new Error('invalid-data-url');
      if (decoded.bytes.length > options.maxBytes) throw new Error('too-large');
      return decoded.bytes;
    }
    if (url.startsWith('blob:')) {
      const response = await this.fetch(url);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > options.maxBytes) throw new Error('too-large');
      return bytes;
    }
    try {
      return await this.host.readUrl(this.sessionId, url, options.headers ?? {}, options.maxBytes);
    } catch (error) {
      throw describeBridgeError(error);
    }
  }

  async fetchRange(
    url: string,
    range: { start: number; end: number },
    options: FetchBytesOptions
  ): Promise<FetchRangeResult> {
    try {
      return await this.host.readRange(
        this.sessionId,
        url,
        range,
        options.headers ?? {},
        options.maxBytes
      );
    } catch (error) {
      throw describeBridgeError(error);
    }
  }
}

export function createChromeCaptureTarget(options: BridgeTargetOptions): CaptureTarget {
  const sessionId = `c${options.host.getConnectionId()}:t${options.tabId}`;
  const fetcher = new BridgePageFetcher(
    options.host,
    sessionId,
    options.tabId,
    options.url,
    options.title
  );
  return {
    kind: 'chrome',
    id: sessionId,
    label: options.title ? `Chrome · ${options.title}` : `Chrome · ${options.url}`,
    channel: new BridgeDebuggerChannel(options.host, sessionId, options.tabId),
    fetcher,
    getUrl: () => fetcher.getUrl(),
    getTitle: () => fetcher.getTitle(),
  };
}
