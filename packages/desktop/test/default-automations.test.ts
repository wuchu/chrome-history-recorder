import { describe, expect, it, vi } from 'vitest';
import type { AgentProviderSettings } from '../src/agent/providers/config';
import {
  DEFAULT_MEDIA_AUTOMATION_TASKS,
  ensureDefaultMediaAutomations,
} from '../src/automation/defaults';
import { automationToolApproval } from '../src/automation/approval';
import type { AutomationTaskStore } from '../src/automation/task-store';

function settings(activeProviderId = 'local'): AgentProviderSettings {
  return {
    version: 2,
    providers: [
      {
        id: 'local',
        name: 'Local',
        preset: null,
        api: 'openai-compatible',
        baseUrl: 'http://localhost:11434/v1',
        models: [{ id: 'vision-model', contextWindow: 8192, maxTokens: 2048 }],
        consent: null,
      },
      {
        id: 'cloud',
        name: 'Cloud',
        preset: null,
        api: 'openai-compatible',
        baseUrl: 'https://example.com',
        models: [{ id: 'cloud-model', contextWindow: 8192, maxTokens: 2048 }],
        consent: null,
      },
    ],
    activeProviderId,
    personality: { presetId: 'assistant', instructions: null },
    workingDir: null,
    extraInstructions: null,
  };
}

function setup(existingNames: string[] = []) {
  const create = vi.fn((input: Record<string, unknown>) => ({
    id: `id-${create.mock.calls.length}`,
    ...input,
  }));
  const store = {
    list: vi.fn(() => existingNames.map((name) => ({ name }))),
    create,
  } as unknown as AutomationTaskStore;
  const markSeeded = vi.fn();
  return { store, create, markSeeded };
}

describe('ensureDefaultMediaAutomations', () => {
  it('seeds both standard tasks with the captured event trigger', () => {
    const { store, create, markSeeded } = setup();

    const seeded = ensureDefaultMediaAutomations({
      store,
      getSettings: () => settings(),
      isSeeded: () => false,
      markSeeded,
    });

    expect(seeded).toBe(true);
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls.map(([input]) => input)).toEqual(
      DEFAULT_MEDIA_AUTOMATION_TASKS.map((definition) => ({
        name: definition.name,
        prompt: definition.prompt,
        providerId: 'local',
        modelId: 'vision-model',
        triggers: [{ kind: 'event', event: 'file:captured' }],
        enabled: true,
      }))
    );
    expect(markSeeded).toHaveBeenCalledTimes(1);
  });

  it('defers when no provider is configured', () => {
    const { store, create, markSeeded } = setup();

    const seeded = ensureDefaultMediaAutomations({
      store,
      getSettings: () => null,
      isSeeded: () => false,
      markSeeded,
    });

    expect(seeded).toBe(false);
    expect(create).not.toHaveBeenCalled();
    expect(markSeeded).not.toHaveBeenCalled();
  });

  it('does nothing after the seed marker is set', () => {
    const { store, create, markSeeded } = setup();

    const seeded = ensureDefaultMediaAutomations({
      store,
      getSettings: () => settings(),
      isSeeded: () => true,
      markSeeded,
    });

    expect(seeded).toBe(false);
    expect(create).not.toHaveBeenCalled();
    expect(markSeeded).not.toHaveBeenCalled();
  });

  it('does not duplicate existing task names and still marks the seed', () => {
    const { store, create, markSeeded } = setup(['自动打标签']);

    const seeded = ensureDefaultMediaAutomations({
      store,
      getSettings: () => settings(),
      isSeeded: () => false,
      markSeeded,
    });

    expect(seeded).toBe(true);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]?.[0]).toMatchObject({ name: '自动重命名' });
    expect(markSeeded).toHaveBeenCalledTimes(1);
  });

  it('prefers a valid chat selection over the active provider', () => {
    const { store, create } = setup();

    ensureDefaultMediaAutomations({
      store,
      getSettings: () => settings('local'),
      getSelection: () => ({ providerId: 'cloud', modelId: 'cloud-model' }),
      isSeeded: () => false,
      markSeeded: vi.fn(),
    });

    expect(create.mock.calls[0]?.[0]).toMatchObject({
      providerId: 'cloud',
      modelId: 'cloud-model',
    });
  });

  it('keeps the marker unset when creation fails', () => {
    const { store, create, markSeeded } = setup();
    create.mockImplementationOnce(() => {
      throw new Error('invalid provider');
    });

    const seeded = ensureDefaultMediaAutomations({
      store,
      getSettings: () => settings(),
      isSeeded: () => false,
      markSeeded,
    });

    expect(seeded).toBe(false);
    expect(markSeeded).not.toHaveBeenCalled();
  });
});

describe('automationToolApproval', () => {
  it('auto-approves automation tool calls', () => {
    expect(automationToolApproval('process_media')).toEqual({ allow: true });
    expect(automationToolApproval('search_library')).toEqual({ allow: true });
    expect(automationToolApproval('navigate')).toEqual({ allow: true });
  });
});
