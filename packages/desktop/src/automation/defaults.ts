import type { AgentProviderSettings } from '../agent/providers/config';
import type { AutomationTaskStore } from './task-store';
import { type AutomationSeedKey, type AutomationTrigger } from './types';

export const AUTOMATION_SEED_VERSION = 2;

export interface DefaultMediaTaskDefinition {
  key: AutomationSeedKey;
  name: string;
  actions: Array<'classify' | 'rename'>;
  prompt: string;
}

export const DEFAULT_MEDIA_AUTOMATION_TASKS: readonly DefaultMediaTaskDefinition[] = [
  {
    key: 'classify',
    name: '自动打标签',
    actions: ['classify'],
    prompt:
      '对本次触发上下文中的每个文件 hash 调用 process_media，actions 仅包含 classify。' +
      '不要处理未在上下文中列出的文件。完成后汇总处理、跳过和失败数量。',
  },
  {
    key: 'rename',
    name: '自动重命名',
    actions: ['rename'],
    prompt:
      '对本次触发上下文中的每个文件 hash 调用 process_media，actions 仅包含 rename。' +
      '不要处理未在上下文中列出的文件。完成后汇总处理、跳过和失败数量。',
  },
];

const EVENT_TRIGGER: AutomationTrigger = { kind: 'event', event: 'file:captured' };

export interface DefaultAutomationDeps {
  store: AutomationTaskStore;
  getSettings: () => AgentProviderSettings | null;
  getSelection?: () => { providerId: string; modelId: string } | null;
  isSeeded: () => boolean;
  markSeeded: () => void;
}

function pickProviderAndModel(
  settings: AgentProviderSettings,
  selection: { providerId: string; modelId: string } | null
): { providerId: string; modelId: string } | null {
  if (selection) {
    const provider = settings.providers.find((entry) => entry.id === selection.providerId);
    if (provider?.models.some((model) => model.id === selection.modelId)) return selection;
  }
  const preferred =
    settings.providers.find((entry) => entry.id === settings.activeProviderId) ??
    settings.providers[0];
  const model = preferred?.models[0];
  if (!preferred || !model) return null;
  return { providerId: preferred.id, modelId: model.id };
}

/**
 * Reconciles the seeded tag/rename automation tasks. Existing defaults are
 * left untouched; a missing default is recreated. Returns true when the seed
 * marker was written in this call.
 */
export function ensureDefaultMediaAutomations(deps: DefaultAutomationDeps): boolean {
  if (deps.isSeeded()) return false;
  const settings = deps.getSettings();
  if (!settings) return false;
  const selection = pickProviderAndModel(settings, deps.getSelection?.() ?? null);
  if (!selection) return false;

  try {
    for (const definition of DEFAULT_MEDIA_AUTOMATION_TASKS) {
      if (deps.store.getBySeedKey(definition.key)) continue;
      deps.store.create({
        name: definition.name,
        prompt: definition.prompt,
        providerId: selection.providerId,
        modelId: selection.modelId,
        triggers: [EVENT_TRIGGER],
        enabled: true,
        seedKey: definition.key,
      });
    }
  } catch (error) {
    console.warn('[automation] failed to seed default tasks:', error);
    return false;
  }

  const complete = DEFAULT_MEDIA_AUTOMATION_TASKS.every((definition) =>
    deps.store.getBySeedKey(definition.key)
  );
  if (!complete) return false;

  deps.markSeeded();
  return true;
}
