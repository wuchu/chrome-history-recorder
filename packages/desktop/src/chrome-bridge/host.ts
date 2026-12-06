/**
 * Desktop-side Chrome bridge host.
 *
 * A loopback-only WebSocket server that speaks the bridge protocol to the
 * minimal extension service worker. It owns the single active connection,
 * request correlation, metadata event fan-out, and binary body streams.
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import type { DataProfile } from 'vfs';
import { redactText, redactUrl } from '../diagnostics/redact';
import {
  BRIDGE_CHUNK_BYTES,
  BRIDGE_EXTENSION_IDS,
  BRIDGE_HANDSHAKE_TIMEOUT_MS,
  BRIDGE_MAX_BODY_BYTES,
  BRIDGE_PROTOCOL_VERSION,
  BRIDGE_REQUEST_TIMEOUT_MS,
  BRIDGE_WINDOW_BYTES,
  FRAME_FLAG_CHUNK,
  FRAME_FLAG_END,
  FRAME_FLAG_ERROR,
  FRAME_FLAG_START,
  bridgeError,
  decodeBridgeFrame,
  errorFromUnknown,
  isAllowedOrigin,
  isLoopbackAddress,
  type BridgeError,
  type BridgeErrorCode,
  type BridgeEventMessage,
  type BridgeFatal,
  type BridgeHello,
  type BridgeLimits,
  type BridgeRequestMessage,
  type BridgeResponseMessage,
  type BridgeTextMessage,
  type BridgeWelcome,
} from './protocol';

export interface ChromeTabInfo {
  id: number;
  title: string;
  url: string;
  windowId: number;
  active: boolean;
}

export interface BridgeHostState {
  listening: boolean;
  port: number;
  profile: DataProfile;
  connected: boolean;
  extensionId: string | null;
  chromeVersion: string | null;
  connectedAt: string | null;
  lastError: string | null;
  tabs: ChromeTabInfo[];
}

export interface ChromeBridgeHostOptions {
  port: number;
  profile: DataProfile;
  tempDir: string;
  allowedExtensionIds?: readonly string[];
  requestTimeoutMs?: number;
  log?: (message: string) => void;
}

export class BridgeRequestError extends Error {
  readonly code: BridgeErrorCode;

  constructor(error: BridgeError) {
    super(error.message);
    this.name = 'BridgeRequestError';
    this.code = error.code;
  }
}

interface PendingRequest {
  resolve: (message: BridgeResponseMessage) => void;
  timer: NodeJS.Timeout;
}

interface BodySession {
  streamId: number;
  expectedSize: number;
  received: number;
  acked: number;
  filePath: string;
  writeStream: fs.WriteStream;
  done: Promise<Buffer>;
  resolve: (bytes: Buffer) => void;
  reject: (error: Error) => void;
  idleTimer: NodeJS.Timeout | null;
}

interface SessionSubscription {
  methods: Set<string>;
  listeners: Set<(method: string, params: unknown) => void>;
}

const BODY_IDLE_TIMEOUT_MS = 60_000;

export class ChromeBridgeHost {
  private readonly options: ChromeBridgeHostOptions;
  private readonly allowedExtensionIds: readonly string[];
  private readonly requestTimeoutMs: number;
  private server: WebSocketServer | null = null;
  private socket: WebSocket | null = null;
  private socketOrigin: string | undefined;
  private listening = false;
  private lastError: string | null = null;
  private extensionId: string | null = null;
  private chromeVersion: string | null = null;
  private connectedAt: string | null = null;
  private connected = false;
  private connectionSeq = 0;
  private nextRequestId = 1;
  private pending = new Map<number, PendingRequest>();
  private bodies = new Map<number, BodySession>();
  private subscriptions = new Map<string, SessionSubscription>();
  private tabs: ChromeTabInfo[] = [];
  private stateListeners = new Set<(state: BridgeHostState) => void>();
  private eventListeners = new Set<(sessionId: string, method: string, params: unknown) => void>();
  private detachListeners = new Set<(sessionId: string, reason: string) => void>();
  private handshakeTimer: NodeJS.Timeout | null = null;

  constructor(options: ChromeBridgeHostOptions) {
    this.options = options;
    this.allowedExtensionIds = options.allowedExtensionIds ?? BRIDGE_EXTENSION_IDS;
    this.requestTimeoutMs = options.requestTimeoutMs ?? BRIDGE_REQUEST_TIMEOUT_MS;
  }

  get port(): number {
    const address = this.server?.address();
    return typeof address === 'object' && address ? address.port : this.options.port;
  }

  getState(): BridgeHostState {
    return {
      listening: this.listening,
      port: this.port,
      profile: this.options.profile,
      connected: this.connected,
      extensionId: this.extensionId,
      chromeVersion: this.chromeVersion,
      connectedAt: this.connectedAt,
      lastError: this.lastError,
      tabs: [...this.tabs],
    };
  }

  getConnectionId(): number {
    return this.connectionSeq;
  }

  hasConnection(): boolean {
    return this.connected && this.socket?.readyState === WebSocket.OPEN;
  }

  onState(listener: (state: BridgeHostState) => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  onEvent(listener: (sessionId: string, method: string, params: unknown) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  onSessionDetach(listener: (sessionId: string, reason: string) => void): () => void {
    this.detachListeners.add(listener);
    return () => this.detachListeners.delete(listener);
  }

  async start(): Promise<void> {
    if (this.listening) return;
    await new Promise<void>((resolve, reject) => {
      const server = new WebSocketServer({
        host: '127.0.0.1',
        port: this.options.port,
        verifyClient: (info, callback) => {
          const origin = info.req.headers.origin;
          const address = info.req.socket.remoteAddress;
          if (!isLoopbackAddress(address)) {
            this.log(
              'bridge-reject',
              `origin=${String(origin)} address=${String(address)} reason=non-loopback`
            );
            callback(false, 403, 'Forbidden');
            return;
          }
          if (!isAllowedOrigin(origin, this.allowedExtensionIds)) {
            this.log(
              'bridge-reject',
              `origin=${String(origin)} address=${String(address)} reason=origin`
            );
            callback(false, 403, 'Forbidden');
            return;
          }
          callback(true);
        },
      });
      server.once('listening', () => {
        this.server = server;
        this.listening = true;
        this.lastError = null;
        this.emitState();
        resolve();
      });
      server.once('error', (error) => {
        this.lastError = redactText(error.message);
        this.emitState();
        reject(error);
      });
      server.on('connection', (socket, request) =>
        this.handleConnection(socket, request.headers.origin)
      );
      this.server = server;
    });
  }

  async stop(): Promise<void> {
    this.clearHandshakeTimer();
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.resolve({
        t: 'res',
        id: 0,
        ok: false,
        error: bridgeError('disconnected', 'bridge stopped'),
      });
    }
    this.pending.clear();
    for (const body of this.bodies.values()) {
      this.failBody(body, new BridgeRequestError(bridgeError('disconnected', 'bridge stopped')));
    }
    this.bodies.clear();
    this.subscriptions.clear();
    this.tabs = [];
    this.connected = false;
    this.extensionId = null;
    this.chromeVersion = null;
    this.connectedAt = null;
    try {
      this.socket?.close(1001, 'bridge stopped');
    } catch {
      // Ignore close failures.
    }
    this.socket = null;
    const server = this.server;
    this.server = null;
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    this.listening = false;
    this.emitState();
  }

  async request<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = this.requestTimeoutMs
  ): Promise<T> {
    const socket = this.connectedSocket();
    const id = this.nextRequestId++;
    const message: BridgeRequestMessage = { t: 'req', id, method, params };
    const response = await new Promise<BridgeResponseMessage>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.log('bridge-timeout', `method=${method} id=${id}`);
        resolve({
          t: 'res',
          id,
          ok: false,
          error: bridgeError('timeout', `${method} timed out after ${timeoutMs}ms`),
        });
      }, timeoutMs);
      this.pending.set(id, { resolve, timer });
      try {
        socket.send(JSON.stringify(message));
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new BridgeRequestError(errorFromUnknown(error, 'disconnected')));
      }
    });

    if (!response.ok) {
      const error = response.error ?? bridgeError('internal', `${method} failed`);
      this.log('bridge-request-failed', `method=${method} code=${error.code}`);
      throw new BridgeRequestError(error);
    }
    return response.result as T;
  }

  async listTabs(refresh = true): Promise<ChromeTabInfo[]> {
    if (!refresh && this.tabs.length > 0) return [...this.tabs];
    const result = await this.request<{ tabs?: ChromeTabInfo[] }>('tabs.list');
    this.tabs = Array.isArray(result?.tabs) ? result.tabs : [];
    this.emitState();
    return [...this.tabs];
  }

  async activateTab(tabId: number): Promise<void> {
    await this.request('tabs.activate', { tabId });
  }

  async attach(sessionId: string, tabId: number): Promise<void> {
    await this.request('debugger.attach', { sessionId, tabId });
  }

  async detach(sessionId: string): Promise<void> {
    try {
      await this.request('debugger.detach', { sessionId });
    } catch (error) {
      if (error instanceof BridgeRequestError && error.code === 'disconnected') return;
      throw error;
    } finally {
      this.subscriptions.delete(sessionId);
    }
  }

  async sendCommand(
    sessionId: string,
    method: string,
    params: Record<string, unknown> = {}
  ): Promise<unknown> {
    const result = await this.request<{ result?: unknown }>('cdp.send', {
      sessionId,
      method,
      params,
    });
    return result?.result;
  }

  async subscribe(
    sessionId: string,
    methods: readonly string[],
    listener: (method: string, params: unknown) => void
  ): Promise<() => Promise<void>> {
    let subscription = this.subscriptions.get(sessionId);
    if (!subscription) {
      subscription = { methods: new Set(), listeners: new Set() };
      this.subscriptions.set(sessionId, subscription);
    }
    for (const method of methods) subscription.methods.add(method);
    subscription.listeners.add(listener);
    await this.request('events.subscribe', { sessionId, methods: [...subscription.methods] });

    return async () => {
      const current = this.subscriptions.get(sessionId);
      current?.listeners.delete(listener);
      if (current && current.listeners.size === 0) {
        this.subscriptions.delete(sessionId);
        try {
          await this.request('events.unsubscribe', { sessionId });
        } catch {
          // The session may already be gone; nothing to unsubscribe remotely.
        }
      }
    };
  }

  async evalInPage<T = unknown>(
    sessionId: string,
    tabId: number,
    expression: string,
    timeoutMs = this.requestTimeoutMs
  ): Promise<T> {
    const result = await this.request<{ result?: T }>(
      'page.eval',
      { sessionId, tabId, expression },
      timeoutMs
    );
    return result?.result as T;
  }

  async readResponseBody(
    sessionId: string,
    requestId: string,
    maxBytes = BRIDGE_MAX_BODY_BYTES
  ): Promise<Buffer> {
    return this.openBody({ sessionId, requestId, mode: 'response' }, maxBytes);
  }

  async readUrl(
    sessionId: string,
    url: string,
    headers: Record<string, string> = {},
    maxBytes = BRIDGE_MAX_BODY_BYTES
  ): Promise<Buffer> {
    return this.openBody({ sessionId, url, mode: 'url', headers }, maxBytes);
  }

  async readRange(
    sessionId: string,
    url: string,
    range: { start: number; end: number },
    headers: Record<string, string> = {},
    maxBytes = BRIDGE_MAX_BODY_BYTES
  ): Promise<{ status: number; bytes: Buffer }> {
    const result = await this.openBody(
      { sessionId, url, mode: 'ranges', ranges: [range], headers },
      maxBytes
    );
    return { status: 206, bytes: result };
  }

  private async openBody(params: Record<string, unknown>, maxBytes: number): Promise<Buffer> {
    if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
      throw new BridgeRequestError(bridgeError('too-large', 'invalid body size limit'));
    }
    const socket = this.connectedSocket();
    const id = this.nextRequestId++;
    const message: BridgeRequestMessage = { t: 'req', id, method: 'body.open', params };

    const opened = await new Promise<{ streamId: number; size: number }>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve(null as never);
      }, this.requestTimeoutMs);
      this.pending.set(id, {
        resolve: (response) => {
          if (!response.ok) {
            reject(
              new BridgeRequestError(response.error ?? bridgeError('internal', 'body.open failed'))
            );
            return;
          }
          const result = response.result as { streamId?: number; size?: number } | undefined;
          if (!result || typeof result.streamId !== 'number') {
            reject(new BridgeRequestError(bridgeError('internal', 'missing body stream id')));
            return;
          }
          resolve({ streamId: result.streamId, size: Number(result.size ?? 0) });
        },
        timer,
      });
      try {
        socket.send(JSON.stringify(message));
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new BridgeRequestError(errorFromUnknown(error, 'disconnected')));
      }
    });

    if (!opened || !opened.streamId) {
      throw new BridgeRequestError(bridgeError('timeout', 'body.open timed out'));
    }
    if (opened.size > maxBytes) {
      this.rejectBody(opened.streamId, bridgeError('too-large', `body is ${opened.size} bytes`));
      throw new BridgeRequestError(bridgeError('too-large', `body exceeds ${maxBytes} bytes`));
    }
    const session = this.createBodySession(opened.streamId, opened.size);
    return session.done;
  }

  private createBodySession(streamId: number, size: number): BodySession {
    const filePath = path.join(
      this.options.tempDir,
      `bridge-body-${streamId}-${randomBytes(4).toString('hex')}.bin`
    );
    fs.mkdirSync(this.options.tempDir, { recursive: true });
    const writeStream = fs.createWriteStream(filePath, { flags: 'wx' });
    let resolve!: (bytes: Buffer) => void;
    let reject!: (error: Error) => void;
    const done = new Promise<Buffer>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const session: BodySession = {
      streamId,
      expectedSize: size,
      received: 0,
      acked: 0,
      filePath,
      writeStream,
      done,
      resolve,
      reject,
      idleTimer: null,
    };
    this.bodies.set(streamId, session);
    this.armBodyIdle(session);
    return session;
  }

  private armBodyIdle(session: BodySession): void {
    if (session.idleTimer) clearTimeout(session.idleTimer);
    session.idleTimer = setTimeout(() => {
      this.failBody(session, new BridgeRequestError(bridgeError('timeout', 'body stream idle')));
    }, BODY_IDLE_TIMEOUT_MS);
  }

  private handleBodyFrame(streamId: number, flags: number, payload: Buffer): void {
    const session = this.bodies.get(streamId);
    if (!session) return;
    this.armBodyIdle(session);

    if (flags & FRAME_FLAG_ERROR) {
      const message = payload.toString('utf8') || 'body stream failed';
      this.failBody(session, new BridgeRequestError(bridgeError('fetch-failed', message)));
      return;
    }

    if (flags & (FRAME_FLAG_START | FRAME_FLAG_CHUNK)) {
      if (payload.length > 0) {
        if (session.expectedSize > 0 && session.received + payload.length > session.expectedSize) {
          this.failBody(
            session,
            new BridgeRequestError(bridgeError('too-large', 'body stream exceeded declared size'))
          );
          return;
        }
        session.writeStream.write(payload);
        session.received += payload.length;
      }
    }

    if (session.received - session.acked >= BRIDGE_WINDOW_BYTES) {
      this.ackedTo(session);
    }

    if (flags & FRAME_FLAG_END) {
      this.finishBody(session);
    }
  }

  private ackedTo(session: BodySession): void {
    session.acked = session.received;
    const message = { t: 'ack', streamId: session.streamId, bytes: session.received };
    try {
      this.socket?.send(JSON.stringify(message));
    } catch {
      // The connection is gone; the body will fail through the normal path.
    }
  }

  private finishBody(session: BodySession): void {
    if (session.idleTimer) clearTimeout(session.idleTimer);
    this.bodies.delete(session.streamId);
    session.writeStream.end(() => {
      void fsp
        .readFile(session.filePath)
        .then((bytes) => {
          session.resolve(bytes);
        })
        .catch((error: unknown) => {
          session.reject(new BridgeRequestError(errorFromUnknown(error, 'internal')));
        })
        .finally(() => {
          void fsp.rm(session.filePath, { force: true }).catch(() => undefined);
        });
    });
  }

  private failBody(session: BodySession, error: Error): void {
    if (session.idleTimer) clearTimeout(session.idleTimer);
    this.bodies.delete(session.streamId);
    session.writeStream.destroy();
    session.reject(error);
    void fsp.rm(session.filePath, { force: true }).catch(() => undefined);
  }

  private rejectBody(streamId: number, error: BridgeError): void {
    const session = this.bodies.get(streamId);
    if (session) this.failBody(session, new BridgeRequestError(error));
  }

  private handleConnection(socket: WebSocket, origin: string | undefined): void {
    const previous = this.socket;
    this.connectionSeq += 1;
    this.socket = socket;
    this.socketOrigin = origin;
    this.connected = false;
    this.extensionId = null;
    this.chromeVersion = null;
    this.connectedAt = null;
    this.tabs = [];
    this.subscriptions.clear();
    for (const body of this.bodies.values()) {
      this.failBody(
        body,
        new BridgeRequestError(bridgeError('disconnected', 'connection replaced'))
      );
    }
    this.bodies.clear();
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.resolve({
        t: 'res',
        id: 0,
        ok: false,
        error: bridgeError('disconnected', 'connection replaced'),
      });
    }
    this.pending.clear();

    if (previous && previous.readyState === WebSocket.OPEN) {
      try {
        previous.close(4001, 'replaced');
      } catch {
        // Ignore close failures.
      }
    }

    this.clearHandshakeTimer();
    this.handshakeTimer = setTimeout(() => {
      this.fatal(socket, bridgeError('invalid-handshake', 'handshake timeout'));
    }, BRIDGE_HANDSHAKE_TIMEOUT_MS);

    socket.on('message', (data, isBinary) => {
      if (isBinary) {
        const frame = decodeBridgeFrame(toBuffer(data));
        if (frame) this.handleBodyFrame(frame.streamId, frame.flags, frame.payload);
        return;
      }
      let message: BridgeTextMessage;
      try {
        message = JSON.parse(toBuffer(data).toString('utf8')) as BridgeTextMessage;
      } catch {
        this.fatal(socket, bridgeError('internal', 'invalid JSON message'));
        return;
      }
      this.handleText(socket, message);
    });

    socket.on('close', () => this.handleClose(socket));
    socket.on('error', (error) => {
      this.lastError = redactText(error.message);
      this.log('bridge-socket-error', redactText(error.message));
      this.emitState();
    });
  }

  private handleText(socket: WebSocket, message: BridgeTextMessage): void {
    switch (message.t) {
      case 'hello':
        this.handleHello(socket, message);
        return;
      case 'res': {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pending.delete(message.id);
        pending.resolve(message);
        return;
      }
      case 'evt':
        this.handleEvent(message);
        return;
      case 'ack':
        return;
      default:
        return;
    }
  }

  private handleHello(socket: WebSocket, hello: BridgeHello): void {
    this.clearHandshakeTimer();
    if (hello.protocolVersion !== BRIDGE_PROTOCOL_VERSION) {
      this.fatal(socket, {
        code: 'version-mismatch',
        message: `protocol ${hello.protocolVersion} is not supported (expected ${BRIDGE_PROTOCOL_VERSION})`,
      });
      return;
    }
    if (hello.profile !== this.options.profile) {
      this.fatal(socket, {
        code: 'profile-mismatch',
        message: `extension profile ${hello.profile} does not match ${this.options.profile}`,
      });
      return;
    }
    const limits: BridgeLimits = {
      chunkBytes: BRIDGE_CHUNK_BYTES,
      windowBytes: BRIDGE_WINDOW_BYTES,
      maxBodyBytes: BRIDGE_MAX_BODY_BYTES,
      requestTimeoutMs: this.requestTimeoutMs,
    };
    const welcome: BridgeWelcome = {
      t: 'welcome',
      protocolVersion: BRIDGE_PROTOCOL_VERSION,
      profile: this.options.profile,
      limits,
    };
    socket.send(JSON.stringify(welcome));
    this.connected = true;
    this.chromeVersion = typeof hello.chromeVersion === 'string' ? hello.chromeVersion : null;
    this.extensionId = this.socketExtensionId();
    this.connectedAt = new Date().toISOString();
    this.lastError = null;
    this.log(
      'bridge-connected',
      `profile=${this.options.profile} extension=${this.extensionId ?? 'unknown'} chrome=${
        this.chromeVersion ?? 'unknown'
      }`
    );
    this.emitState();
  }

  private socketExtensionId(): string | null {
    const origin = this.socketOrigin;
    if (!origin) return null;
    const match = /^chrome-extension:\/\/([a-p]{32})$/i.exec(origin);
    return match ? match[1].toLowerCase() : null;
  }

  private handleEvent(message: BridgeEventMessage): void {
    const sessionId = typeof message.sessionId === 'string' ? message.sessionId : '';
    const method = typeof message.event === 'string' ? message.event : '';
    if (!method) return;
    if (method === 'detach') {
      this.subscriptions.delete(sessionId);
      const reason =
        message.params && typeof message.params === 'object'
          ? String((message.params as { reason?: unknown }).reason ?? 'detached')
          : 'detached';
      for (const listener of this.detachListeners) listener(sessionId, reason);
      return;
    }

    const subscription = this.subscriptions.get(sessionId);
    if (subscription && subscription.methods.has(method)) {
      for (const listener of subscription.listeners) listener(method, message.params);
    }
    for (const listener of this.eventListeners) listener(sessionId, method, message.params);
  }

  private handleClose(socket: WebSocket): void {
    if (this.socket !== socket) return;
    this.socket = null;
    this.clearHandshakeTimer();
    for (const body of this.bodies.values()) {
      this.failBody(
        body,
        new BridgeRequestError(bridgeError('disconnected', 'bridge disconnected'))
      );
    }
    this.bodies.clear();
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.resolve({
        t: 'res',
        id: 0,
        ok: false,
        error: bridgeError('disconnected', 'bridge disconnected'),
      });
    }
    this.pending.clear();
    this.subscriptions.clear();
    this.tabs = [];
    const wasConnected = this.connected;
    this.connected = false;
    this.extensionId = null;
    this.chromeVersion = null;
    this.connectedAt = null;
    if (wasConnected) this.log('bridge-disconnected', `profile=${this.options.profile}`);
    this.emitState();
  }

  private fatal(socket: WebSocket, error: BridgeError): void {
    this.lastError = error.message;
    const fatalMessage: BridgeFatal = { t: 'fatal', error };
    try {
      socket.send(JSON.stringify(fatalMessage));
      socket.close(4002, error.code);
    } catch {
      // Ignore send/close failures.
    }
    this.log('bridge-fatal', `code=${error.code} message=${redactText(error.message)}`);
    this.emitState();
  }

  private connectedSocket(): WebSocket {
    if (!this.connected || !this.socket || this.socket.readyState !== WebSocket.OPEN) {
      throw new BridgeRequestError(bridgeError('disconnected', 'no Chrome bridge connection'));
    }
    return this.socket;
  }

  private clearHandshakeTimer(): void {
    if (this.handshakeTimer) {
      clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
  }

  private emitState(): void {
    const state = this.getState();
    for (const listener of this.stateListeners) listener(state);
  }

  private log(kind: string, detail: string): void {
    const line = `[chrome-bridge] ${kind} ${detail}`;
    this.options.log?.(redactText(line));
  }
}

function toBuffer(data: RawData): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (Array.isArray(data)) return Buffer.concat(data);
  return Buffer.from(data);
}

/** Exported for diagnostics/tests; URLs are redacted before logging. */
export function redactedBodySource(source: string): string {
  return redactUrl(source);
}
