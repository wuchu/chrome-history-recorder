import type { IpcMainInvokeEvent } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { createAutomationIpcHandlers } from '../src/automation/ipc';
import type { AutomationService } from '../src/automation/service';
import {
  AutomationTaskProtectedError,
  type AutomationTaskStore,
} from '../src/automation/task-store';
import type { AutomationTaskInput, AutomationTaskView } from '../src/automation/types';

const event = {} as IpcMainInvokeEvent;

function view(overrides: Partial<AutomationTaskView> = {}): AutomationTaskView {
  return {
    id: 't1',
    threadId: 'th1',
    name: '每日摘要',
    prompt: '总结今天的媒体',
    providerId: 'p1',
    modelId: 'm1',
    triggers: [{ kind: 'interval', minutes: 60 }],
    enabled: true,
    toolPolicy: 'workspace-readonly',
    seedKey: null,
    createdAt: 1,
    updatedAt: 1,
    nextRunAt: null,
    providerName: 'Provider',
    modelName: 'Model',
    lastRun: null,
    ...overrides,
  };
}

function setup(
  options: {
    trusted?: boolean;
    store?: AutomationTaskStore | null;
    service?: AutomationService | null;
  } = {}
) {
  const store = {
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const service = { listViews: vi.fn(), run: vi.fn() };
  const broadcast = vi.fn();
  const trusted = options.trusted ?? true;
  const handlers = createAutomationIpcHandlers({
    getStore: () => (options.store === undefined ? (store as never) : options.store),
    getService: () =>
      options.service === undefined ? (service as unknown as AutomationService) : options.service,
    isTrusted: () => trusted,
    broadcast,
  });
  return { store, service, broadcast, handlers };
}

const input: AutomationTaskInput = {
  name: '每日摘要',
  prompt: '总结今天的媒体',
  providerId: 'p1',
  modelId: 'm1',
  triggers: [{ kind: 'interval', minutes: 60 }],
};

describe('automation IPC handlers', () => {
  it('lists task views for trusted callers only', () => {
    const { handlers, service, broadcast } = setup();
    service.listViews.mockReturnValue([view()]);
    expect(handlers.list(event)).toEqual({ ok: true, tasks: [view()] });
    expect(broadcast).not.toHaveBeenCalled();

    const untrusted = setup({ trusted: false });
    expect(untrusted.handlers.list(event)).toEqual({ ok: false, error: 'untrusted' });
    expect(untrusted.service.listViews).not.toHaveBeenCalled();

    const unavailable = setup({ service: null });
    expect(unavailable.handlers.list(event)).toEqual({
      ok: false,
      error: 'automation-unavailable',
    });
  });

  it('creates a task, returns the refreshed view, and broadcasts', () => {
    const { handlers, store, service, broadcast } = setup();
    const created = view();
    store.create.mockReturnValue({ id: created.id });
    service.listViews.mockReturnValue([created]);

    expect(handlers.create(event, input)).toEqual({ ok: true, task: created, tasks: [created] });
    expect(store.create).toHaveBeenCalledWith(input);
    expect(broadcast).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid create input and reports store errors without broadcasting', () => {
    const { handlers, store, broadcast } = setup();
    expect(handlers.create(event, null)).toEqual({ ok: false, error: 'invalid-input' });
    expect(handlers.create(event, [])).toEqual({ ok: false, error: 'invalid-input' });
    expect(store.create).not.toHaveBeenCalled();

    store.create.mockImplementation(() => {
      throw new Error('name required');
    });
    expect(handlers.create(event, input)).toEqual({ ok: false, error: 'Error: name required' });
    expect(broadcast).not.toHaveBeenCalled();

    const unavailable = setup({ store: null });
    expect(unavailable.handlers.create(event, input)).toEqual({
      ok: false,
      error: 'automation-unavailable',
    });
  });

  it('updates a task and validates id and patch', () => {
    const { handlers, store, service, broadcast } = setup();
    const updated = view({ name: '改名' });
    store.update.mockReturnValue({ id: updated.id });
    service.listViews.mockReturnValue([updated]);

    expect(handlers.update(event, { id: 't1', patch: { name: '改名' } })).toEqual({
      ok: true,
      task: updated,
      tasks: [updated],
    });
    expect(store.update).toHaveBeenCalledWith('t1', { name: '改名' });
    expect(broadcast).toHaveBeenCalledTimes(1);

    expect(handlers.update(event, { id: '', patch: {} })).toEqual({
      ok: false,
      error: 'invalid-id',
    });
    expect(handlers.update(event, { id: 't1', patch: [] })).toEqual({
      ok: false,
      error: 'invalid-input',
    });
    expect(broadcast).toHaveBeenCalledTimes(1);
  });

  it('ignores renderer-supplied seed identity on create', () => {
    const { handlers, store, service } = setup();
    store.create.mockReturnValue({ id: 't1' });
    service.listViews.mockReturnValue([view()]);

    handlers.create(event, { ...input, seedKey: 'classify' });

    expect(store.create).toHaveBeenCalledWith(input);
  });

  it('reports protected deletion without broadcasting', () => {
    const { handlers, store, service, broadcast } = setup();
    const protectedView = view({ seedKey: 'classify' });
    store.delete.mockImplementation(() => {
      throw new AutomationTaskProtectedError('t1');
    });
    service.listViews.mockReturnValue([protectedView]);

    expect(handlers.delete(event, { id: 't1' })).toEqual({
      ok: false,
      error: 'protected',
      tasks: [protectedView],
    });
    expect(broadcast).not.toHaveBeenCalled();
  });

  it('deletes a task and keeps broadcasting on not-found', () => {
    const { handlers, store, service, broadcast } = setup();
    store.delete.mockReturnValue(true);
    service.listViews.mockReturnValue([]);
    expect(handlers.delete(event, { id: 't1' })).toEqual({ ok: true, tasks: [] });
    expect(broadcast).toHaveBeenCalledTimes(1);

    store.delete.mockReturnValue(false);
    expect(handlers.delete(event, { id: 'missing' })).toEqual({
      ok: false,
      error: 'not-found',
      tasks: [],
    });
    expect(broadcast).toHaveBeenCalledTimes(2);

    expect(handlers.delete(event, {})).toEqual({ ok: false, error: 'invalid-id' });
    expect(broadcast).toHaveBeenCalledTimes(2);
  });

  it('runs a task manually and forwards the outcome', async () => {
    const { handlers, service, broadcast } = setup();
    service.run.mockResolvedValue({ ok: true, reason: 'ok', threadId: 'th1', turnId: 'tu1' });

    expect(await handlers.run(event, { id: 't1' })).toEqual({
      ok: true,
      reason: 'ok',
      threadId: 'th1',
      turnId: 'tu1',
      error: undefined,
    });
    expect(service.run).toHaveBeenCalledWith('t1', 'manual', null);
    expect(broadcast).toHaveBeenCalledTimes(1);

    service.run.mockResolvedValue({ ok: false, reason: 'already-running', error: 'busy' });
    expect(await handlers.run(event, { id: 't1' })).toEqual({
      ok: false,
      reason: 'already-running',
      threadId: undefined,
      turnId: undefined,
      error: 'busy',
    });
    expect(broadcast).toHaveBeenCalledTimes(2);

    expect(await handlers.run(event, {})).toEqual({ ok: false, error: 'invalid-id' });
    expect(service.run).toHaveBeenCalledTimes(2);
    expect(broadcast).toHaveBeenCalledTimes(2);
  });

  it('reads the store and service lazily on each call', () => {
    let store: AutomationTaskStore | null = null;
    let service: AutomationService | null = null;
    const handlers = createAutomationIpcHandlers({
      getStore: () => store,
      getService: () => service,
      isTrusted: () => true,
      broadcast: () => undefined,
    });

    expect(handlers.list(event)).toEqual({ ok: false, error: 'automation-unavailable' });

    store = { create: () => ({ id: 't1' }) } as unknown as AutomationTaskStore;
    service = { listViews: () => [view()] } as unknown as AutomationService;
    expect(handlers.list(event)).toEqual({ ok: true, tasks: [view()] });
  });
});
