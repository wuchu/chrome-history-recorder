import { describe, expect, it, vi } from 'vitest';
import type { AgentProviderSettings } from '../src/agent/providers/config';
import {
  DEFAULT_MEDIA_AUTOMATION_TASKS,
  ensureDefaultMediaAutomations,
  resolvedDefaultMediaTasks,
} from '../src/automation/defaults';
import { automationToolApproval } from '../src/automation/approval';
import type { AutomationTaskStore } from '../src/automation/task-store';
import type { AutomationSeedKey } from '../src/automation/types';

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

function setup(existingKeys: AutomationSeedKey[] = []) {
  const existing = new Set<AutomationSeedKey>(existingKeys);
  const create = vi.fn((input: { seedKey?: AutomationSeedKey }) => {
    if (input.seedKey) existing.add(input.seedKey);
    return { id: `id-${create.mock.calls.length}`, ...input };
  });
  const store = {
    getBySeedKey: vi.fn((key: AutomationSeedKey) => (existing.has(key) ? { seedKey: key } : null)),
    create,
  } as unknown as AutomationTaskStore;
  const markSeeded = vi.fn();
  return { store, create, markSeeded };
}

describe('ensureDefaultMediaAutomations', () => {
  it('seeds both standard tasks with the captured event trigger and seed keys', () => {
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
      resolvedDefaultMediaTasks().map((definition) => ({
        name: definition.name,
        prompt: definition.prompt,
        providerId: 'local',
        modelId: 'vision-model',
        triggers: [{ kind: 'event', event: 'file:captured' }],
        enabled: true,
        seedKey: definition.key,
      }))
    );
    expect(DEFAULT_MEDIA_AUTOMATION_TASKS).toHaveLength(2);
    expect(markSeeded).toHaveBeenCalledTimes(1);
  });

  it('recreates only the missing default and leaves existing rows untouched', () => {
    const { store, create, markSeeded } = setup(['classify']);

    const seeded = ensureDefaultMediaAutomations({
      store,
      getSettings: () => settings(),
      isSeeded: () => false,
      markSeeded,
    });

    expect(seeded).toBe(true);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]?.[0]).toMatchObject({ name: '自动重命名', seedKey: 'rename' });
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

  it('keeps the marker unset when a default is still missing after seeding', () => {
    const { store, markSeeded } = setup();
    store.getBySeedKey = vi.fn(() => null);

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
