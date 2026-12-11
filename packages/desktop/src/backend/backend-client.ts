import http from 'node:http';
import WebSocket from 'ws';
import type { DataProfile } from 'vfs';
import type {
  BackendClientState,
  BackendEvent,
  BackendInfo,
  BackendRequestResult,
  UploadInput,
  UploadResult,
} from './types';

interface BackendClientOptions {
  wsUrl: string;
  httpBaseUrl: string;
  profile?: DataProfile;
  requestTimeoutMs?: number;
}

interface PendingRequest {
  resolve: (result: BackendRequestResult) => void;
  timer: NodeJS.Timeout;
}

export class BackendClient {
  private readonly wsUrl: string;
  private readonly httpBaseUrl: string;
  private readonly profile?: DataProfile;
  private readonly requestTimeoutMs: number;
  private socket: WebSocket | null = null;
  private stopped = true;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempt = 0;
  private nextId = 1;
  private pending = new Map<number, PendingRequest>();
  private eventListeners = new Set<(event: BackendEvent) => void>();
  private stateListeners = new Set<(state: BackendClientState) => void>();
  private state: BackendClientState = 'disconnected';

  constructor(options: BackendClientOptions) {
    this.profile = options.profile;
    this.wsUrl = withProfileQuery(options.wsUrl, options.profile);
    this.httpBaseUrl = options.httpBaseUrl.replace(/\/+$/, '');
    this.requestTimeoutMs = options.requestTimeoutMs ?? 10_000;
  }

  connect(): void {
    this.stopped = false;
    if (this.socket) return;
    this.openSocket();
  }

  disconnect(): void {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      try {
        socket.removeAllListeners();
        // ws emits an async 'error' when close() runs during CONNECTING;
        // with listeners removed that would surface as an uncaughtException.
        socket.on('error', () => undefined);
        socket.close();
      } catch {
        // Ignore close failures.
      }
    }
    this.rejectPending('backend-disconnected');
    this.setState('disconnected');
  }

  isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  getState(): BackendClientState {
    return this.state;
  }

  onEvent(listener: (event: BackendEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  onState(listener: (state: BackendClientState) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  async request<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = this.requestTimeoutMs
  ): Promise<BackendRequestResult<T>> {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return { success: false, error: 'backend-disconnected' };
    }

    const id = this.nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve({ success: false, error: 'backend-timeout' });
      }, timeoutMs);

      this.pending.set(id, {
        resolve: resolve as (result: BackendRequestResult) => void,
        timer,
      });

      try {
        socket.send(JSON.stringify({ id, method, params }));
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        resolve({ success: false, error: String(error) });
      }
    });
  }

  async upload(input: UploadInput): Promise<UploadResult> {
    const url = new URL('/upload', this.httpBaseUrl);
    const headers: Record<string, string> = {
      'Content-Type': input.mimeType,
      'Content-Length': String(input.bytes.length),
    };
    if (this.profile) headers['X-BMR-Profile'] = this.profile;
    if (input.sourceUrl) headers['X-Source-Url'] = input.sourceUrl;
    if (input.capturedAt) headers['X-Captured-At'] = input.capturedAt;

    return new Promise((resolve, reject) => {
      const request = http.request(
        {
          hostname: url.hostname,
          port: url.port,
          path: url.pathname,
          method: 'POST',
          headers,
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => {
            const status = response.statusCode ?? 0;
            const text = Buffer.concat(chunks).toString('utf8');
            if (status < 200 || status >= 300) {
              reject(new Error(text || `upload failed (${status})`));
              return;
            }
            try {
              const parsed = JSON.parse(text) as {
                hash?: unknown;
                duplicate?: unknown;
                restored?: unknown;
                size?: unknown;
                mimeType?: unknown;
                error?: unknown;
              };
              if (typeof parsed.hash !== 'string') {
                throw new Error(
                  typeof parsed.error === 'string' ? parsed.error : 'invalid upload response'
                );
              }
              resolve({
                hash: parsed.hash,
                duplicate: parsed.duplicate === true,
                restored: parsed.restored === true ? true : undefined,
                size: typeof parsed.size === 'number' ? parsed.size : input.bytes.length,
                mimeType: typeof parsed.mimeType === 'string' ? parsed.mimeType : input.mimeType,
              });
            } catch (error) {
              reject(error);
            }
          });
        }
      );

      request.on('error', reject);
      request.setTimeout(120_000, () => {
        request.destroy(new Error('upload timeout'));
      });
      request.end(input.bytes);
    });
  }

  async health(): Promise<{ ok: boolean; status?: number; body?: string }> {
    return new Promise((resolve) => {
      const url = new URL('/health', this.httpBaseUrl);
      const request = http.get(
        { hostname: url.hostname, port: url.port, path: url.pathname },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => {
            const status = response.statusCode ?? 0;
            resolve({
              ok: status >= 200 && status < 300,
              status,
              body: Buffer.concat(chunks).toString('utf8'),
            });
          });
        }
      );
      request.on('error', (error) => resolve({ ok: false, body: String(error) }));
      request.setTimeout(3_000, () => {
        request.destroy();
        resolve({ ok: false, body: 'health timeout' });
      });
    });
  }

  fileUrl(hash: string, download = false): string {
    const suffix = download ? '?download=1' : '';
    return `${this.httpBaseUrl}/files/${encodeURIComponent(hash)}${suffix}`;
  }

  thumbnailUrl(hash: string, size: 'small' | 'medium' | 'large' = 'medium'): string {
    return `${this.httpBaseUrl}/files/${encodeURIComponent(hash)}/thumbnail?size=${size}`;
  }

  metadataUrl(hash: string): string {
    return `${this.httpBaseUrl}/files/${encodeURIComponent(hash)}/metadata`;
  }

  getInfo(workspacePath?: string): BackendInfo {
    return {
      wsUrl: this.wsUrl,
      httpBaseUrl: this.httpBaseUrl,
      profile: this.profile,
      workspacePath,
    };
  }

  private openSocket(): void {
    if (this.stopped || this.socket) return;

    this.setState('connecting');
    const socket = new WebSocket(this.wsUrl);
    this.socket = socket;

    socket.on('open', () => {
      this.reconnectAttempt = 0;
      this.setState('connected');
    });

    socket.on('message', (data: WebSocket.RawData) => {
      this.handleMessage(typeof data === 'string' ? data : data.toString());
    });

    socket.on('error', (error: unknown) => {
      // The close event handles state and reconnection; keep the failure on record.
      console.warn('[backend] websocket error', error);
    });

    socket.on('close', () => {
      if (this.socket === socket) this.socket = null;
      this.rejectPending('backend-disconnected');
      this.setState('disconnected');
      this.scheduleReconnect();
    });
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    const delay = Math.min(500 * 2 ** this.reconnectAttempt, 5_000);
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  private handleMessage(raw: string): void {
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }

    if (message.type === 'event') {
      const event: BackendEvent = {
        event: typeof message.event === 'string' ? message.event : 'unknown',
        data: message.data,
        timestamp: typeof message.timestamp === 'string' ? message.timestamp : undefined,
      };
      for (const listener of this.eventListeners) listener(event);
      return;
    }

    if (typeof message.id !== 'number') return;
    const pending = this.pending.get(message.id);
    if (!pending) return;

    clearTimeout(pending.timer);
    this.pending.delete(message.id);
    pending.resolve({
      success: message.success === true,
      data: message.data,
      error: typeof message.error === 'string' ? message.error : undefined,
    });
  }

  private rejectPending(error: string): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.resolve({ success: false, error });
    }
    this.pending.clear();
  }

  private setState(state: BackendClientState): void {
    if (this.state === state) return;
    this.state = state;
    for (const listener of this.stateListeners) listener(state);
  }
}

function withProfileQuery(wsUrl: string, profile: DataProfile | undefined): string {
  if (!profile) return wsUrl;
  try {
    const url = new URL(wsUrl);
    url.searchParams.set('profile', profile);
    return url.toString();
  } catch {
    return wsUrl;
  }
}
