import { app, utilityProcess } from 'electron';
import type { UtilityProcess } from 'electron';
import path from 'node:path';
import { redactEvent, redactText } from '../diagnostics/redact';
import { BackendClient } from './backend-client';
import type { BackendClientState, BackendEvent, BackendInfo, BackendState } from './types';

const MAX_RESTART_ATTEMPTS = 3;

export interface BackendManagerOptions {
  wsPort: number;
  httpPort: number;
  onState?: (state: BackendState) => void;
  onEvent?: (event: BackendEvent) => void;
}

export class BackendManager {
  readonly client: BackendClient;

  private readonly wsPort: number;
  private readonly httpPort: number;
  private readonly onState?: (state: BackendState) => void;
  private readonly onEvent?: (event: BackendEvent) => void;

  private child: UtilityProcess | null = null;
  private state: BackendState;
  private stopped = true;
  private restartAttempts = 0;
  private restartTimer: NodeJS.Timeout | null = null;
  private healthTimer: NodeJS.Timeout | null = null;
  private logBuffers: Record<'out' | 'err', string> = { out: '', err: '' };

  constructor(options: BackendManagerOptions) {
    this.wsPort = options.wsPort;
    this.httpPort = options.httpPort;
    this.onState = options.onState;
    this.onEvent = options.onEvent;

    const wsUrl = `ws://localhost:${this.wsPort}`;
    const httpBaseUrl = `http://localhost:${this.httpPort}`;
    this.client = new BackendClient({ wsUrl, httpBaseUrl });
    this.state = { status: 'stopped', wsUrl, httpBaseUrl, restarts: 0 };

    this.client.onState((state) => this.handleClientState(state));
    this.client.onEvent((event) => this.handleBackendEvent(event));
  }

  getState(): BackendState {
    return { ...this.state };
  }

  getInfo(): BackendInfo {
    return {
      wsUrl: this.state.wsUrl,
      httpBaseUrl: this.state.httpBaseUrl,
      workspacePath: this.state.workspacePath,
    };
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.spawn();
    this.client.connect();
    this.startHealthPolling();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.clearTimers();
    this.client.disconnect();

    const child = this.child;
    this.child = null;
    if (child) {
      child.kill();
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => resolve(), 3_000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }

    this.flushLogs();
    this.updateState({ status: 'stopped', pid: undefined, error: undefined });
  }

  async restart(): Promise<void> {
    this.restartAttempts = 0;
    const child = this.child;
    this.child = null;
    if (child) {
      child.kill();
      await delay(300);
    }
    if (!this.stopped) {
      this.spawn();
      this.client.connect();
    }
  }

  private spawn(): void {
    try {
      const backendEntry = app.isPackaged
        ? path.join(process.resourcesPath, 'backend', 'dist', 'index.js')
        : require.resolve('app');
      const sqliteModule = require.resolve('better-sqlite3-electron');
      const packagedNodePath = app.isPackaged
        ? path.join(process.resourcesPath, 'backend', 'deps')
        : undefined;

      this.updateState({ status: 'starting', pid: undefined, error: undefined });

      const child = utilityProcess.fork(backendEntry, [], {
        env: {
          ...process.env,
          ...(packagedNodePath
            ? {
                NODE_PATH: [packagedNodePath, process.env.NODE_PATH]
                  .filter(Boolean)
                  .join(path.delimiter),
              }
            : {}),
          VFS_SQLITE_MODULE: sqliteModule,
          VFS_WS_PORT: String(this.wsPort),
          VFS_HTTP_PORT: String(this.httpPort),
        },
        stdio: 'pipe',
        serviceName: 'capture-backend',
      });

      this.child = child;
      child.stdout?.on('data', (chunk: Buffer) => this.log('out', chunk));
      child.stderr?.on('data', (chunk: Buffer) => this.log('err', chunk));
      child.once('exit', (code) => this.handleExit(code));
    } catch (error) {
      this.updateState({ status: 'unavailable', error: String(error) });
      this.scheduleRestart();
    }
  }

  private handleExit(code: number): void {
    this.child = null;
    this.flushLogs();
    if (this.stopped) return;
    this.updateState({
      status: 'unavailable',
      pid: undefined,
      error: `backend exited (${code})`,
    });
    this.scheduleRestart();
  }

  private scheduleRestart(): void {
    if (this.stopped || this.restartTimer) return;
    if (this.restartAttempts >= MAX_RESTART_ATTEMPTS) {
      this.updateState({
        status: 'unavailable',
        error: 'backend restart limit reached',
      });
      return;
    }

    const delayMs = Math.min(1_000 * 2 ** this.restartAttempts, 8_000);
    this.restartAttempts += 1;
    this.updateState({ status: 'restarting', restarts: this.restartAttempts });

    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (this.stopped) return;
      this.spawn();
      this.client.connect();
    }, delayMs);
  }

  private handleClientState(state: BackendClientState): void {
    if (state === 'connected') {
      this.restartAttempts = 0;
      this.updateState({
        status: 'running',
        pid: this.child?.pid,
        error: undefined,
      });
      return;
    }

    if (state === 'disconnected' && !this.stopped && this.state.status === 'running') {
      this.updateState({ status: 'unavailable', error: 'backend connection lost' });
    }
  }

  private handleBackendEvent(event: BackendEvent): void {
    if (event.event === 'vfs:connected') {
      const data = event.data as { workspacePath?: unknown } | undefined;
      if (typeof data?.workspacePath === 'string') {
        this.updateState({ workspacePath: data.workspacePath });
      }
    }
    this.onEvent?.(redactEvent(event));
  }

  private startHealthPolling(): void {
    if (this.healthTimer) return;
    this.healthTimer = setInterval(() => {
      if (this.stopped) return;
      void this.client.health().then((health) => {
        if (!health.ok && this.state.status === 'running') {
          this.updateState({
            status: 'unavailable',
            error: 'backend health check failed',
          });
        }
      });
    }, 5_000);
  }

  private clearTimers(): void {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.healthTimer) {
      clearInterval(this.healthTimer);
      this.healthTimer = null;
    }
  }

  private log(stream: 'out' | 'err', chunk: Buffer): void {
    const next = this.logBuffers[stream] + chunk.toString();
    const lines = next.split('\n');
    this.logBuffers[stream] = lines.pop() ?? '';

    for (const line of lines) {
      if (!line.trim()) continue;
      console.log(`[backend:${stream}] ${redactText(line)}`);
    }
  }

  private flushLogs(): void {
    for (const stream of ['out', 'err'] as const) {
      const line = this.logBuffers[stream];
      this.logBuffers[stream] = '';
      if (line.trim()) console.log(`[backend:${stream}] ${redactText(line)}`);
    }
  }

  private updateState(patch: Partial<BackendState>): void {
    this.state = { ...this.state, ...patch };
    this.onState?.({ ...this.state });
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
