import type { IpcMainInvokeEvent } from 'electron';
import type { AutomationService } from './service';
import { AutomationTaskProtectedError, type AutomationTaskStore } from './task-store';
import type { AutomationTaskInput, AutomationTaskPatch } from './types';

export interface AutomationIpcDeps {
  getStore: () => AutomationTaskStore | null;
  getService: () => AutomationService | null;
  isTrusted: (event: IpcMainInvokeEvent) => boolean;
  broadcast: () => void;
  ensureSeeded?: () => void;
}

export function createAutomationIpcHandlers(deps: AutomationIpcDeps) {
  const list = (event: IpcMainInvokeEvent) => {
    if (!deps.isTrusted(event)) return { ok: false, error: 'untrusted' };
    deps.ensureSeeded?.();
    const service = deps.getService();
    if (!service) return { ok: false, error: 'automation-unavailable' };
    return { ok: true, tasks: service.listViews() };
  };

  const create = (event: IpcMainInvokeEvent, raw: unknown) => {
    if (!deps.isTrusted(event)) return { ok: false, error: 'untrusted' };
    const store = deps.getStore();
    const service = deps.getService();
    if (!store || !service) return { ok: false, error: 'automation-unavailable' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    try {
      const record = raw as Record<string, unknown>;
      const input: AutomationTaskInput = {
        name: record.name as string,
        prompt: record.prompt as string,
        providerId: record.providerId as string,
        modelId: record.modelId as string,
        triggers: record.triggers as AutomationTaskInput['triggers'],
      };
      if (typeof record.enabled === 'boolean') input.enabled = record.enabled;
      const created = store.create(input);
      const tasks = service.listViews();
      deps.broadcast();
      return { ok: true, task: tasks.find((entry) => entry.id === created.id), tasks };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  };

  const update = (event: IpcMainInvokeEvent, raw: unknown) => {
    if (!deps.isTrusted(event)) return { ok: false, error: 'untrusted' };
    const store = deps.getStore();
    const service = deps.getService();
    if (!store || !service) return { ok: false, error: 'automation-unavailable' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'invalid-input' };
    }
    const record = raw as Record<string, unknown>;
    const id = record.id;
    const patch = record.patch;
    if (typeof id !== 'string' || !id) return { ok: false, error: 'invalid-id' };
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      return { ok: false, error: 'invalid-input' };
    }
    try {
      const updated = store.update(id, patch as AutomationTaskPatch);
      const tasks = service.listViews();
      deps.broadcast();
      return { ok: true, task: tasks.find((entry) => entry.id === updated.id), tasks };
    } catch (error) {
      return { ok: false, error: String(error) };
    }
  };

  const remove = (event: IpcMainInvokeEvent, raw: unknown) => {
    if (!deps.isTrusted(event)) return { ok: false, error: 'untrusted' };
    const store = deps.getStore();
    const service = deps.getService();
    if (!store || !service) return { ok: false, error: 'automation-unavailable' };
    const id = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).id : null;
    if (typeof id !== 'string' || !id) return { ok: false, error: 'invalid-id' };
    try {
      const removed = store.delete(id);
      const tasks = service.listViews();
      deps.broadcast();
      return removed ? { ok: true, tasks } : { ok: false, error: 'not-found', tasks };
    } catch (error) {
      if (error instanceof AutomationTaskProtectedError) {
        return { ok: false, error: 'protected', tasks: service.listViews() };
      }
      return { ok: false, error: String(error) };
    }
  };

  const run = async (event: IpcMainInvokeEvent, raw: unknown) => {
    if (!deps.isTrusted(event)) return { ok: false, error: 'untrusted' };
    const service = deps.getService();
    if (!service) return { ok: false, error: 'automation-unavailable' };
    const id = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).id : null;
    if (typeof id !== 'string' || !id) return { ok: false, error: 'invalid-id' };
    const outcome = await service.run(id, 'manual', null);
    deps.broadcast();
    return {
      ok: outcome.ok,
      reason: outcome.reason,
      threadId: outcome.threadId,
      turnId: outcome.turnId,
      error: outcome.error,
    };
  };

  return { list, create, update, delete: remove, run };
}
