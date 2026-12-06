import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentRunManager, type AgentRunDriver, type AgentRunEvent } from '../src/agent/run-manager';
import { AgentRunStore } from '../src/agent/run-store';
import { ChatStore } from '../src/copilot/chat-store';
import { CopilotManager } from '../src/copilot/copilot-manager';

const stores: AgentRunStore[] = [];
const dirs: string[] = [];

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'copilot-manager-'));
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
  const events: AgentRunEvent[] = [];
  const manager = new AgentRunManager({
    store,
    driver,
    onEvent: (event) => {
      events.push(event);
      holder.copilot?.handleRunEvent(event);
    },
    scheduler: { setTimeout: () => 1, clearTimeout: () => undefined },
  });
  const copilot = new CopilotManager({
    chat: new ChatStore(store),
    manager,
    prepareRun: async () => ({ targetUrl: 'https://example.com/', profile: 'shared' }),
  });
  holder.copilot = copilot;
  return { store, manager, copilot, events };
}

afterEach(() => {
  for (const store of stores.splice(0)) store.close();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('CopilotManager', () => {
  it('starts a run from a chat message and completes the turn', async () => {
    const { manager, copilot } = setup();
    const turn = await copilot.sendMessage('保存猫图');
    let snapshot = copilot.snapshot();
    expect(turn.status).toBe('running');
    expect(turn.runId).toBeTruthy();
    expect(snapshot.messages[0]?.content).toBe('保存猫图');
    expect(snapshot.turns[0]?.status).toBe('running');

    const run = manager.getActiveRun();
    expect(run).not.toBeNull();
    expect(run?.metadata).toMatchObject({ turnId: turn.id, origin: 'copilot' });
    manager.complete(run!.id, 'goal-reached');
    snapshot = copilot.snapshot();
    expect(snapshot.turns[0]?.status).toBe('completed');
    expect(snapshot.messages.at(-1)?.role).toBe('assistant');
    expect(snapshot.messages.at(-1)?.content).toBe('已完成。');
  });

  it('queues a message while blocked and starts it after completion', async () => {
    const { manager, copilot } = setup();
    const first = await copilot.sendMessage('第一件事');
    const second = await copilot.sendMessage('第二件事');
    expect(second.status).toBe('queued');
    expect(copilot.queuedCount()).toBe(1);

    manager.complete(first.runId!, 'goal-reached');
    await new Promise((resolve) => setTimeout(resolve, 0));
    const snapshot = copilot.snapshot();
    const queued = snapshot.turns.find((turn) => turn.userMessageId === second.userMessageId);
    expect(queued?.status).toBe('running');
    expect(copilot.queuedCount()).toBe(0);
  });

  it('interrupts the active run and starts the new message', async () => {
    const { manager, copilot } = setup();
    const first = await copilot.sendMessage('旧目标');
    const second = await copilot.sendMessage('新目标', { interrupt: true });
    const snapshot = copilot.snapshot();
    const oldTurn = snapshot.turns.find((turn) => turn.id === first.id);
    const newTurn = snapshot.turns.find((turn) => turn.id === second.id);
    expect(oldTurn?.status).toBe('stopped');
    expect(newTurn?.status).toBe('running');
    expect(manager.getActiveRun()?.id).toBe(newTurn?.runId);
  });

  it('uses the Pi final text when available', async () => {
    const { manager, copilot } = setup();
    const turn = await copilot.sendMessage('解释一下');
    copilot.handleAssistantText(turn.runId!, '这是最终回答');
    manager.complete(turn.runId!, 'goal-reached');
    expect(copilot.snapshot().messages.at(-1)?.content).toBe('这是最终回答');
  });

  it('marks stale running turns interrupted on recovery', () => {
    const { store, copilot } = setup();
    const chat = new ChatStore(store);
    const message = chat.appendMessage({ role: 'user', content: 'stale' });
    const turn = chat.createTurn({ userMessageId: message.id, status: 'running' });
    copilot.recoverInterrupted();
    const recovered = copilot.snapshot().turns.find((entry) => entry.id === turn.id);
    expect(recovered?.status).toBe('interrupted');
  });

  it('starts new messages when only an interrupted run remains', async () => {
    const { store, manager, copilot } = setup();
    const first = await copilot.sendMessage('第一次');
    expect(first.status).toBe('running');

    expect(store.recoverInterruptedRuns()).toBe(1);
    expect(manager.getBlockingRun()).toBeNull();

    const second = await copilot.sendMessage('第二次');
    expect(second.status).toBe('running');
    expect(second.runId).toBeTruthy();
    expect(copilot.queuedCount()).toBe(0);
  });
});
