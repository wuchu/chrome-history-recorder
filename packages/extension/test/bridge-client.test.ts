// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BridgeClient } from '../src/background/bridge-client';
import { BRIDGE_PROTOCOL_VERSION, type BridgeTextMessage } from '../src/shared/bridge';

const CHROME_VERSION = 'Chrome/130.0.0.0';

class FakeSocket {
  static last: FakeSocket | null = null;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;

  binaryType = 'blob';
  readyState = FakeSocket.OPEN;
  readonly sent: string[] = [];
  private listeners = new Map<string, Set<(event: { data?: unknown }) => void>>();

  constructor(readonly url: string) {
    FakeSocket.last = this;
  }

  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  open(): void {
    this.emit('open');
  }

  receive(data: unknown): void {
    this.emit('message', { data });
  }

  close(): void {
    this.readyState = FakeSocket.CLOSED;
    this.emit('close');
  }

  messages(): BridgeTextMessage[] {
    return this.sent.map((item) => JSON.parse(item) as BridgeTextMessage);
  }

  private emit(type: string, event: { data?: unknown } = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

interface ChromeMock {
  debugger: {
    onEvent: { addListener: (fn: (...args: unknown[]) => void) => void };
    onDetach: { addListener: (fn: (...args: unknown[]) => void) => void };
    attach: ReturnType<typeof vi.fn>;
    detach: ReturnType<typeof vi.fn>;
    sendCommand: ReturnType<typeof vi.fn>;
  };
  tabs: {
    query: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    onRemoved: { addListener: (fn: (tabId: number) => void) => void };
  };
  windows: { update: ReturnType<typeof vi.fn> };
}

function installChrome(): {
  chrome: ChromeMock;
  debuggerEvents: Array<(...args: unknown[]) => void>;
  detachEvents: Array<(...args: unknown[]) => void>;
  tabRemoved: Array<(tabId: number) => void>;
} {
  const debuggerEvents: Array<(...args: unknown[]) => void> = [];
  const detachEvents: Array<(...args: unknown[]) => void> = [];
  const tabRemoved: Array<(tabId: number) => void> = [];
  const chrome: ChromeMock = {
    debugger: {
      onEvent: { addListener: (fn) => debuggerEvents.push(fn) },
      onDetach: { addListener: (fn) => detachEvents.push(fn) },
      attach: vi.fn(async () => undefined),
      detach: vi.fn(async () => undefined),
      sendCommand: vi.fn(async () => ({ value: 42 })),
    },
    tabs: {
      query: vi.fn(async () => [
        { id: 5, title: 'Example', url: 'https://example.com/', windowId: 2, active: true },
        { title: 'no id', url: 'https://ignored.test/' },
      ]),
      update: vi.fn(async (tabId: number) => ({ id: tabId, windowId: 2 })),
      get: vi.fn(async (tabId: number) => ({ id: tabId, url: 'https://example.com/' })),
      onRemoved: { addListener: (fn) => tabRemoved.push(fn) },
    },
    windows: { update: vi.fn(async () => ({})) },
  };
  vi.stubGlobal('chrome', chrome);
  return { chrome, debuggerEvents, detachEvents, tabRemoved };
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

let client: BridgeClient | null = null;

async function connect(): Promise<FakeSocket> {
  client = new BridgeClient(() => undefined);
  const socket = FakeSocket.last;
  if (!socket) throw new Error('bridge socket was not created');
  socket.open();
  socket.receive(
    JSON.stringify({
      t: 'welcome',
      protocolVersion: BRIDGE_PROTOCOL_VERSION,
      profile: 'production',
      limits: { chunkBytes: 1024, windowBytes: 4096, maxBodyBytes: 8192, requestTimeoutMs: 1000 },
    })
  );
  await flush();
  return socket;
}

let nextId = 100;

async function request(
  socket: FakeSocket,
  method: string,
  params: Record<string, unknown> = {}
): Promise<BridgeTextMessage> {
  const id = nextId++;
  socket.receive(JSON.stringify({ t: 'req', id, method, params }));
  await flush();
  const reply = socket.messages().find((message) => message.t === 'res' && message.id === id);
  if (!reply || reply.t !== 'res') throw new Error(`no reply for ${method}`);
  return reply;
}

beforeEach(() => {
  FakeSocket.last = null;
  vi.stubGlobal('WebSocket', FakeSocket as unknown as typeof WebSocket);
  vi.stubGlobal('navigator', { userAgent: CHROME_VERSION });
  nextId = 100;
});

afterEach(() => {
  client?.stop();
  client = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('extension bridge client', () => {
  it('sends the hello handshake and marks the bridge connected', async () => {
    const { chrome } = installChrome();
    const socket = await connect();
    const hello = socket.messages().find((message) => message.t === 'hello');
    expect(hello).toMatchObject({
      t: 'hello',
      protocolVersion: BRIDGE_PROTOCOL_VERSION,
      profile: 'production',
      chromeVersion: CHROME_VERSION,
    });
    expect(client?.getStatus()).toMatchObject({ state: 'connected' });
    expect(chrome.debugger.attach).not.toHaveBeenCalled();
  });

  it('lists tabs and skips tabs without ids', async () => {
    installChrome();
    const socket = await connect();
    const reply = await request(socket, 'tabs.list');
    expect(reply).toMatchObject({
      t: 'res',
      ok: true,
      result: {
        tabs: [{ id: 5, title: 'Example', url: 'https://example.com/', windowId: 2, active: true }],
      },
    });
  });

  it('activates and focuses a tab', async () => {
    const { chrome } = installChrome();
    const socket = await connect();
    const reply = await request(socket, 'tabs.activate', { tabId: 5 });
    expect(reply).toMatchObject({ t: 'res', ok: true, result: { activated: true } });
    expect(chrome.tabs.update).toHaveBeenCalledWith(5, { active: true });
    expect(chrome.windows.update).toHaveBeenCalledWith(2, { focused: true });
  });

  it('maps restricted pages and attach failures to structured codes', async () => {
    const { chrome } = installChrome();
    const socket = await connect();

    chrome.tabs.get.mockResolvedValueOnce({ id: 9, url: 'chrome://settings/' });
    const restricted = await request(socket, 'debugger.attach', { sessionId: 's1', tabId: 9 });
    expect(restricted).toMatchObject({
      t: 'res',
      ok: false,
      error: { code: 'restricted-page' },
    });

    chrome.tabs.get.mockResolvedValueOnce({ id: 10, url: 'https://example.com/' });
    chrome.debugger.attach.mockRejectedValueOnce(new Error('Another debugger is attached'));
    const conflict = await request(socket, 'debugger.attach', { sessionId: 's2', tabId: 10 });
    expect(conflict).toMatchObject({
      t: 'res',
      ok: false,
      error: { code: 'debugger-unavailable' },
    });

    chrome.tabs.get.mockResolvedValueOnce({ id: 11, url: 'https://example.com/' });
    const attached = await request(socket, 'debugger.attach', { sessionId: 's3', tabId: 11 });
    expect(attached).toMatchObject({ t: 'res', ok: true, result: { attached: true } });
  });

  it('sends CDP commands through the bridge session', async () => {
    const { chrome } = installChrome();
    const socket = await connect();
    await request(socket, 'debugger.attach', { sessionId: 's1', tabId: 11 });

    const reply = await request(socket, 'cdp.send', {
      sessionId: 's1',
      method: 'Network.enable',
      params: { maxTotalBufferSize: 1 },
    });
    expect(reply).toMatchObject({ t: 'res', ok: true, result: { result: { value: 42 } } });
    expect(chrome.debugger.sendCommand).toHaveBeenCalledWith({ tabId: 11 }, 'Network.enable', {
      maxTotalBufferSize: 1,
    });

    const missing = await request(socket, 'cdp.send', {
      sessionId: 'nope',
      method: 'Network.enable',
    });
    expect(missing).toMatchObject({ t: 'res', ok: false, error: { code: 'detached' } });
  });

  it('forwards only subscribed, allowlisted CDP events with metadata-only params', async () => {
    const { debuggerEvents } = installChrome();
    const socket = await connect();
    await request(socket, 'debugger.attach', { sessionId: 's1', tabId: 11 });
    await request(socket, 'events.subscribe', {
      sessionId: 's1',
      methods: ['Network.dataReceived', 'Network.requestWillBeSent'],
    });

    socket.sent.length = 0;
    for (const listener of debuggerEvents) {
      listener(
        { tabId: 11 },
        'Network.dataReceived',
        { requestId: 'r1', data: 'payload', dataLength: 7 },
        's1'
      );
      listener({ tabId: 11 }, 'Network.requestWillBeSent', { requestId: 'r1' });
    }
    await flush();

    const events = socket.messages().filter((message) => message.t === 'evt');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      t: 'evt',
      event: 'Network.dataReceived',
      sessionId: 's1',
      params: { requestId: 'r1', dataLength: 7 },
    });
    expect(JSON.stringify(events[0])).not.toContain('payload');
  });

  it('emits a detach event when the tab closes or DevTools takes over', async () => {
    const { detachEvents, tabRemoved } = installChrome();
    const socket = await connect();
    await request(socket, 'debugger.attach', { sessionId: 's1', tabId: 11 });

    socket.sent.length = 0;
    for (const listener of tabRemoved) listener(11);
    await flush();
    expect(socket.messages()).toContainEqual({
      t: 'evt',
      event: 'detach',
      sessionId: 's1',
      params: { reason: 'tab-closed' },
    });

    await request(socket, 'debugger.attach', { sessionId: 's2', tabId: 12 });
    socket.sent.length = 0;
    for (const listener of detachEvents) listener({ tabId: 12 }, 'canceled_by_user');
    await flush();
    expect(socket.messages()).toContainEqual({
      t: 'evt',
      event: 'detach',
      sessionId: 's2',
      params: { reason: 'canceled_by_user' },
    });
  });

  it('rejects unknown methods with a structured code', async () => {
    installChrome();
    const socket = await connect();
    const reply = await request(socket, 'bridge.secret');
    expect(reply).toMatchObject({
      t: 'res',
      ok: false,
      error: { code: 'unknown-method' },
    });
  });
});
