import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentRunStore } from '../src/agent/run-store';
import { ChatStore } from '../src/copilot/chat-store';
import { PiChatService } from '../src/copilot/chat-service';
import type {
  PiMainToWorker,
  PiProviderConfig,
  PiWorkerToMain,
  PiWorkerTransport,
  PiWorkerTransportOptions,
} from '../src/agent/pi/protocol';

const dirs: string[] = [];
const stores: AgentRunStore[] = [];

function createContext(mode: 'ok' | 'error' | 'hang' = 'ok') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pi-chat-'));
  dirs.push(dir);
  const store = new AgentRunStore({
    databasePath: path.join(dir, 'agent-runs.db'),
    Database,
  });
  stores.push(store);
  const chat = new ChatStore(store);
  const provider: PiProviderConfig = {
    id: 'ollama',
    name: 'Ollama',
    baseUrl: 'http://localhost:11434/v1',
    api: 'openai-completions',
    apiKeyEnv: 'PI_TEST_KEY',
    models: [{ id: 'mock', name: 'Mock', input: ['text'] }],
  };
  const sent: PiMainToWorker[] = [];
  const listeners = new Set<(message: PiWorkerToMain) => void>();
  const transport: PiWorkerTransport = {
    send: (message) => {
      sent.push(message);
      if (message.type === 'init') {
        setTimeout(() => {
          for (const listener of listeners) {
            listener({
              type: 'ready',
              runId: message.config.runId,
              sessionFile: null,
              restored: false,
              systemPromptPreview: 'chat',
            } satisfies PiWorkerToMain);
          }
        }, 0);
      }
      if (message.type === 'prompt' && mode !== 'hang') {
        setTimeout(() => {
          for (const listener of listeners) {
            if (mode === 'error') {
              listener({
                type: 'error',
                runId: message.runId,
                message: 'provider-error',
              } satisfies PiWorkerToMain);
            } else {
              listener({
                type: 'agent-end',
                runId: message.runId,
                text: '你好呀',
                sessionFile: null,
              } satisfies PiWorkerToMain);
            }
          }
        }, 0);
      }
    },
    onMessage: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onExit: () => () => undefined,
    kill: () => undefined,
  };
  const service = new PiChatService({
    chat,
    createTransport: (_options: PiWorkerTransportOptions) => transport,
    workerPath: '/unused/agent-worker.mjs',
    agentDir: dir,
    provider,
    modelId: 'mock',
  });
  return { store, chat, service, sent };
}

afterEach(() => {
  for (const store of stores.splice(0)) store.close();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('PiChatService', () => {
  it('runs a tools-disabled chat turn without creating an agent run', async () => {
    const { store, chat, service, sent } = createContext();
    const turn = await service.send('你好');
    const snapshot = chat.snapshot();
    expect(turn.status).toBe('answered');
    expect(store.listRuns({ limit: 10 })).toHaveLength(0);
    expect(snapshot.messages.map((message) => message.content)).toEqual(['你好', '你好呀']);
    expect(snapshot.turns[0]?.run).toBeNull();
    const init = sent.find((message) => message.type === 'init');
    expect(init?.type).toBe('init');
    if (init?.type === 'init') {
      expect(init.config.tools).toEqual([]);
      expect(init.config.systemPrompt).toContain('conversation only');
    }
  });

  it('records a failed turn when the model errors', async () => {
    const { chat, service } = createContext('error');
    await expect(service.send('测试')).rejects.toThrow(/provider-error/);
    const snapshot = chat.snapshot();
    expect(snapshot.turns[0]?.status).toBe('failed');
    expect(snapshot.messages.at(-1)?.content).toContain('对话失败');
  });

  it('cancels an in-flight response and marks the turn stopped', async () => {
    const { chat, service } = createContext('hang');
    const pending = service.send('讲个很长的故事');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(service.isBusy()).toBe(true);
    expect(service.cancel()).toBe(true);
    const turn = await pending;
    expect(turn.status).toBe('stopped');
    expect(chat.snapshot().messages.at(-1)?.content).toContain('已停止');
  });

  it('rejects concurrent sends', async () => {
    const { service } = createContext();
    const first = service.send('一');
    await expect(service.send('二')).rejects.toThrow(/chat-busy/);
    await first;
  });
});
