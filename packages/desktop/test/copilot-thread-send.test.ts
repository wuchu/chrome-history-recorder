import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentRunManager, type AgentRunDriver } from '../src/agent/run-manager';
import { AgentRunStore } from '../src/agent/run-store';
import { ChatStore } from '../src/copilot/chat-store';
import { CopilotManager } from '../src/copilot/copilot-manager';

const stores: AgentRunStore[] = [];
const dirs: string[] = [];

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'copilot-thread-send-'));
  dirs.push(dir);
  const store = new AgentRunStore({
    databasePath: path.join(dir, 'agent-runs.db'),
    Database,
  });
  stores.push(store);
  const driver: AgentRunDriver = {
    start: () => undefined,
    pause: () => undefined,
    resume: () => undefined,
    stop: () => undefined,
  };
  const holder: { copilot?: CopilotManager } = {};
  const manager = new AgentRunManager({
    store,
    driver,
    onEvent: (event) => holder.copilot?.handleRunEvent(event),
    scheduler: { setTimeout: () => 1, clearTimeout: () => undefined },
  });
  const chat = new ChatStore(store);
  const copilot = new CopilotManager({
    chat,
    manager,
    prepareRun: async () => ({ targetUrl: 'https://example.com/', profile: 'shared' }),
  });
  holder.copilot = copilot;
  return { manager, copilot, chat };
}

afterEach(() => {
  for (const store of stores.splice(0)) store.close();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('CopilotManager.sendMessageToThread', () => {
  it('appends to the target thread without switching the active thread', async () => {
    const { manager, copilot, chat } = setup();
    chat.ensureThread();
    chat.appendMessage({ role: 'user', content: 'main 会话' });
    const taskThread = chat.createThread('自动任务');
    chat.switchThread('main');

    const turn = await copilot.sendMessageToThread(taskThread.id, '自动化目标', {
      origin: 'automation',
      taskId: 'task-1',
    });

    expect(chat.threadId).toBe('main');
    expect(chat.listMessages(10, null, taskThread.id).map((message) => message.content)).toEqual([
      '自动化目标',
    ]);
    expect(chat.listMessages().map((message) => message.content)).toEqual(['main 会话']);
    const run = manager.getActiveRun();
    expect(run?.metadata).toMatchObject({
      origin: 'automation',
      taskId: 'task-1',
      chatThreadId: taskThread.id,
      turnId: turn.id,
    });
  });

  it('records the automation origin over the default copilot origin', async () => {
    const { manager, copilot, chat } = setup();
    chat.ensureThread();
    const thread = chat.createThread('任务线程');

    await copilot.sendMessageToThread(thread.id, '目标', { origin: 'automation', taskId: 't-9' });

    expect(manager.getActiveRun()?.metadata?.origin).toBe('automation');
  });

  it('rejects sending to a thread that does not exist', async () => {
    const { copilot } = setup();
    await expect(
      copilot.sendMessageToThread('missing', 'hello', { origin: 'automation' })
    ).rejects.toThrow('chat-thread-not-found');
  });
});
