import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PiAgentHost, type PiAgentHostOptions } from '../src/agent/pi/host';
import { FallbackAgentDriver } from '../src/agent/fallback-driver';
import { AgentTerminalError } from '../src/agent/errors';
import type {
  PiMainToWorker,
  PiToolHandler,
  PiToolManifest,
  PiWorkerToMain,
  PiWorkerTransport,
} from '../src/agent/pi/protocol';
import { AgentRunManager, type AgentRunDriver, type AgentRunEvent } from '../src/agent/run-manager';
import { AgentRunStore } from '../src/agent/run-store';

class FakeTransport implements PiWorkerTransport {
  readonly sent: PiMainToWorker[] = [];
  killed = false;
  failInit = false;
  transportOptions: { env?: Record<string, string>; workerPath?: string; serviceName?: string } =
    {};
  private readonly messageListeners = new Set<(message: PiWorkerToMain) => void>();
  private readonly exitListeners = new Set<(code: number | null) => void>();

  send(message: PiMainToWorker): void {
    this.sent.push(message);

    if (message.type === 'init') {
      const config = message.config;
      if (this.failInit) {
        queueMicrotask(() => {
          this.emit({ type: 'error', runId: config.runId, message: 'model missing' });
        });
        return;
      }
      queueMicrotask(() => {
        this.emit({
          type: 'ready',
          runId: config.runId,
          sessionFile: `/tmp/pi-${config.runId}.jsonl`,
          restored: config.mode === 'resume' && Boolean(config.resumeSessionFile),
          systemPromptPreview: config.systemPrompt,
        });
      });
      return;
    }

    if (message.type === 'pause') {
      queueMicrotask(() => {
        this.emit({ type: 'status', runId: message.runId, status: 'paused' });
      });
      return;
    }

    if (message.type === 'stop') {
      queueMicrotask(() => {
        this.emit({ type: 'status', runId: message.runId, status: 'stopped' });
      });
    }
  }

  onMessage(listener: (message: PiWorkerToMain) => void): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  onExit(listener: (code: number | null) => void): () => void {
    this.exitListeners.add(listener);
    return () => {
      this.exitListeners.delete(listener);
    };
  }

  kill(): void {
    this.killed = true;
  }

  emit(message: PiWorkerToMain): void {
    for (const listener of [...this.messageListeners]) listener(message);
  }

  exit(code: number): void {
    for (const listener of [...this.exitListeners]) listener(code);
  }
}

const stores: AgentRunStore[] = [];
const managers: AgentRunManager[] = [];
const hosts: PiAgentHost[] = [];
const tempDirs: string[] = [];

function setup(
  options: {
    tools?: PiToolManifest[];
    handlers?: Record<string, PiToolHandler>;
    failInit?: boolean;
    toolGuard?: (toolName: string, args: unknown) => void;
    toolApproval?: PiAgentHostOptions['toolApproval'];
    resolveRunConfig?: PiAgentHostOptions['resolveRunConfig'];
  } = {}
) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pi-host-'));
  tempDirs.push(dir);
  let nextId = 0;

  const store = new AgentRunStore({
    databasePath: path.join(dir, 'agent-runs.db'),
    Database,
    idFactory: () => `run-${++nextId}`,
  });
  stores.push(store);

  const events: AgentRunEvent[] = [];
  const manager = new AgentRunManager({
    store,
    onEvent: (event) => events.push(event),
  });
  managers.push(manager);

  const transports: FakeTransport[] = [];
  const errors: string[] = [];
  const texts: string[] = [];
  const host = new PiAgentHost({
    manager,
    createTransport: (transportOptions) => {
      const transport = new FakeTransport();
      transport.transportOptions = transportOptions;
      transport.failInit = options.failInit === true;
      transports.push(transport);
      return transport;
    },
    workerPath: path.join(dir, 'agent-worker.mjs'),
    agentDir: path.join(dir, 'agent'),
    provider: {
      id: 'ollama',
      name: 'Ollama',
      baseUrl: 'http://127.0.0.1:1/v1',
      api: 'openai-completions',
      apiKeyEnv: 'PI_TEST_KEY',
      models: [{ id: 'test-model', input: ['text'] }],
    },
    modelId: 'test-model',
    systemPrompt: 'You are a test capture agent.',
    tools: options.tools,
    toolHandlers: options.handlers,
    ...(options.toolGuard ? { toolGuard: options.toolGuard } : {}),
    ...(options.toolApproval ? { toolApproval: options.toolApproval } : {}),
    ...(options.resolveRunConfig ? { resolveRunConfig: options.resolveRunConfig } : {}),
    onText: (event) => texts.push(event.delta),
    onError: (error, context) => errors.push(`${context}: ${String(error)}`),
    readyTimeoutMs: 1000,
    statusTimeoutMs: 1000,
    toolTimeoutMs: 1000,
  });
  hosts.push(host);
  manager.setDriver(host);

  return { dir, store, manager, host, transports, events, errors, texts };
}

async function flush(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
}

afterEach(() => {
  for (const host of hosts.splice(0)) host.dispose();
  for (const manager of managers.splice(0)) manager.dispose();
  for (const store of stores.splice(0)) {
    try {
      store.close();
    } catch {
      // Ignore double-close.
    }
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('PiAgentHost', () => {
  it('starts Pi, bridges tools, and completes the run', async () => {
    const { manager, transports, events, texts } = setup();
    const run = await manager.start({
      goal: 'save cat videos',
      targetUrl: 'https://example.com',
    });

    expect(transports).toHaveLength(1);
    const transport = transports[0];
    const init = transport.sent[0];
    expect(init.type).toBe('init');
    if (init.type !== 'init') throw new Error('missing init');
    expect(init.config.runId).toBe(run.id);
    expect(init.config.mode).toBe('start');
    expect(init.config.provider.id).toBe('ollama');
    expect(init.config.tools.map((tool) => tool.name)).toContain('report_step');

    const prompt = transport.sent[1];
    expect(prompt.type).toBe('prompt');
    expect(prompt.type === 'prompt' ? prompt.text : '').toContain('save cat videos');
    expect(manager.getRun(run.id)?.piSessionFile).toBe(`/tmp/pi-${run.id}.jsonl`);
    expect(events.some((event) => event.type === 'run-updated')).toBe(true);

    const args = {
      title: 'Observe page',
      kind: 'observe',
      url: 'https://example.com/?token=secret',
    };
    transport.emit({
      type: 'tool-start',
      runId: run.id,
      callId: 'call-1',
      toolName: 'report_step',
      args,
    });
    transport.emit({
      type: 'tool-invoke',
      runId: run.id,
      callId: 'call-1',
      toolName: 'report_step',
      args,
    });
    await flush();

    const toolResult = transport.sent.find((message) => message.type === 'tool-result');
    expect(toolResult).toMatchObject({ type: 'tool-result', callId: 'call-1', ok: true });

    const [step] = manager.listSteps(run.id);
    expect(step.kind).toBe('observe');
    expect(step.title).toBe('Observe page');
    expect(step.status).toBe('started');
    expect(step.url).toBe('https://example.com/?[redacted]');
    expect(JSON.stringify(step.payload)).not.toContain('secret');

    transport.emit({ type: 'text-delta', runId: run.id, delta: 'hello' });
    transport.emit({
      type: 'tool-end',
      runId: run.id,
      callId: 'call-1',
      toolName: 'report_step',
      result: {
        content: [{ type: 'text', text: 'ok' }],
        details: { reason: 'relevant', decision: 'save', confidence: 0.7 },
      },
      isError: false,
      durationMs: 5,
    });
    await flush();

    expect(manager.getRun(run.id)?.status).toBe('running');
    const [updatedStep] = manager.listSteps(run.id);
    expect(updatedStep.status).toBe('completed');
    expect(updatedStep.decision).toBe('save');
    expect(updatedStep.confidence).toBe(0.7);
    expect(updatedStep.reason).toBe('relevant');
    expect(texts).toContain('hello');

    transport.emit({
      type: 'agent-end',
      runId: run.id,
      text: 'done',
      sessionFile: run.piSessionFile,
    });
    await flush();

    const completed = manager.getRun(run.id);
    expect(completed?.status).toBe('completed');
    expect(completed?.terminalReason).toBe('goal-reached');
    expect(transport.killed).toBe(true);
    expect(events.some((event) => event.type === 'run-completed')).toBe(true);
  });

  it('pauses by closing the worker and resumes from the session file', async () => {
    const { manager, transports } = setup();
    const run = await manager.start({ goal: 'goal' });
    const first = transports[0];

    const paused = await manager.pause(run.id);
    expect(paused.status).toBe('paused');
    expect(first.sent.some((message) => message.type === 'pause')).toBe(true);
    expect(first.killed).toBe(true);
    expect(manager.getRun(run.id)?.piSessionFile).toBe(`/tmp/pi-${run.id}.jsonl`);

    const resumed = await manager.resume(run.id);
    expect(resumed.status).toBe('running');
    expect(transports).toHaveLength(2);

    const second = transports[1];
    const init = second.sent[0];
    expect(init.type).toBe('init');
    if (init.type === 'init') {
      expect(init.config.mode).toBe('resume');
      expect(init.config.resumeSessionFile).toBe(`/tmp/pi-${run.id}.jsonl`);
    }
    const prompt = second.sent.find((message) => message.type === 'prompt');
    expect(prompt?.type === 'prompt' ? prompt.text : '').toContain('resumed');
    expect(first.killed).toBe(true);
  });

  it('takes over like pause and resumes after the user', async () => {
    const { manager, transports } = setup();
    const run = await manager.start({ goal: 'goal' });
    const first = transports[0];

    const waiting = await manager.requestTakeover(run.id, 'sign-in-required');
    expect(waiting.status).toBe('waiting_for_user');
    expect(first.sent.some((message) => message.type === 'pause')).toBe(true);
    expect(first.killed).toBe(true);

    const resumed = await manager.resume(run.id);
    expect(resumed.status).toBe('running');
    expect(transports).toHaveLength(2);
  });

  it('marks a tool step failed when no handler exists', async () => {
    const { manager, transports } = setup({
      tools: [
        {
          name: 'mystery',
          label: 'Mystery',
          description: 'A tool without a host handler.',
          parameters: { type: 'object' },
          kind: 'system',
        },
      ],
    });
    const run = await manager.start({ goal: 'goal' });
    const transport = transports[0];

    transport.emit({
      type: 'tool-start',
      runId: run.id,
      callId: 'call-x',
      toolName: 'mystery',
      args: {},
    });
    transport.emit({
      type: 'tool-invoke',
      runId: run.id,
      callId: 'call-x',
      toolName: 'mystery',
      args: {},
    });
    await flush();

    const result = transport.sent.find((message) => message.type === 'tool-result');
    expect(result).toMatchObject({ type: 'tool-result', callId: 'call-x', ok: false });

    transport.emit({
      type: 'tool-end',
      runId: run.id,
      callId: 'call-x',
      toolName: 'mystery',
      result: { content: [{ type: 'text', text: 'failed' }] },
      isError: true,
    });
    await flush();

    const [step] = manager.listSteps(run.id);
    expect(step.status).toBe('failed');
    expect(step.reason).toBe('No handler for tool mystery');
  });

  it('fails the run when the worker exits unexpectedly', async () => {
    const { manager, transports } = setup();
    const run = await manager.start({ goal: 'goal' });

    transports[0].exit(1);
    await flush();

    const failed = manager.getRun(run.id);
    expect(failed?.status).toBe('failed');
    expect(failed?.lastError).toBe('Pi worker exited (1)');
  });

  it('fails the run on a worker error message', async () => {
    const { manager, transports } = setup();
    const run = await manager.start({ goal: 'goal' });

    transports[0].emit({
      type: 'error',
      runId: run.id,
      message: 'model exploded',
    });
    await flush();

    const failed = manager.getRun(run.id);
    expect(failed?.status).toBe('failed');
    expect(failed?.lastError).toBe('model exploded');
  });

  it('leaves initialization failures to the fallback driver', async () => {
    const { manager, host, transports } = setup({ failInit: true });
    let fallbackStarts = 0;
    const fallback: AgentRunDriver = {
      async start(run) {
        fallbackStarts += 1;
        manager.complete(run.id, 'fallback');
      },
      async pause() {},
      async resume() {},
      async stop() {},
    };
    manager.setDriver(new FallbackAgentDriver({ primary: host, fallback }));

    const run = await manager.start({ goal: 'goal' });

    expect(fallbackStarts).toBe(1);
    expect(manager.getRun(run.id)?.status).toBe('completed');
    expect(transports[0]?.killed).toBe(true);
  });

  it('rejects tools blocked by the guard', async () => {
    const { manager, transports } = setup({
      toolGuard: (toolName) => {
        if (toolName === 'report_step') throw new Error('blocked by policy');
      },
    });
    const run = await manager.start({ goal: 'goal' });
    const transport = transports[0];
    const args = { title: 'blocked' };

    transport.emit({
      type: 'tool-start',
      runId: run.id,
      callId: 'guard-1',
      toolName: 'report_step',
      args,
    });
    transport.emit({
      type: 'tool-invoke',
      runId: run.id,
      callId: 'guard-1',
      toolName: 'report_step',
      args,
    });
    await flush();

    const result = transport.sent.find((message) => message.type === 'tool-result');
    expect(result).toMatchObject({ ok: false, error: 'blocked by policy' });

    transport.emit({
      type: 'tool-end',
      runId: run.id,
      callId: 'guard-1',
      toolName: 'report_step',
      result: { content: [{ type: 'text', text: 'blocked' }] },
      isError: true,
    });
    await flush();

    expect(manager.listSteps(run.id)[0]?.status).toBe('failed');
    expect(manager.listSteps(run.id)[0]?.reason).toBe('blocked by policy');
  });

  it('applies per-run prompt, model, provider, env, tools, and agent dir overrides', async () => {
    const workspaceTool: PiToolManifest = {
      name: 'read_file',
      label: 'Read file',
      description: 'Read a workspace file.',
      parameters: { type: 'object' },
      kind: 'system',
    };
    const { dir, manager, transports } = setup({
      resolveRunConfig: (run) =>
        run.metadata?.origin === 'copilot'
          ? {
              systemPrompt: 'copilot prompt',
              modelId: 'chat-model',
              agentDirSuffix: 'copilot',
              provider: {
                id: 'chat-provider',
                name: 'Chat Provider',
                baseUrl: 'https://chat.example.com/v1',
                api: 'openai-completions',
                apiKeyEnv: 'PI_PROVIDER_API_KEY',
                models: [{ id: 'chat-model' }],
              },
              env: { PI_PROVIDER_API_KEY: 'secret', PI_EXTRA: '1' },
              tools: [workspaceTool],
            }
          : {},
    });
    const run = await manager.start({
      goal: 'summarize the page',
      metadata: { origin: 'copilot' },
    });

    const transport = transports[0];
    const init = transport.sent[0];
    expect(init.type).toBe('init');
    if (init.type !== 'init') throw new Error('missing init');
    expect(init.config.systemPrompt).toBe('copilot prompt');
    expect(init.config.modelId).toBe('chat-model');
    expect(init.config.provider.id).toBe('chat-provider');
    expect(init.config.tools.map((tool) => tool.name)).toEqual(['read_file']);
    expect(init.config.agentDir).toBe(path.join(dir, 'agent', 'copilot'));
    expect(transport.transportOptions.env).toMatchObject({
      PI_PROVIDER_API_KEY: 'secret',
      PI_EXTRA: '1',
      PI_CODING_AGENT_DIR: path.join(dir, 'agent', 'copilot'),
    });
    expect(run.metadata?.origin).toBe('copilot');
  });

  it('keeps capture runs on the host provider and tools', async () => {
    const { manager, transports } = setup({
      resolveRunConfig: (run) =>
        run.metadata?.origin === 'copilot'
          ? { provider: { id: 'chat-provider' } as never, tools: [] }
          : {},
    });
    await manager.start({ goal: 'capture' });

    const init = transports[0].sent[0];
    expect(init.type).toBe('init');
    if (init.type !== 'init') throw new Error('missing init');
    expect(init.config.provider.id).toBe('ollama');
    expect(init.config.modelId).toBe('test-model');
    expect(init.config.tools.map((tool) => tool.name)).toContain('report_step');
  });

  it('rejects a tool that is not declared for the run', async () => {
    const { manager, transports } = setup({
      handlers: {
        read_file: async () => ({ content: [{ type: 'text', text: 'data' }] }),
      },
      resolveRunConfig: () => ({
        tools: [
          {
            name: 'read_file',
            label: 'Read file',
            description: 'Read a workspace file.',
            parameters: { type: 'object' },
            kind: 'system',
          },
        ],
      }),
    });
    const run = await manager.start({ goal: 'goal' });
    const transport = transports[0];

    transport.emit({
      type: 'tool-invoke',
      runId: run.id,
      callId: 'undeclared-1',
      toolName: 'report_step',
      args: {},
    });
    await flush();

    const result = transport.sent.find((message) => message.type === 'tool-result');
    expect(result).toMatchObject({
      type: 'tool-result',
      callId: 'undeclared-1',
      ok: false,
      error: 'Tool report_step is not available for this run',
    });
  });

  it('runs an approved tool call', async () => {
    let approvals = 0;
    let handled = 0;
    const { manager, transports } = setup({
      handlers: {
        report_step: async () => {
          handled += 1;
          return { content: [{ type: 'text', text: 'ok' }] };
        },
      },
      toolApproval: async () => {
        approvals += 1;
        return { allow: true };
      },
    });
    const run = await manager.start({ goal: 'goal' });
    const transport = transports[0];
    const args = { title: 'approved' };
    transport.emit({
      type: 'tool-start',
      runId: run.id,
      callId: 'approve-1',
      toolName: 'report_step',
      args,
    });
    transport.emit({
      type: 'tool-invoke',
      runId: run.id,
      callId: 'approve-1',
      toolName: 'report_step',
      args,
    });
    await flush();

    expect(approvals).toBe(1);
    expect(handled).toBe(1);
    expect(transport.sent.find((message) => message.type === 'tool-result')).toMatchObject({
      ok: true,
      callId: 'approve-1',
    });
  });

  it('denies a tool call and reports the denial to the agent', async () => {
    let handled = 0;
    const { manager, transports } = setup({
      handlers: {
        report_step: async () => {
          handled += 1;
          return { content: [{ type: 'text', text: 'should not run' }] };
        },
      },
      toolApproval: async () => ({ allow: false, reason: '用户拒绝执行该工具' }),
    });
    const run = await manager.start({ goal: 'goal' });
    const transport = transports[0];
    transport.emit({
      type: 'tool-start',
      runId: run.id,
      callId: 'deny-1',
      toolName: 'report_step',
      args: { title: 'denied' },
    });
    transport.emit({
      type: 'tool-invoke',
      runId: run.id,
      callId: 'deny-1',
      toolName: 'report_step',
      args: { title: 'denied' },
    });
    await flush();

    expect(handled).toBe(0);
    expect(transport.sent.find((message) => message.type === 'tool-result')).toMatchObject({
      ok: false,
      callId: 'deny-1',
      error: '用户拒绝执行该工具',
    });

    transport.emit({
      type: 'tool-end',
      runId: run.id,
      callId: 'deny-1',
      toolName: 'report_step',
      result: { content: [{ type: 'text', text: 'denied' }] },
      isError: true,
    });
    await flush();

    const [step] = manager.listSteps(run.id);
    expect(step.status).toBe('failed');
    expect(step.reason).toBe('用户拒绝执行该工具');
  });

  it('fails the run on a terminal tool error', async () => {
    const { manager, transports } = setup({
      handlers: {
        report_step: async () => {
          throw new AgentTerminalError('page-failure-limit', 'page failed repeatedly');
        },
      },
    });
    const run = await manager.start({ goal: 'goal' });
    const transport = transports[0];
    const args = { title: 'terminal' };

    transport.emit({
      type: 'tool-start',
      runId: run.id,
      callId: 'terminal-1',
      toolName: 'report_step',
      args,
    });
    transport.emit({
      type: 'tool-invoke',
      runId: run.id,
      callId: 'terminal-1',
      toolName: 'report_step',
      args,
    });
    await flush();

    const failed = manager.getRun(run.id);
    expect(failed?.status).toBe('failed');
    expect(failed?.lastError).toBe('page failed repeatedly');
    expect(
      manager
        .listSteps(run.id)
        .some(
          (step) =>
            step.kind === 'system' &&
            step.status === 'failed' &&
            step.reason === 'page failed repeatedly'
        )
    ).toBe(true);
    expect(transport.killed).toBe(true);
  });
});
