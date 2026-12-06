import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WebSocket } from 'ws';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChromeBridgeHost, BridgeRequestError } from '../src/chrome-bridge/host';
import {
  BRIDGE_EXTENSION_IDS,
  BRIDGE_PROTOCOL_VERSION,
  type BridgeTextMessage,
} from '../src/chrome-bridge/protocol';
import type { DataProfile } from 'vfs';

const EXTENSION_ID = BRIDGE_EXTENSION_IDS[0];
const EXTENSION_ORIGIN = `chrome-extension://${EXTENSION_ID}`;

const hosts: ChromeBridgeHost[] = [];
const sockets: WebSocket[] = [];
const tempDirs: string[] = [];

async function startHost(profile: DataProfile = 'test'): Promise<ChromeBridgeHost> {
  const tempDir = await mkdtemp(path.join(tmpdir(), 'bridge-host-'));
  tempDirs.push(tempDir);
  const host = new ChromeBridgeHost({
    port: 0,
    profile,
    tempDir,
    requestTimeoutMs: 500,
  });
  await host.start();
  hosts.push(host);
  return host;
}

function connect(port: number, origin: string | null = EXTENSION_ORIGIN): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(
      `ws://127.0.0.1:${port}`,
      origin ? { headers: { Origin: origin } } : undefined
    );
    sockets.push(socket);
    socket.once('open', () => resolve(socket));
    socket.once('error', (error) => reject(error));
    socket.once('unexpected-response', (_request, response) =>
      reject(new Error(`unexpected-response ${response.statusCode}`))
    );
  });
}

function nextMessage(socket: WebSocket, predicate: (message: BridgeTextMessage) => boolean) {
  return new Promise<BridgeTextMessage>((resolve) => {
    const onMessage = (data: WebSocket.RawData) => {
      const message = JSON.parse(data.toString()) as BridgeTextMessage;
      if (!predicate(message)) return;
      socket.off('message', onMessage);
      resolve(message);
    };
    socket.on('message', onMessage);
  });
}

async function handshake(
  socket: WebSocket,
  overrides: { protocolVersion?: number; profile?: DataProfile } = {}
): Promise<void> {
  const welcome = nextMessage(socket, (message) => message.t === 'welcome');
  socket.send(
    JSON.stringify({
      t: 'hello',
      protocolVersion: overrides.protocolVersion ?? BRIDGE_PROTOCOL_VERSION,
      profile: overrides.profile ?? 'test',
      chromeVersion: 'Chrome/130',
    })
  );
  await welcome;
}

function waitForClose(socket: WebSocket): Promise<number | undefined> {
  return new Promise((resolve) => socket.once('close', (code) => resolve(code)));
}

beforeEach(() => {
  hosts.length = 0;
  sockets.length = 0;
  tempDirs.length = 0;
});

afterEach(async () => {
  for (const socket of sockets) socket.close();
  for (const host of hosts) await host.stop();
  for (const dir of tempDirs) await rm(dir, { recursive: true, force: true });
});

describe('ChromeBridgeHost', () => {
  it('rejects page origins', async () => {
    const host = await startHost();
    await expect(connect(host.port, 'https://example.com')).rejects.toThrow();
    await expect(connect(host.port, null)).rejects.toThrow();
    expect(host.hasConnection()).toBe(false);
  });

  it('completes the handshake and reports connection state', async () => {
    const host = await startHost('test');
    const socket = await connect(host.port);
    await handshake(socket);
    const state = host.getState();
    expect(state.connected).toBe(true);
    expect(state.extensionId).toBe(EXTENSION_ID);
    expect(state.chromeVersion).toBe('Chrome/130');
    expect(state.port).toBe(host.port);
  });

  it('rejects a protocol version mismatch', async () => {
    const host = await startHost();
    const socket = await connect(host.port);
    const fatal = nextMessage(socket, (message) => message.t === 'fatal');
    socket.send(
      JSON.stringify({
        t: 'hello',
        protocolVersion: BRIDGE_PROTOCOL_VERSION + 1,
        profile: 'test',
        chromeVersion: 'Chrome/130',
      })
    );
    await expect(fatal).resolves.toMatchObject({
      t: 'fatal',
      error: { code: 'version-mismatch' },
    });
    await waitForClose(socket);
    expect(host.hasConnection()).toBe(false);
  });

  it('rejects a profile mismatch', async () => {
    const host = await startHost('development');
    const socket = await connect(host.port);
    const fatal = nextMessage(socket, (message) => message.t === 'fatal');
    socket.send(
      JSON.stringify({
        t: 'hello',
        protocolVersion: BRIDGE_PROTOCOL_VERSION,
        profile: 'production',
        chromeVersion: 'Chrome/130',
      })
    );
    await expect(fatal).resolves.toMatchObject({
      t: 'fatal',
      error: { code: 'profile-mismatch' },
    });
  });

  it('replaces the previous connection', async () => {
    const host = await startHost();
    const first = await connect(host.port);
    await handshake(first);
    const firstClosed = waitForClose(first);

    const second = await connect(host.port);
    await handshake(second);

    expect(await firstClosed).toBe(4001);
    expect(host.hasConnection()).toBe(true);

    const request = host.request('tabs.list');
    const message = await nextMessage(second, (item) => item.t === 'req');
    expect(message).toMatchObject({ t: 'req', method: 'tabs.list' });
    if (message.t !== 'req') throw new Error('expected request');
    second.send(
      JSON.stringify({
        t: 'res',
        id: message.id,
        ok: true,
        result: [{ id: 1, title: 'T', url: 'https://example.com/', windowId: 1, active: true }],
      })
    );
    await expect(request).resolves.toHaveLength(1);
  });

  it('correlates out-of-order responses and times out unanswered requests', async () => {
    const host = await startHost();
    const socket = await connect(host.port);
    await handshake(socket);

    const pending: Array<{ id: number; method: string }> = [];
    socket.on('message', (data) => {
      const message = JSON.parse(data.toString()) as BridgeTextMessage;
      if (message.t === 'req') pending.push({ id: message.id, method: message.method });
    });

    const slow = host.request<string>('slow.method', {}, 1000);
    const fast = host.request<string>('fast.method', {}, 1000);
    while (pending.length < 2) await new Promise((resolve) => setTimeout(resolve, 5));

    const fastRequest = pending.find((item) => item.method === 'fast.method');
    const slowRequest = pending.find((item) => item.method === 'slow.method');
    if (!fastRequest || !slowRequest) throw new Error('missing requests');
    socket.send(JSON.stringify({ t: 'res', id: fastRequest.id, ok: true, result: 'fast' }));
    socket.send(JSON.stringify({ t: 'res', id: slowRequest.id, ok: true, result: 'slow' }));

    await expect(fast).resolves.toBe('fast');
    await expect(slow).resolves.toBe('slow');
    await expect(host.request('missing.method', {}, 40)).rejects.toMatchObject({
      name: 'BridgeRequestError',
      code: 'timeout',
    });
    await expect(host.request('missing.method', {}, 40)).rejects.toBeInstanceOf(BridgeRequestError);
  });

  it('surfaces structured error codes and drops state on disconnect', async () => {
    const host = await startHost();
    const socket = await connect(host.port);
    await handshake(socket);

    const request = host.request('tabs.list');
    const message = await nextMessage(socket, (item) => item.t === 'req');
    if (message.t !== 'req') throw new Error('expected request');
    socket.send(
      JSON.stringify({
        t: 'res',
        id: message.id,
        ok: false,
        error: { code: 'restricted-page', message: 'cannot attach here' },
      })
    );
    await expect(request).rejects.toMatchObject({ code: 'restricted-page' });

    const disconnected = new Promise<void>((resolve) => {
      const off = host.onState((state) => {
        if (!state.connected) {
          off();
          resolve();
        }
      });
    });
    socket.close();
    await disconnected;
    expect(host.hasConnection()).toBe(false);
  });
});
