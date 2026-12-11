import type { AgentRunDriver } from './run-manager';
import type { AgentRun } from './types';

interface FallbackAgentDriverOptions {
  primary: AgentRunDriver;
  fallback: AgentRunDriver;
  onFallback?: (error: unknown, run: AgentRun) => void;
}

/**
 * Uses the model-backed driver when it starts successfully. If startup fails
 * (model unavailable, provider unreachable, worker init error), the deterministic
 * rule-based driver runs instead.
 */
export class FallbackAgentDriver implements AgentRunDriver {
  private readonly primary: AgentRunDriver;
  private readonly fallback: AgentRunDriver;
  private readonly onFallback?: (error: unknown, run: AgentRun) => void;
  private readonly active = new Map<string, AgentRunDriver>();

  constructor(options: FallbackAgentDriverOptions) {
    this.primary = options.primary;
    this.fallback = options.fallback;
    this.onFallback = options.onFallback;
  }

  async start(run: AgentRun): Promise<void> {
    const chatOnly = run.metadata?.origin === 'copilot';
    try {
      await this.primary.start(run);
      this.active.set(run.id, this.primary);
    } catch (error) {
      if (chatOnly) throw error;
      try {
        this.onFallback?.(error, run);
      } catch (notifyError) {
        // Logging must not block the fallback.
        console.warn('[agent:fallback] onFallback notifier threw', notifyError);
      }
      this.active.set(run.id, this.fallback);
      await this.fallback.start(run);
    }
  }

  async pause(run: AgentRun): Promise<void> {
    await this.driverFor(run).pause(run);
  }

  async resume(run: AgentRun): Promise<void> {
    const driver = this.driverFor(run);
    try {
      await driver.resume(run);
    } catch (error) {
      if (driver !== this.primary || run.metadata?.origin === 'copilot') throw error;
      try {
        this.onFallback?.(error, run);
      } catch (notifyError) {
        // Logging must not block the fallback.
        console.warn('[agent:fallback] onFallback notifier threw', notifyError);
      }
      this.active.set(run.id, this.fallback);
      await this.fallback.resume(run);
    }
  }

  async stop(run: AgentRun): Promise<void> {
    try {
      await this.driverFor(run).stop(run);
    } finally {
      this.active.delete(run.id);
    }
  }

  async takeover(run: AgentRun): Promise<void> {
    const driver = this.driverFor(run);
    if (driver.takeover) {
      await driver.takeover(run);
    } else {
      await driver.pause(run);
    }
  }

  private driverFor(run: AgentRun): AgentRunDriver {
    return this.active.get(run.id) ?? this.primary;
  }
}
