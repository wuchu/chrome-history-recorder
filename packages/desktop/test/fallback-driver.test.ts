import { describe, expect, it } from 'vitest';
import { FallbackAgentDriver } from '../src/agent/fallback-driver';
import type { AgentRunDriver } from '../src/agent/run-manager';
import type { AgentRun } from '../src/agent/types';

class StubDriver implements AgentRunDriver {
  calls: string[] = [];
  startError?: Error;
  resumeError?: Error;

  async start(): Promise<void> {
    this.calls.push('start');
    if (this.startError) throw this.startError;
  }

  async pause(): Promise<void> {
    this.calls.push('pause');
  }

  async resume(): Promise<void> {
    this.calls.push('resume');
    if (this.resumeError) throw this.resumeError;
  }

  async stop(): Promise<void> {
    this.calls.push('stop');
  }

  async takeover(): Promise<void> {
    this.calls.push('takeover');
  }
}

const run = { id: 'run-1' } as AgentRun;

describe('FallbackAgentDriver', () => {
  it('uses the primary driver when it starts', async () => {
    const primary = new StubDriver();
    const fallback = new StubDriver();
    const driver = new FallbackAgentDriver({ primary, fallback });

    await driver.start(run);
    await driver.pause(run);
    await driver.resume(run);
    await driver.stop(run);

    expect(primary.calls).toEqual(['start', 'pause', 'resume', 'stop']);
    expect(fallback.calls).toEqual([]);
  });

  it('falls back when the primary cannot start', async () => {
    const primary = new StubDriver();
    primary.startError = new Error('model unavailable');
    const fallback = new StubDriver();
    const fallbacks: string[] = [];
    const driver = new FallbackAgentDriver({
      primary,
      fallback,
      onFallback: (error) => fallbacks.push(String(error)),
    });

    await driver.start(run);
    await driver.pause(run);
    await driver.takeover(run);
    await driver.stop(run);

    expect(primary.calls).toEqual(['start']);
    expect(fallback.calls).toEqual(['start', 'pause', 'takeover', 'stop']);
    expect(fallbacks).toEqual(['Error: model unavailable']);
  });

  it('falls back when resuming the primary fails', async () => {
    const primary = new StubDriver();
    const fallback = new StubDriver();
    const driver = new FallbackAgentDriver({ primary, fallback });

    await driver.start(run);
    primary.resumeError = new Error('provider went away');
    await driver.resume(run);

    expect(primary.calls).toEqual(['start', 'resume']);
    expect(fallback.calls).toEqual(['resume']);
  });

  it('uses pause when the driver has no takeover method', async () => {
    const primary = new StubDriver();
    const fallback = new StubDriver();
    const pauseOnly = {
      start: primary.start.bind(primary),
      pause: primary.pause.bind(primary),
      resume: primary.resume.bind(primary),
      stop: primary.stop.bind(primary),
    } as AgentRunDriver;

    const wrapped = new FallbackAgentDriver({ primary: pauseOnly, fallback });
    await wrapped.start(run);
    await wrapped.takeover(run);

    expect(primary.calls).toEqual(['start', 'pause']);
  });
});
