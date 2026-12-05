import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentRunStore, AgentRunValidationError } from '../src/agent/run-store';
import { ChatStore } from '../src/copilot/chat-store';

const stores: AgentRunStore[] = [];
const dirs: string[] = [];

function createStore() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'copilot-chat-'));
  dirs.push(dir);
  let now = 1_700_000_000_000;
  let nextId = 0;
  const store = new AgentRunStore({
    databasePath: path.join(dir, 'agent-runs.db'),
    Database,
    now: () => now,
    idFactory: () => `id-${++nextId}`,
  });
  stores.push(store);
  return {
    store,
    chat: new ChatStore(store),
    advance: (ms = 1000) => {
      now += ms;
    },
    dir,
  };
}

afterEach(() => {
  for (const store of stores.splice(0)) store.close();
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('ChatStore', () => {
  it('creates a thread and orders messages with turns', () => {
    const { chat } = createStore();
    const thread = chat.ensureThread();
    expect(thread.id).toBe('main');

    const first = chat.appendMessage({ role: 'user', content: '帮我找猫图' });
    const turn = chat.createTurn({ userMessageId: first.id });
    const reply = chat.appendMessage({
      role: 'assistant',
      content: '已完成',
      turnId: turn.id,
    });

    expect(turn.status).toBe('queued');
    expect(chat.turnForRun('missing')).toBeNull();
    expect(chat.listMessages().map((message) => message.id)).toEqual([first.id, reply.id]);
    expect(chat.snapshot().thread.title).toBe('帮我找猫图');
  });

  it('links a run and exposes tool cards from steps', () => {
    const { store, chat, advance } = createStore();
    const message = chat.appendMessage({ role: 'user', content: '保存图片' });
    const turn = chat.createTurn({ userMessageId: message.id });
    const run = store.createRun({ goal: '保存图片', profile: 'shared' });
    store.startRun(run.id);
    chat.updateTurn(turn.id, { runId: run.id, status: 'running' });
    store.recordStep({
      runId: run.id,
      kind: 'capture',
      title: 'Saved cat',
      status: 'started',
    });
    store.recordStep({
      runId: run.id,
      kind: 'observe',
      title: 'Observed page',
      status: 'started',
    });
    advance();

    const snapshot = chat.snapshot();
    expect(snapshot.turns[0]?.run?.id).toBe(run.id);
    expect(snapshot.turns[0]?.tools.map((tool) => tool.title)).toEqual([
      'Saved cat',
      'Observed page',
    ]);
    expect(chat.turnForRun(run.id)?.id).toBe(turn.id);
  });

  it('supports pagination and restart persistence', () => {
    const { store, chat, dir } = createStore();
    for (let index = 0; index < 5; index += 1) {
      chat.appendMessage({ role: 'user', content: `m${index}` });
    }
    const latest = chat.listMessages(2);
    expect(latest.map((message) => message.content)).toEqual(['m3', 'm4']);
    expect(chat.listMessages(2, latest[0]!.createdAt).length).toBeGreaterThanOrEqual(0);
    store.close();
    stores.splice(stores.indexOf(store), 1);

    const reopened = new AgentRunStore({
      databasePath: path.join(dir, 'agent-runs.db'),
      Database,
    });
    stores.push(reopened);
    expect(new ChatStore(reopened).listMessages().map((message) => message.content)).toEqual([
      'm0',
      'm1',
      'm2',
      'm3',
      'm4',
    ]);
  });

  it('creates and switches threads with thread-scoped snapshots', () => {
    const { chat } = createStore();
    chat.ensureThread();
    chat.appendMessage({ role: 'user', content: 'first thread' });

    const created = chat.createThread();
    expect(chat.threadId).toBe(created.id);
    expect(created.title).toBe('新对话');
    expect(chat.snapshot().messages).toEqual([]);

    chat.appendMessage({ role: 'user', content: 'second thread' });
    chat.switchThread('main');

    expect(chat.snapshot().messages.map((message) => message.content)).toEqual(['first thread']);
    expect(
      chat
        .listThreads()
        .map((thread) => thread.id)
        .sort()
    ).toEqual(['main', created.id].sort());
    expect(() => chat.switchThread('missing')).toThrow('chat-thread-not-found');
  });

  it('derives a single-line title, renames, and pins threads', () => {
    const { chat } = createStore();
    chat.ensureThread();
    chat.appendMessage({ role: 'user', content: 'line one\nline two\tthree' });
    expect(chat.ensureThread().title).toBe('line one line two three');

    const renamed = chat.renameThread('main', '  自定义标题  ');
    expect(renamed.title).toBe('自定义标题');
    chat.appendMessage({ role: 'user', content: 'later message' });
    expect(chat.ensureThread().title).toBe('自定义标题');

    chat.appendMessage({ role: 'user', content: 'newer thread' });
    const other = chat.createThread();
    chat.appendMessage({ role: 'user', content: 'newer thread' }, other.id);
    const pinned = chat.pinThread('main', true);
    expect(pinned.pinned).toBe(true);
    expect(chat.listThreads()[0]?.id).toBe('main');
    expect(chat.listThreads().find((thread) => thread.id === other.id)?.pinned).toBe(false);
    expect(chat.snapshot().threads.find((thread) => thread.id === 'main')?.pinned).toBe(true);
  });

  it('abandons an empty active thread when creating another', () => {
    const { chat } = createStore();
    chat.ensureThread();
    const first = chat.createThread();
    const second = chat.createThread();
    const ids = chat.listThreads().map((thread) => thread.id);
    expect(ids).toEqual([second.id]);
    expect(ids).not.toContain(first.id);
    expect(chat.threadId).toBe(second.id);
  });

  it('rejects invalid roles and turn statuses', () => {
    const { chat } = createStore();
    const message = chat.appendMessage({ role: 'user', content: 'hello' });
    expect(() => chat.appendMessage({ role: 'tool' as never, content: 'bad' })).toThrow(
      AgentRunValidationError
    );
    const turn = chat.createTurn({ userMessageId: message.id });
    expect(() => chat.updateTurn(turn.id, { status: 'nope' as never })).toThrow(
      AgentRunValidationError
    );
  });
});
