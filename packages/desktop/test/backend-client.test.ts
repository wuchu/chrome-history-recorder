import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { once } from 'node:events';
import { WebSocketServer } from 'ws';
import { afterEach, describe, expect, it } from 'vitest';
import { BackendClient } from '../src/backend/backend-client';
import type { BackendEvent } from '../src/backend/types';

const servers: http.Server[] = [];
const sockets: WebSocketServer[] = [];

async function listen(server: http.Server): Promise<number> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return (server.address() as AddressInfo).port;
}

afterEach(async () => {
  await Promise.all(
    sockets.splice(0).map(
      (socket) =>
        new Promise<void>((resolve) => {
          socket.close(() => resolve());
        })
    )
  );
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        })
    )
  );
});

describe('BackendClient', () => {
  it('uploads bytes and exposes backend URLs', async () => {
    let receivedHeaders: http.IncomingHttpHeaders = {};
    let receivedBody = Buffer.alloc(0);

    const server = http.createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        if (request.url === '/upload') {
          receivedHeaders = request.headers;
          receivedBody = Buffer.concat(chunks);
          response.writeHead(200, { 'Content-Type': 'application/json' });
          response.end(
            JSON.stringify({
              hash: 'hash-1',
              duplicate: false,
              size: receivedBody.length,
              mimeType: 'image/png',
            })
          );
          return;
        }
        if (request.url === '/health') {
          response.writeHead(200, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ status: 'ok' }));
          return;
        }
        response.writeHead(404);
        response.end();
      });
    });
    servers.push(server);
    const port = await listen(server);

    const client = new BackendClient({
      wsUrl: 'ws://127.0.0.1:1',
      httpBaseUrl: `http://127.0.0.1:${port}`,
    });

    const bytes = Buffer.from('png-bytes');
    const uploaded = await client.upload({
      bytes,
      mimeType: 'image/png',
      sourceUrl: 'https://example.com/a.png',
      capturedAt: '2026-01-01T00:00:00.000Z',
    });

    expect(uploaded).toEqual({
      hash: 'hash-1',
      duplicate: false,
      restored: undefined,
      size: bytes.length,
      mimeType: 'image/png',
    });
    expect(receivedHeaders['x-source-url']).toBe('https://example.com/a.png');
    expect(receivedHeaders['x-captured-at']).toBe('2026-01-01T00:00:00.000Z');
    expect(receivedBody).toEqual(bytes);

    const health = await client.health();
    expect(health.ok).toBe(true);

    expect(client.fileUrl('abc')).toBe(`http://127.0.0.1:${port}/files/abc`);
    expect(client.thumbnailUrl('abc')).toBe(
      `http://127.0.0.1:${port}/files/abc/thumbnail?size=medium`
    );
    expect(client.metadataUrl('abc')).toBe(`http://127.0.0.1:${port}/files/abc/metadata`);
  });

  it('correlates requests and relays events over WebSocket', async () => {
    const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    sockets.push(wss);
    await once(wss, 'listening');
    const port = (wss.address() as AddressInfo).port;

    wss.on('connection', (socket) => {
      socket.send(JSON.stringify({ type: 'connected', timestamp: 'now' }));
      socket.on('message', (data) => {
        const message = JSON.parse(data.toString()) as {
          id: number;
          method: string;
          params: Record<string, unknown>;
        };
        socket.send(
          JSON.stringify({
            id: message.id,
            success: true,
            data: { method: message.method, params: message.params },
          })
        );
        socket.send(
          JSON.stringify({
            type: 'event',
            event: 'file:captured',
            data: { hash: 'abc' },
            timestamp: 'now',
          })
        );
      });
    });

    const client = new BackendClient({
      wsUrl: `ws://127.0.0.1:${port}`,
      httpBaseUrl: 'http://127.0.0.1:1',
      requestTimeoutMs: 2_000,
    });

    const connected = new Promise<void>((resolve) => {
      const unsubscribe = client.onState((state) => {
        if (state === 'connected') {
          unsubscribe();
          resolve();
        }
      });
    });

    const eventPromise = new Promise<BackendEvent>((resolve) => {
      client.onEvent((event) => resolve(event));
    });

    client.connect();
    await connected;

    const result = await client.request('listFiles', { limit: 5 });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ method: 'listFiles', params: { limit: 5 } });

    const event = await eventPromise;
    expect(event.event).toBe('file:captured');
    expect(event.data).toEqual({ hash: 'abc' });

    client.disconnect();
  });

  it('returns an error when the backend is disconnected', async () => {
    const client = new BackendClient({
      wsUrl: 'ws://127.0.0.1:1',
      httpBaseUrl: 'http://127.0.0.1:1',
    });

    const result = await client.request('listFiles');
    expect(result.success).toBe(false);
    expect(result.error).toBe('backend-disconnected');
  });
});
