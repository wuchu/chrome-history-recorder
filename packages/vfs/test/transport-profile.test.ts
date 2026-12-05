/**
 * Profile gates on the WebSocket and HTTP transports.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { VFSAPI } from '../src/api';
import { SQLiteDatabase, ensureWorkspace } from '../src/sqlite';
import { BlobStorage } from '../src/blob';
import { ThumbnailStorage } from '../src/thumbnail';
import { PROFILE_MISMATCH_CLOSE_CODE, VFSSWebSocketServer } from '../src/websocket-server';
import { VFSHTTPServer } from '../src/http-server';

async function waitForHttpPort(server: VFSHTTPServer): Promise<number> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const port = server.getPort();
    if (port !== 0) return port;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('HTTP server did not start');
}

async function waitForWsPort(server: VFSSWebSocketServer): Promise<number> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const port = server.getPort();
    if (port !== 0) return port;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('WebSocket server did not start');
}

interface CloseResult {
  code: number;
  reason: string;
  messages: unknown[];
}

function connectAndClose(url: string): Promise<CloseResult> {
  return new Promise((resolve, reject) => {
    const messages: unknown[] = [];
    const socket = new WebSocket(url);
    const timer = setTimeout(() => {
      socket.terminate();
      reject(new Error(`Connection to ${url} was not closed`));
    }, 5000);

    socket.on('message', (data) => {
      messages.push(JSON.parse(data.toString()));
    });
    socket.on('close', (code, reason) => {
      clearTimeout(timer);
      resolve({ code, reason: reason.toString(), messages });
    });
    socket.on('error', () => {
      // 'close' carries the actionable signal.
    });
  });
}

describe('transport profile gates', () => {
  let workspace: string;
  let db: SQLiteDatabase;
  let api: VFSAPI;
  let httpServer: VFSHTTPServer | null = null;
  let wsServer: VFSSWebSocketServer | null = null;

  beforeEach(() => {
    workspace = path.join(
      os.tmpdir(),
      `vfs-profile-${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
    ensureWorkspace(workspace);
    db = new SQLiteDatabase(workspace);
    api = new VFSAPI(db, new BlobStorage(workspace), new ThumbnailStorage(workspace), workspace);
  });

  afterEach(() => {
    wsServer?.close();
    wsServer = null;
    httpServer?.close();
    httpServer = null;
    try {
      db.close();
    } catch {
      // Ignore cleanup errors.
    }
    fs.rmSync(workspace, { recursive: true, force: true });
  });

  function startWs(profile: 'development' | 'production' | 'test'): VFSSWebSocketServer {
    wsServer = new VFSSWebSocketServer(api, workspace, { port: 0, host: '127.0.0.1', profile });
    return wsServer;
  }

  async function startHttp(): Promise<string> {
    httpServer = new VFSHTTPServer(api, {
      port: 0,
      host: '127.0.0.1',
      profile: 'development',
      websocketPort: 9765,
    });
    const port = await waitForHttpPort(httpServer);
    return `http://127.0.0.1:${port}`;
  }

  it('accepts a matching profile and serves RPC', async () => {
    const server = startWs('development');
    const port = await waitForWsPort(server);

    const socket = new WebSocket(`ws://127.0.0.1:${port}/?profile=development`);
    const messages: Array<Record<string, unknown>> = [];
    const response = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('No RPC response')), 5000);
      socket.on('message', (data) => {
        const message = JSON.parse(data.toString()) as Record<string, unknown>;
        messages.push(message);
        if (message.id === 1) {
          clearTimeout(timer);
          resolve(message);
        }
      });
      socket.on('open', () => {
        socket.send(JSON.stringify({ id: 1, method: 'getWorkspaceConfig', params: {} }));
      });
      socket.on('error', reject);
    });

    socket.close();

    const connected = messages.find((message) => message.type === 'connected');
    expect(connected?.profile).toBe('development');
    expect(connected?.workspacePath).toBe(workspace);
    expect(response.success).toBe(true);
    expect(server.getClientCount()).toBe(1);
  });

  it('closes a connection without a profile and serves no RPC', async () => {
    const server = startWs('development');
    const port = await waitForWsPort(server);

    const result = await connectAndClose(`ws://127.0.0.1:${port}/`);
    expect(result.code).toBe(PROFILE_MISMATCH_CLOSE_CODE);
    expect(result.reason).toContain('development');
    expect(result.messages).toHaveLength(0);
    expect(server.getClientCount()).toBe(0);
  });

  it('closes a connection with a mismatched profile', async () => {
    const server = startWs('production');
    const port = await waitForWsPort(server);

    const result = await connectAndClose(`ws://127.0.0.1:${port}/?profile=development`);
    expect(result.code).toBe(PROFILE_MISMATCH_CLOSE_CODE);
    expect(result.reason).toContain('development');
    expect(result.reason).toContain('production');
    expect(result.messages).toHaveLength(0);
    expect(server.getClientCount()).toBe(0);
  });

  it('reports profile and workspace in health and root responses', async () => {
    const baseUrl = await startHttp();

    const health = (await (await fetch(`${baseUrl}/health`)).json()) as Record<string, unknown>;
    expect(health).toMatchObject({
      status: 'ok',
      profile: 'development',
      workspacePath: workspace,
    });

    const root = (await (await fetch(`${baseUrl}/`)).json()) as Record<string, unknown>;
    expect(root).toMatchObject({
      profile: 'development',
      workspacePath: workspace,
      websocketPort: 9765,
    });
  });

  it('rejects an upload without the profile header before writing anything', async () => {
    const baseUrl = await startHttp();
    const before = api.getStats().totalFiles;

    const missing = await fetch(`${baseUrl}/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png' },
      body: Buffer.from('not-really-a-png'),
    });
    expect(missing.status).toBe(403);
    expect(((await missing.json()) as { error: string }).error).toContain('X-BMR-Profile');

    const mismatched = await fetch(`${baseUrl}/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/png', 'X-BMR-Profile': 'production' },
      body: Buffer.from('not-really-a-png'),
    });
    expect(mismatched.status).toBe(403);

    expect(api.getStats().totalFiles).toBe(before);
    const tmpPath = path.join(workspace, '.tmp');
    expect(fs.existsSync(tmpPath) ? fs.readdirSync(tmpPath) : []).toEqual([]);
  });

  it('advertises the profile header in the upload preflight', async () => {
    const baseUrl = await startHttp();
    const response = await fetch(`${baseUrl}/upload`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'chrome-extension://abcdefghijklmnop',
        'Access-Control-Request-Method': 'POST',
      },
    });

    expect(response.status).toBe(204);
    const allowHeaders = response.headers.get('access-control-allow-headers') ?? '';
    expect(allowHeaders).toContain('X-BMR-Profile');
  });
});
