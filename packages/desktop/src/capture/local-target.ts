import type { WebContents } from 'electron';
import type {
  CaptureTarget,
  DebuggerChannel,
  FetchBytesOptions,
  FetchOptions,
  FetchRangeResult,
  FetchResponseLike,
  PageFetcher,
} from './target';

const DEBUGGER_PROTOCOL_VERSION = '1.3';

export class LocalDebuggerChannel implements DebuggerChannel {
  private readonly messageListeners = new Set<(method: string, params: unknown) => void>();
  private readonly detachListeners = new Set<(reason: string) => void>();
  private readonly boundMessage = (_event: unknown, method: string, params: unknown): void => {
    for (const listener of this.messageListeners) listener(method, params);
  };
  private readonly boundDetach = (_event: unknown, reason: string): void => {
    for (const listener of this.detachListeners) listener(reason);
  };

  constructor(private readonly webContents: WebContents) {}

  async attach(): Promise<void> {
    this.webContents.debugger.on('message', this.boundMessage);
    this.webContents.debugger.on('detach', this.boundDetach);
    await this.webContents.debugger.attach(DEBUGGER_PROTOCOL_VERSION);
  }

  async detach(): Promise<void> {
    try {
      this.webContents.debugger.removeListener('message', this.boundMessage);
    } catch {
      // Ignore listener cleanup failures.
    }
    try {
      this.webContents.debugger.removeListener('detach', this.boundDetach);
    } catch {
      // Ignore listener cleanup failures.
    }
    try {
      await this.webContents.debugger.detach();
    } catch {
      // Ignore detach failures.
    }
  }

  sendCommand(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    return this.webContents.debugger.sendCommand(method, params);
  }

  onMessage(listener: (method: string, params: unknown) => void): () => void {
    this.messageListeners.add(listener);
    return () => this.messageListeners.delete(listener);
  }

  onDetach(listener: (reason: string) => void): () => void {
    this.detachListeners.add(listener);
    return () => this.detachListeners.delete(listener);
  }

  async readBody(requestId: string, maxBytes: number): Promise<{ bytes: Buffer; via: string }> {
    try {
      const result = (await this.webContents.debugger.sendCommand('Network.streamResourceContent', {
        requestId,
      })) as { bufferedData?: string };
      const data = result?.bufferedData;
      if (typeof data === 'string' && data.length > 0) {
        const bytes = Buffer.from(data, 'base64');
        if (bytes.length <= maxBytes) return { bytes, via: 'streamResourceContent' };
      }
    } catch {
      // Fall through to getResponseBody.
    }

    const result = (await this.webContents.debugger.sendCommand('Network.getResponseBody', {
      requestId,
    })) as { body?: string; base64Encoded?: boolean };
    const body = result?.body ?? '';
    const bytes = result?.base64Encoded ? Buffer.from(body, 'base64') : Buffer.from(body, 'binary');
    return { bytes, via: 'getResponseBody' };
  }
}

function refererHeaders(pageUrl: string): Record<string, string> {
  if (!pageUrl) return {};
  try {
    return { Referer: new URL(pageUrl).origin + '/' };
  } catch {
    return {};
  }
}

export class LocalPageFetcher implements PageFetcher {
  constructor(private readonly webContents: WebContents) {}

  getUrl(): string {
    return this.webContents.getURL();
  }

  getTitle(): string {
    return this.webContents.getTitle() || this.getUrl();
  }

  executeJavaScript<T>(code: string, userGesture = false): Promise<T> {
    return this.webContents.executeJavaScript(code, userGesture) as Promise<T>;
  }

  async fetch(url: string, init?: FetchOptions): Promise<FetchResponseLike> {
    return (await this.webContents.session.fetch(url, {
      headers: init?.headers,
      redirect: init?.redirect ?? 'follow',
    })) as FetchResponseLike;
  }

  async fetchBytes(url: string, options: FetchBytesOptions): Promise<Buffer> {
    const response = await this.fetch(url, { headers: options.headers });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > options.maxBytes) throw new Error('too-large');
    return bytes;
  }

  async fetchRange(
    url: string,
    range: { start: number; end: number },
    options: FetchBytesOptions
  ): Promise<FetchRangeResult> {
    const headers = { ...(options.headers ?? {}) };
    headers.Range = `bytes=${range.start}-${range.end}`;
    const response = await this.fetch(url, { headers });
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > options.maxBytes) throw new Error('too-large');
    return { status: response.status, bytes };
  }
}

export function createLocalCaptureTarget(
  webContents: WebContents,
  _view: 'page' | 'agent'
): CaptureTarget {
  const fetcher = new LocalPageFetcher(webContents);
  return {
    kind: 'local',
    id: `local:${webContents.id}`,
    label: fetcher.getTitle(),
    channel: new LocalDebuggerChannel(webContents),
    fetcher,
    getUrl: () => fetcher.getUrl(),
    getTitle: () => fetcher.getTitle(),
  };
}

/** Kept for page-fetcher callers that only have a page URL. */
export { refererHeaders };
