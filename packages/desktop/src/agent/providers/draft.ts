import type { AgentProviderDraft } from '../../ipc/contract';

export function parseProviderDraft(raw: unknown): AgentProviderDraft | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const draft = raw as AgentProviderDraft;
  if (typeof draft.id !== 'string' || typeof draft.name !== 'string') return null;
  if (typeof draft.api !== 'string' || typeof draft.baseUrl !== 'string') return null;
  if (!Array.isArray(draft.models)) return null;
  return draft;
}

export function parseProviderSavePayload(raw: unknown): AgentProviderDraft | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return parseProviderDraft((raw as Record<string, unknown>).provider);
}
