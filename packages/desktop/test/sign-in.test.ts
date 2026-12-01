import { describe, expect, it } from 'vitest';
import { normalizeSignInDetection, SignInMonitor, type SignInPage } from '../src/agent/sign-in';
import type { AgentRun } from '../src/agent/types';

class FakePage implements SignInPage {
  raw: unknown = {
    detected: true,
    kind: 'sign-in',
    score: 5,
    signals: ['password-input', 'login-url'],
    url: 'https://example.com/login',
    title: 'Sign in',
  };
  calls = 0;
  lastScript = '';

  getUrl(): string {
    return 'https://example.com/login';
  }

  async executeJavaScript<T = unknown>(code: string): Promise<T> {
    this.calls += 1;
    this.lastScript = code;
    if (this.raw instanceof Error) throw this.raw;
    return this.raw as T;
  }
}

function runningRun(): AgentRun {
  return { id: 'run-1', status: 'running' } as AgentRun;
}

describe('normalizeSignInDetection', () => {
  it('normalizes detection results and limits signals', () => {
    const detection = normalizeSignInDetection({
      detected: true,
      kind: 'verification',
      score: 6,
      signals: Array.from({ length: 20 }, (_, index) => `signal-${index}`),
      url: 'https://example.com/verify',
      title: 'Verify',
    });
    expect(detection.detected).toBe(true);
    expect(detection.kind).toBe('verification');
    expect(detection.score).toBe(6);
    expect(detection.signals).toHaveLength(10);
  });

  it('treats invalid payloads as not detected', () => {
    const detection = normalizeSignInDetection(null);
    expect(detection).toEqual({
      detected: false,
      kind: 'sign-in',
      score: 0,
      signals: [],
      url: '',
      title: '',
    });
  });
});

describe('SignInMonitor', () => {
  it('requests takeover once per running run and again after resume', async () => {
    const page = new FakePage();
    const run = runningRun();
    const takeovers: string[] = [];
    const monitor = new SignInMonitor({
      getPage: () => page,
      getActiveRun: () => run,
      onTakeover: async (activeRun, detection) => {
        takeovers.push(`${activeRun.id}:${detection.kind}`);
        run.status = 'waiting_for_user';
      },
    });

    await monitor.checkNow();
    expect(takeovers).toEqual(['run-1:sign-in']);
    expect(page.calls).toBe(1);
    expect(page.lastScript).toContain('password');

    await monitor.checkNow();
    expect(page.calls).toBe(1);

    run.status = 'running';
    await monitor.checkNow();
    expect(takeovers).toEqual(['run-1:sign-in', 'run-1:sign-in']);
  });

  it('does nothing when there is no active run or no page', async () => {
    const page = new FakePage();
    let active: AgentRun | null = null;
    const takeovers: string[] = [];
    const noRun = new SignInMonitor({
      getPage: () => page,
      getActiveRun: () => active,
      onTakeover: () => takeovers.push('takeover'),
    });
    await noRun.checkNow();
    expect(page.calls).toBe(0);

    active = runningRun();
    const noPage = new SignInMonitor({
      getPage: () => null,
      getActiveRun: () => active,
      onTakeover: () => takeovers.push('takeover'),
    });
    await noPage.checkNow();
    expect(page.calls).toBe(0);
    expect(takeovers).toEqual([]);
  });

  it('ignores pages without a challenge', async () => {
    const page = new FakePage();
    page.raw = {
      detected: false,
      kind: 'sign-in',
      score: 1,
      signals: ['login-text'],
      url: 'https://example.com/',
      title: 'Home',
    };
    const takeovers: string[] = [];
    const monitor = new SignInMonitor({
      getPage: () => page,
      getActiveRun: () => runningRun(),
      onTakeover: () => takeovers.push('takeover'),
    });

    await monitor.checkNow();
    expect(takeovers).toEqual([]);
  });

  it('reports errors and retries on the next check', async () => {
    const page = new FakePage();
    page.raw = new Error('page crashed');
    const takeovers: string[] = [];
    const errors: string[] = [];
    const monitor = new SignInMonitor({
      getPage: () => page,
      getActiveRun: () => runningRun(),
      onTakeover: () => takeovers.push('takeover'),
      onError: (error) => errors.push(String(error)),
    });

    await monitor.checkNow();
    expect(takeovers).toEqual([]);
    expect(errors).toEqual(['Error: page crashed']);

    page.raw = {
      detected: true,
      kind: 'verification',
      score: 3,
      signals: ['captcha-element'],
      url: 'https://example.com/verify',
      title: 'Verify',
    };
    await monitor.checkNow();
    expect(takeovers).toEqual(['takeover']);
  });

  it('stops checking after dispose', async () => {
    const page = new FakePage();
    const takeovers: string[] = [];
    const monitor = new SignInMonitor({
      getPage: () => page,
      getActiveRun: () => runningRun(),
      onTakeover: () => takeovers.push('takeover'),
    });
    monitor.dispose();

    await monitor.checkNow();
    expect(page.calls).toBe(0);
    expect(takeovers).toEqual([]);
  });
});
