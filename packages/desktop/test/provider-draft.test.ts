import { describe, expect, it } from 'vitest';
import { parseProviderDraft, parseProviderSavePayload } from '../src/agent/providers/draft';

const draft = {
  id: 'local-ollama',
  name: 'Local Ollama',
  api: 'openai-completions',
  baseUrl: 'http://localhost:11434/v1',
  models: [{ id: 'gemma4:latest' }],
};

describe('parseProviderSavePayload', () => {
  it('unwraps the preload envelope', () => {
    expect(parseProviderSavePayload({ provider: draft })).toBe(draft);
  });

  it('rejects a bare draft', () => {
    expect(parseProviderSavePayload(draft)).toBeNull();
  });

  it('rejects missing or malformed envelopes', () => {
    expect(parseProviderSavePayload(null)).toBeNull();
    expect(parseProviderSavePayload(undefined)).toBeNull();
    expect(parseProviderSavePayload('provider')).toBeNull();
    expect(parseProviderSavePayload({})).toBeNull();
    expect(parseProviderSavePayload({ provider: null })).toBeNull();
  });

  it('rejects drafts with missing fields', () => {
    for (const field of ['id', 'name', 'api', 'baseUrl', 'models'] as const) {
      const incomplete = { ...draft } as Record<string, unknown>;
      delete incomplete[field];
      expect(parseProviderSavePayload({ provider: incomplete })).toBeNull();
    }
  });

  it('rejects an envelope whose provider is not an object', () => {
    expect(parseProviderSavePayload({ provider: 'local-ollama' })).toBeNull();
  });
});

describe('parseProviderDraft', () => {
  it('accepts a complete draft', () => {
    expect(parseProviderDraft(draft)).toBe(draft);
  });

  it('rejects arrays and primitives', () => {
    expect(parseProviderDraft([draft])).toBeNull();
    expect(parseProviderDraft(42)).toBeNull();
  });
});
