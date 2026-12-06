import { describe, expect, it } from 'vitest';
import {
  appearsVisionModel,
  deriveNativeOllamaEndpoint,
  resolveTaskVisionTarget,
} from '../src/agent/providers/vision';

describe('deriveNativeOllamaEndpoint', () => {
  it('strips one trailing /v1 and slashes', () => {
    expect(deriveNativeOllamaEndpoint('http://localhost:11434/v1')).toBe('http://localhost:11434');
    expect(deriveNativeOllamaEndpoint('http://localhost:11434/v1/')).toBe('http://localhost:11434');
    expect(deriveNativeOllamaEndpoint('http://localhost:11434/')).toBe('http://localhost:11434');
  });

  it('leaves a base URL without /v1 unchanged', () => {
    expect(deriveNativeOllamaEndpoint('http://localhost:11434')).toBe('http://localhost:11434');
  });
});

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
  it('returns the native endpoint and task model for a local provider', () => {
    expect(resolveTaskVisionTarget('qwen2.5-vl', 'http://localhost:11434/v1')).toEqual({
      endpoint: 'http://localhost:11434',
      model: 'qwen2.5-vl',
    });
  });

  it('rejects cloud providers', () => {
    expect(() => resolveTaskVisionTarget('gpt-4o', 'https://api.openai.com/v1')).toThrow(
      /仅支持本地模型/
    );
  });

  it('rejects non-HTTP schemes and empty models', () => {
    expect(() => resolveTaskVisionTarget('m', 'ftp://localhost:11434')).toThrow(/仅支持本地模型/);
    expect(() => resolveTaskVisionTarget('  ', 'http://localhost:11434/v1')).toThrow(/未选择模型/);
  });
});
