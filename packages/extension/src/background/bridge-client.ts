/**
 * Loopback bridge client for the minimal extension.
 *
 * Owns the single WebSocket to the desktop host, the JSON request dispatcher,
 * CDP event forwarding, and binary body streaming. Everything else (capture,
 * storage, UI) lives in the desktop app.
 */

import {
  BRIDGE_CHUNK_BYTES,
  BRIDGE_FORWARDED_EVENTS,
  BRIDGE_MAX_BODY_BYTES,
  BRIDGE_PROTOCOL_VERSION,
  BRIDGE_WINDOW_BYTES,
  FRAME_FLAG_CHUNK,
  FRAME_FLAG_END,
  FRAME_FLAG_ERROR,
  FRAME_FLAG_START,
  bridgeError,
  bridgeUrl,
  encodeBridgeFrame,
  errorFromUnknown,
  metadataEventParams,
  type BridgeError,
  type BridgeErrorCode,
  type BridgeLimits,
  type BridgeRequestMessage,
  type BridgeResponseMessage,
  type BridgeTextMessage,
  type BridgeWelcome,
} from '../shared/bridge';
import { BUILD_PROFILE } from '../shared/profile';

export interface BridgeSession {
  id: string;
  tabId: number;
  subscriptions: Set<string>;
}

export interface BridgeStatus {
  state: 'connecting' | 'connected' | 'disconnected' | 'error';
  profile: string;
  port: number;
  chromeVersion: string | null;
  connectedAt: string | null;
  lastError: string | null;
  activeSessions: number;
}

const RECONNECT_MIN_MS = 500;
const RECONNECT_MAX_MS = 10_000;
const KEEPALIVE_MS = 20_000;
const HANDSHAKE_TIMEOUT_MS = 5_000;

const RESTRICTED_PREFIXES = [
  'chrome://',
  'chrome-extension://',
  'devtools://',
  'about:',
  'view-source:',
  'edge://',
];

function restrictedTab(url: string | undefined): boolean {
  if (!url) return false;
  return RESTRICTED_PREFIXES.some((prefix) => url.startsWith(prefix));
}

function errorCodeForAttach(error: unknown, url: string | undefined): BridgeErrorCode {
  if (restrictedTab(url)) return 'restricted-page';
  const message = error instanceof Error ? error.message : String(error);
  if (/already attached|Another debugger/i.test(message)) return 'debugger-unavailable';
  return 'debugger-unavailable';
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

interface AckWaiter {
  acked: number;
  resolve: (() => void) | null;
}

export class BridgeClient {
  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectDelay = RECONNECT_MIN_MS;
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null;
  private handshakeTimer: ReturnType<typeof setTimeout> | null = null;
  private manualStop = false;
  private limits: BridgeLimits = {
    chunkBytes: BRIDGE_CHUNK_BYTES,
    windowBytes: BRIDGE_WINDOW_BYTES,
    maxBodyBytes: BRIDGE_MAX_BODY_BYTES,
    requestTimeoutMs: 15_000,
  };
  private sessions = new Map<string, BridgeSession>();
  private sessionByTab = new Map<number, BridgeSession>();
  private ackWaiters = new Map<number, AckWaiter>();
  private nextStreamId = 1;
  private status: BridgeStatus = {
    state: 'connecting',
    profile: BUILD_PROFILE,
    port: 0,
    chromeVersion: null,
    connectedAt: null,
    lastError: null,
    activeSessions: 0,
  };

  constructor(private readonly onStatus: (status: BridgeStatus) => void) {
    this.status.port = new URL(bridgeUrl(BUILD_PROFILE)).port
      ? Number(new URL(bridgeUrl(BUILD_PROFILE)).port)
      : 80;
    chrome.debugger.onEvent.addListener((source, method, params) => {
      if (typeof source.tabId === 'number') this.forwardEvent(source.tabId, method, params);
    });
    chrome.debugger.onDetach.addListener((source, reason) => {
      if (typeof source.tabId === 'number') this.handleDetach(source.tabId, reason);
    });
    chrome.tabs.onRemoved.addListener((tabId) => {
      this.handleDetach(tabId, 'tab-closed');
    });
    this.connect();
  }

  getStatus(): BridgeStatus {
    return structuredClone(this.status);
  }

  reconnectNow(): void {
    this.manualStop = false;
    this.teardownSocket();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.reconnectDelay = RECONNECT_MIN_MS;
    this.connect();
  }

  stop(): void {
    this.manualStop = true;
    this.teardownSocket();
    this.updateStatus({ state: 'disconnected' });
  }

  private connect(): void {
    if (this.manualStop) return;
    this.updateStatus({ state: 'connecting', lastError: null });
    let socket: WebSocket;
    try {
      socket = new WebSocket(bridgeUrl(BUILD_PROFILE));
    } catch (error) {
      this.scheduleReconnect(errorFromUnknown(error, 'disconnected').message);
      return;
    }
    socket.binaryType = 'arraybuffer';
    this.socket = socket;

    socket.addEventListener('open', () => {
      if (this.socket !== socket) return;
      this.sendHello(socket);
      this.handshakeTimer = setTimeout(() => {
        this.failHandshake('bridge handshake timed out');
      }, HANDSHAKE_TIMEOUT_MS);
    });

    socket.addEventListener('message', (event) => {
      if (this.socket !== socket) return;
      if (typeof event.data === 'string') {
        this.handleText(event.data);
      }
      // Host-to-extension binary frames are not part of the protocol.
    });

    socket.addEventListener('close', () => {
      if (this.socket !== socket) return;
      this.clearHandshake();
      this.stopKeepalive();
      this.socket = null;
      this.detachAll('bridge-disconnected');
      this.updateStatus({ state: 'disconnected' });
      this.scheduleReconnect('bridge disconnected');
    });

    socket.addEventListener('error', () => {
      if (this.socket !== socket) return;
      this.updateStatus({ lastError: 'bridge socket error' });
    });
  }

  private sendHello(socket: WebSocket): void {
    const hello: BridgeTextMessage = {
      t: 'hello',
      protocolVersion: BRIDGE_PROTOCOL_VERSION,
      profile: BUILD_PROFILE,
      chromeVersion: navigator.userAgent,
    };
    socket.send(JSON.stringify(hello));
  }

  private failHandshake(message: string): void {
    this.updateStatus({ state: 'error', lastError: message });
    this.teardownSocket();
    this.scheduleReconnect(message);
  }

  private handleText(raw: string): void {
    let message: BridgeTextMessage;
    try {
      message = JSON.parse(raw) as BridgeTextMessage;
    } catch {
      this.updateStatus({ lastError: 'invalid bridge message' });
      return;
    }

    if (message.t === 'welcome') {
      this.handleWelcome(message);
      return;
    }
    if (message.t === 'fatal') {
      this.updateStatus({ state: 'error', lastError: message.error.message });
      this.teardownSocket();
      if (message.error.code === 'version-mismatch' || message.error.code === 'profile-mismatch') {
        this.manualStop = true;
        return;
      }
      this.scheduleReconnect(message.error.message);
      return;
    }
    if (message.t === 'req') {
      void this.handleRequest(message);
      return;
    }
    if (message.t === 'ack') {
      const waiter = this.ackWaiters.get(message.streamId);
      if (waiter) {
        waiter.acked = message.bytes;
        waiter.resolve?.();
        waiter.resolve = null;
      }
    }
  }

  private handleWelcome(message: BridgeWelcome): void {
    this.clearHandshake();
    this.limits = {
      chunkBytes: Math.max(1, message.limits?.chunkBytes ?? BRIDGE_CHUNK_BYTES),
      windowBytes: Math.max(1, message.limits?.windowBytes ?? BRIDGE_WINDOW_BYTES),
      maxBodyBytes: Math.max(1, message.limits?.maxBodyBytes ?? BRIDGE_MAX_BODY_BYTES),
      requestTimeoutMs: Math.max(1, message.limits?.requestTimeoutMs ?? 15_000),
    };
    this.reconnectDelay = RECONNECT_MIN_MS;
    this.updateStatus({
      state: 'connected',
      lastError: null,
      connectedAt: new Date().toISOString(),
    });
    this.startKeepalive();
  }

  private startKeepalive(): void {
    this.stopKeepalive();
    this.keepaliveTimer = setInterval(() => {
      if (this.socket?.readyState === WebSocket.OPEN) {
        // A zero-byte ack for an unknown stream is ignored by the host and
        // keeps the MV3 worker/webSocket alive while idle.
        this.socket.send(JSON.stringify({ t: 'ack', streamId: 0, bytes: 0 }));
      }
    }, KEEPALIVE_MS);
  }

  private stopKeepalive(): void {
    if (this.keepaliveTimer) clearInterval(this.keepaliveTimer);
    this.keepaliveTimer = null;
  }

  private scheduleReconnect(reason: string): void {
    if (this.manualStop || this.reconnectTimer) return;
    const delay = this.reconnectDelay;
    this.reconnectDelay = Math.min(RECONNECT_MAX_MS, Math.round(delay * 1.6));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
    this.updateStatus({ state: 'disconnected', lastError: reason });
  }

  private teardownSocket(): void {
    this.clearHandshake();
    this.stopKeepalive();
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      try {
        socket.close();
      } catch {
        // Ignore close failures.
      }
    }
    for (const waiter of this.ackWaiters.values()) waiter.resolve?.();
    this.ackWaiters.clear();
    this.detachAll('bridge-disconnected');
  }

  private clearHandshake(): void {
    if (this.handshakeTimer) clearTimeout(this.handshakeTimer);
    this.handshakeTimer = null;
  }

  private updateStatus(patch: Partial<BridgeStatus>): void {
    this.status = {
      ...this.status,
      ...patch,
      activeSessions: this.sessions.size,
    };
    this.onStatus(structuredClone(this.status));
  }

  private reply(id: number, result: unknown): void {
    const message: BridgeResponseMessage = { t: 'res', id, ok: true, result };
    this.sendText(message);
  }

  private replyError(id: number, error: BridgeError): void {
    const message: BridgeResponseMessage = { t: 'res', id, ok: false, error };
    this.sendText(message);
  }

  private sendText(message: BridgeTextMessage): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify(message));
  }

  private async handleRequest(request: BridgeRequestMessage): Promise<void> {
    const params = request.params && typeof request.params === 'object' ? request.params : {};
    try {
      switch (request.method) {
        case 'tabs.list':
          this.reply(request.id, { tabs: await this.listTabs() });
          return;
        case 'tabs.activate':
          this.reply(request.id, await this.activateTab(params));
          return;
        case 'debugger.attach':
          this.reply(request.id, await this.attachDebugger(params));
          return;
        case 'debugger.detach':
          this.reply(request.id, await this.detachDebugger(params));
          return;
        case 'events.subscribe':
          this.reply(request.id, this.subscribe(params));
          return;
        case 'events.unsubscribe':
          this.reply(request.id, this.unsubscribe(params));
          return;
        case 'cdp.send':
          this.reply(request.id, await this.sendCommand(params));
          return;
        case 'page.eval':
          this.reply(request.id, await this.evalInPage(params));
          return;
        case 'body.open':
          this.reply(request.id, await this.openBody(request.id, params));
          return;
        default:
          this.replyError(request.id, bridgeError('unknown-method', request.method));
      }
    } catch (error) {
      this.replyError(request.id, this.normalizeError(error));
    }
  }

  private normalizeError(error: unknown): BridgeError {
    if (
      error &&
      typeof error === 'object' &&
      'code' in error &&
      'message' in error &&
      typeof (error as BridgeError).code === 'string'
    ) {
      return error as BridgeError;
    }
    return errorFromUnknown(error);
  }

  private async listTabs(): Promise<
    Array<{ id: number; title: string; url: string; windowId: number; active: boolean }>
  > {
    const tabs = await chrome.tabs.query({});
    return tabs
      .filter((tab): tab is chrome.tabs.Tab & { id: number } => typeof tab.id === 'number')
      .map((tab) => ({
        id: tab.id,
        title: tab.title ?? tab.url ?? '',
        url: tab.url ?? '',
        windowId: tab.windowId,
        active: tab.active === true,
      }));
  }

  private async activateTab(params: Record<string, unknown>): Promise<{ activated: boolean }> {
    const tabId = this.requireNumber(params, 'tabId');
    const tab = await chrome.tabs.update(tabId, { active: true });
    if (typeof tab?.windowId === 'number') {
      await chrome.windows.update(tab.windowId, { focused: true }).catch(() => undefined);
    }
    return { activated: true };
  }

  private requireNumber(params: Record<string, unknown>, key: string): number {
    const value = params[key];
    if (typeof value !== 'number' || !Number.isInteger(value)) {
      throw bridgeError('internal', `${key} is required`);
    }
    return value;
  }

  private requireString(params: Record<string, unknown>, key: string): string {
    const value = params[key];
    if (typeof value !== 'string' || !value.trim()) {
      throw bridgeError('internal', `${key} is required`);
    }
    return value;
  }

  private async attachDebugger(params: Record<string, unknown>): Promise<{ attached: boolean }> {
    const sessionId = this.requireString(params, 'sessionId');
    const tabId = this.requireNumber(params, 'tabId');
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab) throw bridgeError('detached', 'tab not found');
    if (restrictedTab(tab.url)) {
      throw bridgeError('restricted-page', `cannot debug ${tab.url}`);
    }
    const existing = this.sessionByTab.get(tabId);
    if (existing && existing.id !== sessionId) {
      throw bridgeError('debugger-unavailable', 'tab is already bridged by another session');
    }
    try {
      await chrome.debugger.attach({ tabId }, '1.3');
    } catch (error) {
      throw bridgeError(errorCodeForAttach(error, tab.url), String(error));
    }
    const session: BridgeSession = { id: sessionId, tabId, subscriptions: new Set() };
    this.sessions.set(sessionId, session);
    this.sessionByTab.set(tabId, session);
    this.updateStatus({});
    return { attached: true };
  }

  private async detachDebugger(params: Record<string, unknown>): Promise<{ detached: boolean }> {
    const sessionId = this.requireString(params, 'sessionId');
    const session = this.sessions.get(sessionId);
    if (!session) return { detached: true };
    this.sessions.delete(sessionId);
    if (this.sessionByTab.get(session.tabId)?.id === sessionId) {
      this.sessionByTab.delete(session.tabId);
    }
    await chrome.debugger.detach({ tabId: session.tabId }).catch(() => undefined);
    this.updateStatus({});
    return { detached: true };
  }

  private subscribe(params: Record<string, unknown>): { subscribed: number } {
    const sessionId = this.requireString(params, 'sessionId');
    const session = this.sessions.get(sessionId);
    if (!session) throw bridgeError('detached', 'unknown bridge session');
    const methods = Array.isArray(params.methods)
      ? params.methods.filter((item): item is string => typeof item === 'string')
      : [];
    for (const method of methods) session.subscriptions.add(method);
    return { subscribed: session.subscriptions.size };
  }

  private unsubscribe(params: Record<string, unknown>): { subscribed: number } {
    const sessionId = this.requireString(params, 'sessionId');
    const session = this.sessions.get(sessionId);
    if (!session) return { subscribed: 0 };
    session.subscriptions.clear();
    return { subscribed: 0 };
  }

  private async sendCommand(params: Record<string, unknown>): Promise<{ result: unknown }> {
    const sessionId = this.requireString(params, 'sessionId');
    const method = this.requireString(params, 'method');
    const commandParams =
      params.params && typeof params.params === 'object'
        ? (params.params as Record<string, unknown>)
        : {};
    const session = this.sessions.get(sessionId);
    if (!session) throw bridgeError('detached', 'unknown bridge session');
    try {
      const result = await chrome.debugger.sendCommand(
        { tabId: session.tabId },
        method,
        commandParams
      );
      return { result };
    } catch (error) {
      throw bridgeError('unsupported-command', String(error));
    }
  }

  private async evalInPage(params: Record<string, unknown>): Promise<{ result: unknown }> {
    const sessionId = this.requireString(params, 'sessionId');
    const expression = this.requireString(params, 'expression');
    const session = this.sessions.get(sessionId);
    if (!session) throw bridgeError('detached', 'unknown bridge session');
    try {
      const evaluation = (await chrome.debugger.sendCommand(
        { tabId: session.tabId },
        'Runtime.evaluate',
        {
          expression,
          awaitPromise: true,
          returnByValue: true,
          userGesture: true,
          allowUnsafeEvalBlockedByCSP: true,
        }
      )) as {
        result?: { value?: unknown };
        exceptionDetails?: { text?: string; exception?: { description?: string } };
      };
      if (evaluation?.exceptionDetails) {
        throw bridgeError(
          'internal',
          evaluation.exceptionDetails.exception?.description ??
            evaluation.exceptionDetails.text ??
            'page evaluation failed'
        );
      }
      return { result: evaluation?.result?.value };
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error) throw error;
      throw bridgeError('internal', String(error));
    }
  }

  private async openBody(
    requestId: number,
    params: Record<string, unknown>
  ): Promise<{ streamId: number; size: number }> {
    const streamId = this.nextStreamId++;
    const mode =
      params.mode === 'response' || params.mode === 'url' || params.mode === 'ranges'
        ? params.mode
        : null;
    if (!mode) throw bridgeError('internal', 'unknown body mode');

    let chunks: AsyncIterable<Uint8Array> | Uint8Array;
    let size = 0;

    if (mode === 'response') {
      const sessionId = this.requireString(params, 'sessionId');
      const cdpRequestId = this.requireString(params, 'requestId');
      const session = this.sessions.get(sessionId);
      if (!session) throw bridgeError('detached', 'unknown bridge session');
      const body = (await chrome.debugger.sendCommand(
        { tabId: session.tabId },
        'Network.getResponseBody',
        {
          requestId: cdpRequestId,
        }
      )) as { body?: string; base64Encoded?: boolean };
      const raw = body?.body ?? '';
      const bytes = body?.base64Encoded ? decodeBase64(raw) : new TextEncoder().encode(raw);
      chunks = bytes;
      size = bytes.length;
    } else {
      const url = this.requireString(params, 'url');
      const headers = this.normalizeHeaders(params.headers);
      if (mode === 'ranges') {
        const ranges = Array.isArray(params.ranges) ? params.ranges : [];
        const first = ranges[0] as { start?: number; end?: number } | undefined;
        if (
          !first ||
          typeof first.start !== 'number' ||
          typeof first.end !== 'number' ||
          first.end < first.start
        ) {
          throw bridgeError('internal', 'invalid range');
        }
        headers.Range = `bytes=${first.start}-${first.end}`;
      }
      let response: Response;
      try {
        response = await fetch(url, { headers, credentials: 'omit', redirect: 'follow' });
      } catch (error) {
        throw bridgeError('fetch-failed', String(error));
      }
      if (mode === 'ranges' && response.status !== 206) {
        throw bridgeError('fetch-failed', `range-not-honored-${response.status}`);
      }
      if (!response.ok) {
        throw bridgeError('fetch-failed', `HTTP ${response.status}`);
      }
      const declared = Number(response.headers.get('content-length') ?? 0);
      if (declared > this.limits.maxBodyBytes) {
        throw bridgeError('too-large', `body is ${declared} bytes`);
      }
      size = declared;
      if (response.body) {
        chunks = this.streamResponse(response.body);
      } else {
        chunks = new Uint8Array(await response.arrayBuffer());
        size = chunks.length;
      }
    }

    this.sendText({
      t: 'res',
      id: requestId,
      ok: true,
      result: { streamId, size },
    });
    void this.pumpBody(streamId, chunks);
    return { streamId, size };
  }

  private normalizeHeaders(value: unknown): Record<string, string> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const headers: Record<string, string> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (typeof item === 'string') headers[key] = item;
    }
    return headers;
  }

  private async *streamResponse(body: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
    const reader = body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) return;
        if (value && value.length > 0) yield value;
      }
    } finally {
      reader.releaseLock();
    }
  }

  private async pumpBody(
    streamId: number,
    chunks: AsyncIterable<Uint8Array> | Uint8Array
  ): Promise<void> {
    const waiter: AckWaiter = { acked: 0, resolve: null };
    this.ackWaiters.set(streamId, waiter);
    let sent = 0;
    let first = true;
    try {
      const source: AsyncIterable<Uint8Array> | Uint8Array[] =
        chunks instanceof Uint8Array ? [chunks] : chunks;
      for await (const chunk of source as AsyncIterable<Uint8Array>) {
        for (let offset = 0; offset < chunk.length; offset += this.limits.chunkBytes) {
          const slice = chunk.subarray(
            offset,
            Math.min(offset + this.limits.chunkBytes, chunk.length)
          );
          await this.waitForWindow(waiter, sent);
          this.sendFrame(streamId, first ? FRAME_FLAG_START : FRAME_FLAG_CHUNK, slice);
          first = false;
          sent += slice.length;
          if (sent > this.limits.maxBodyBytes) {
            throw bridgeError('too-large', 'body exceeded the declared limit');
          }
        }
      }
      await this.waitForWindow(waiter, sent, true);
      this.sendFrame(streamId, FRAME_FLAG_END, new Uint8Array(0));
    } catch (error) {
      this.sendFrame(
        streamId,
        FRAME_FLAG_ERROR,
        new TextEncoder().encode(this.normalizeError(error).message)
      );
    } finally {
      this.ackWaiters.delete(streamId);
    }
  }

  private async waitForWindow(waiter: AckWaiter, sent: number, final = false): Promise<void> {
    if (sent - waiter.acked < (final ? this.limits.windowBytes : this.limits.chunkBytes)) return;
    if (sent - waiter.acked < this.limits.windowBytes) return;
    await new Promise<void>((resolve) => {
      waiter.resolve = resolve;
      setTimeout(() => {
        if (waiter.resolve === resolve) {
          waiter.resolve = null;
          resolve();
        }
      }, this.limits.requestTimeoutMs);
    });
  }

  private sendFrame(streamId: number, flags: number, payload: Uint8Array): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    this.socket.send(encodeBridgeFrame(streamId, flags, payload));
  }

  private forwardEvent(tabId: number | undefined, method: string, params: unknown): void {
    if (typeof tabId !== 'number') return;
    const session = this.sessionByTab.get(tabId);
    if (!session || !session.subscriptions.has(method)) return;
    if (!(BRIDGE_FORWARDED_EVENTS as readonly string[]).includes(method)) return;
    this.sendText({
      t: 'evt',
      event: method,
      sessionId: session.id,
      params: metadataEventParams(method, params),
    });
  }

  private handleDetach(tabId: number, reason: string): void {
    const session = this.sessionByTab.get(tabId);
    if (!session) return;
    this.sessions.delete(session.id);
    this.sessionByTab.delete(tabId);
    this.sendText({
      t: 'evt',
      event: 'detach',
      sessionId: session.id,
      params: { reason },
    });
    this.updateStatus({});
  }

  private detachAll(reason: string): void {
    for (const session of this.sessions.values()) {
      void chrome.debugger.detach({ tabId: session.tabId }).catch(() => undefined);
      this.sendText({
        t: 'evt',
        event: 'detach',
        sessionId: session.id,
        params: { reason },
      });
    }
    this.sessions.clear();
    this.sessionByTab.clear();
    this.updateStatus({});
  }
}
