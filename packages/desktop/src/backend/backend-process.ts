import { app, utilityProcess } from 'electron';
import type { UtilityProcess } from 'electron';
import path from 'node:path';
import type { DataProfile } from 'vfs';
import { redactEvent, redactText } from '../diagnostics/redact';
import { recordCrash } from '../diagnostics/crash-runtime';
import { verifyBackendProfile } from '../profile';
import { BackendClient } from './backend-client';
import { parseBackendCrashMessage } from './crash-message';
import { buildBackendSpawnEnv } from './env';
import type { BackendClientState, BackendEvent, BackendInfo, BackendState } from './types';

const MAX_RESTART_ATTEMPTS = 3;

interface BackendManagerOptions {
  wsPort: number;
  httpPort: number;
  profile: DataProfile;
  dataHomePath: string;
  allowRealData?: boolean;
  onState?: (state: BackendState) => void;
  onEvent?: (event: BackendEvent) => void;
}

export class BackendManager {
  readonly client: BackendClient;

  private readonly wsPort: number;
  private readonly httpPort: number;
  private readonly profile: DataProfile;
  private readonly dataHomePath: string;
  private readonly allowRealData: boolean;
  private readonly onState?: (state: BackendState) => void;
  private readonly onEvent?: (event: BackendEvent) => void;

  private child: UtilityProcess | null = null;
  private crashReportedForChild = false;
  private state: BackendState;
  private stopped = true;
  private restartAttempts = 0;
  private terminal = false;
  private restartTimer: NodeJS.Timeout | null = null;
  private healthTimer: NodeJS.Timeout | null = null;
  private logBuffers: Record<'out' | 'err', string> = { out: '', err: '' };

  constructor(options: BackendManagerOptions) {
    this.wsPort = options.wsPort;
    this.httpPort = options.httpPort;
    this.profile = options.profile;
    this.dataHomePath = options.dataHomePath;
    this.allowRealData = options.allowRealData ?? false;
    this.onState = options.onState;
    this.onEvent = options.onEvent;

    const wsUrl = `ws://localhost:${this.wsPort}`;
    const httpBaseUrl = `http://localhost:${this.httpPort}`;
    this.client = new BackendClient({ wsUrl, httpBaseUrl, profile: options.profile });
    this.state = {
      status: 'stopped',
      wsUrl,
      httpBaseUrl,
      profile: options.profile,
      dataHomePath: options.dataHomePath,
      restarts: 0,
    };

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
      profile: this.state.profile,
      dataHomePath: this.state.dataHomePath,
      workspacePath: this.state.workspacePath,
    };
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.terminal = false;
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
    this.terminal = false;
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
        env: buildBackendSpawnEnv({
          profile: this.profile,
          dataHomePath: this.dataHomePath,
          wsPort: this.wsPort,
          httpPort: this.httpPort,
          sqliteModule,
          nodePath: packagedNodePath,
          allowRealData: this.allowRealData,
        }),
        stdio: 'pipe',
        serviceName: 'capture-backend',
      });

      this.child = child;
      this.crashReportedForChild = false;
      child.stdout?.on('data', (chunk: Buffer) => this.log('out', chunk));
      child.stderr?.on('data', (chunk: Buffer) => this.log('err', chunk));
      child.on('message', (message: unknown) => this.handleChildMessage(message));
      child.once('exit', (code) => this.handleExit(child, code));
    } catch (error) {
      this.updateState({ status: 'unavailable', error: String(error) });
      this.scheduleRestart();
    }
  }

  private handleChildMessage(message: unknown): void {
    const record = parseBackendCrashMessage(message);
    if (!record) return;
    this.crashReportedForChild = true;
    recordCrash({
      processRole: 'backend',
      kind: 'backend-crash-report',
      errorName: record.errorName,
      message: record.message,
      stack: record.stack,
    });
    this.onEvent?.(
      redactEvent({
        event: 'backend:crash',
        data: record,
        timestamp: new Date(record.ts).toISOString(),
      })
    );
  }

  private handleExit(child: UtilityProcess, code: number): void {
    // An exit from a child we already replaced (manual restart) is not a crash.
    if (this.child !== child) return;
    this.child = null;
    this.flushLogs();
    if (this.stopped) return;
    if (!this.crashReportedForChild) {
      recordCrash({
        processRole: 'backend',
        kind: 'backend-exit-without-report',
        exitCode: code,
        message: `backend exited (${code})`,
      });
    }
    this.crashReportedForChild = false;
    this.updateState({
      status: 'unavailable',
      pid: undefined,
      error: `backend exited (${code})`,
    });
    this.scheduleRestart();
  }

  private scheduleRestart(): void {
    if (this.stopped || this.terminal || this.restartTimer) return;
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
      const data = event.data as { workspacePath?: unknown; profile?: unknown } | undefined;
      if (typeof data?.workspacePath === 'string') {
        this.updateState({ workspacePath: data.workspacePath });
      }

      const mismatch = verifyBackendProfile(this.profile, data?.profile);
      if (mismatch) {
        this.terminal = true;
        this.updateState({ status: 'unavailable', error: mismatch, pid: undefined });
        this.client.disconnect();
        const child = this.child;
        this.child = null;
        child?.kill();
        this.onEvent?.(redactEvent(event));
        return;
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
