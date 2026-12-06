import { describe, expect, it } from 'vitest';
import { appearsVisionModel, resolveTaskVisionTarget } from '../src/agent/providers/vision';
import type { AgentProvider } from '../src/agent/providers/config';

function provider(overrides: Partial<AgentProvider> = {}): AgentProvider {
  return {
    id: 'local',
    name: 'Local',
    preset: 'ollama',
    api: 'openai-completions',
    baseUrl: 'http://localhost:11434/v1',
    models: [],
    consent: null,
    ...overrides,
  };
}

describe('appearsVisionModel', () => {
  it('normalizes separators before matching', () => {
    expect(appearsVisionModel('fredrezones55/Gemma-4-Uncensored-HauhauCS-Aggressive:e4b')).toBe(
      true
    );
    expect(appearsVisionModel('qwen2.5-vl:7b')).toBe(true);
    expect(appearsVisionModel('custom', 'gemma4')).toBe(true);
  });

  it('does not flag obvious text models', () => {
    expect(appearsVisionModel('llama3:8b')).toBe(false);
    expect(appearsVisionModel('deepseek-chat')).toBe(false);
    expect(appearsVisionModel(undefined)).toBe(false);
  });
});

describe('resolveTaskVisionTarget', () => {
  it('returns the provider base URL and task model for a local OpenAI-compatible provider', () => {
    expect(resolveTaskVisionTarget('qwen2.5-vl', provider())).toEqual({
      baseUrl: 'http://localhost:11434/v1',
      model: 'qwen2.5-vl',
    });
  });

  it('trims a trailing slash without rewriting the path', () => {
    expect(
      resolveTaskVisionTarget('llava:7b', provider({ baseUrl: 'http://localhost:11434/v1/' }))
    ).toEqual({ baseUrl: 'http://localhost:11434/v1', model: 'llava:7b' });
  });

  it('rejects cloud providers', () => {
    expect(() =>
      resolveTaskVisionTarget(
        'gpt-4o',
        provider({
          baseUrl: 'https://api.openai.com/v1',
          preset: 'openai',
          api: 'openai-completions',
        })
      )
    ).toThrow(/仅支持本地模型/);
  });

  it('rejects providers that are not OpenAI-compatible chat completions', () => {
    expect(() =>
      resolveTaskVisionTarget('claude', provider({ api: 'anthropic-messages' }))
    ).toThrow(/OpenAI 兼容/);
  });

  it('rejects non-HTTP schemes and empty models', () => {
    expect(() =>
      resolveTaskVisionTarget('m', provider({ baseUrl: 'ftp://localhost:11434' }))
    ).toThrow(/仅支持本地模型/);
    expect(() => resolveTaskVisionTarget('  ', provider())).toThrow(/未选择模型/);
  });
});
