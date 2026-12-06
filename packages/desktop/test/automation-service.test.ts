import { describe, expect, it, vi } from 'vitest';
import { AutomationService } from '../src/automation/service';
import type { AgentProviderSettings } from '../src/agent/providers/config';
import type { AutomationTask } from '../src/automation/types';

const task: AutomationTask = {
  id: 'task-1',
  threadId: 'thread-1',
  name: '每日摘要',
  prompt: '总结最近的媒体',
  providerId: 'p1',
  modelId: 'm1',
  triggers: [{ kind: 'interval', minutes: 60 }],
  enabled: true,
  toolPolicy: 'workspace-readonly',
  seedKey: null,
  createdAt: 1,
  updatedAt: 1,
  nextRunAt: 2,
};

const settings: AgentProviderSettings = {
  version: 2,
  providers: [],
  activeProviderId: 'p1',
  personality: { presetId: 'assistant', instructions: null },
  workingDir: null,
  extraInstructions: null,
};

function setup(checkProvider: () => string | null = () => null) {
  let current: AutomationTask | null = task;
  const store = {
    get: vi.fn(() => current),
    list: vi.fn(() => (current ? [current] : [])),
    advanceNextRun: vi.fn(),
  };
  const chat = {
    turnForRun: vi.fn(() => null),
    appendMessage: vi.fn(),
    listTurns: vi.fn((): Record<string, unknown>[] => []),
    listMessages: vi.fn((): Record<string, unknown>[] => []),
  };
  const manager = {
    getBlockingRun: vi.fn((): { id: string } | null => null),
  };
  const copilot = {
    sendMessageToThread: vi.fn(async () => ({ id: 'turn-1' })),
  };
  const onChanged = vi.fn();
  const service = new AutomationService({
    store: store as never,
    chat: chat as never,
    manager: manager as never,
    copilot: copilot as never,
    getSettings: () => settings,
    checkProvider,
    onChanged,
    now: () => 1000,
  });
  return {
    service,
    store,
    chat,
    manager,
    copilot,
    onChanged,
    setTask: (next: AutomationTask | null) => {
      current = next;
    },
  };
}

describe('AutomationService', () => {
  it('starts a manual run without moving the schedule', async () => {
    const { service, store, copilot, onChanged } = setup();

    const outcome = await service.run('task-1', 'manual');

    expect(outcome).toMatchObject({
      ok: true,
      reason: 'ok',
      threadId: 'thread-1',
      turnId: 'turn-1',
    });
    expect(copilot.sendMessageToThread).toHaveBeenCalledWith(
      'thread-1',
      expect.stringContaining('[Automation task: 每日摘要]'),
      expect.objectContaining({ origin: 'automation', taskId: 'task-1', trigger: 'manual' })
    );
    expect(store.advanceNextRun).not.toHaveBeenCalled();
    expect(onChanged).toHaveBeenCalled();
  });

  it('reports missing, disabled, busy, already-running, and provider-unavailable', async () => {
    const missing = setup();
    missing.setTask(null);
    await expect(missing.service.run('task-1', 'manual')).resolves.toMatchObject({
      reason: 'not-found',
    });

    const disabled = setup();
    disabled.setTask({ ...task, enabled: false });
    await expect(disabled.service.run('task-1', 'manual')).resolves.toMatchObject({
      reason: 'disabled',
    });

    const busy = setup();
    busy.manager.getBlockingRun.mockReturnValue({ id: 'run-1' });
    busy.chat.turnForRun.mockReturnValue({ threadId: 'other-thread' });
    await expect(busy.service.run('task-1', 'manual')).resolves.toMatchObject({ reason: 'busy' });

    const running = setup();
    running.manager.getBlockingRun.mockReturnValue({ id: 'run-1' });
    running.chat.turnForRun.mockReturnValue({ threadId: 'thread-1' });
    await expect(running.service.run('task-1', 'manual')).resolves.toMatchObject({
      reason: 'already-running',
    });

    const unavailable = setup(() => '缺少 API Key');
    await expect(unavailable.service.run('task-1', 'manual')).resolves.toMatchObject({
      reason: 'provider-unavailable',
      error: '缺少 API Key',
    });
  });

  it('lists tasks with derived provider, model, and last run', () => {
    const { service } = setup();

    const views = service.listViews();
    expect(views[0]).toMatchObject({
      id: 'task-1',
      providerName: 'p1',
      modelName: 'm1',
      lastRun: null,
    });
  });

  it('surfaces a recorded skip that is newer than the last turn', () => {
    const { service, chat } = setup();
    chat.listTurns.mockReturnValue([{ status: 'completed', createdAt: 100, endedAt: 200 }]);
    chat.listMessages.mockReturnValue([
      { role: 'system', content: '自动任务「每日摘要」已跳过：已停用', createdAt: 300 },
    ]);

    expect(service.listViews()[0]?.lastRun).toEqual({ status: 'skipped', at: 300 });
  });
});
