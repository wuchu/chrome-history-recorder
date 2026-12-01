import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AgentProviderConfigError,
  AgentProviderConfigStore,
  AgentProviderConsentError,
  DEFAULT_PI_AGENT_MODEL,
  type AgentProviderSettings,
  type CloudProviderSettings,
} from '../src/agent/providers/config';
import {
  deleteProviderSecret,
  providerKeychainAvailable,
  readProviderSecret,
  writeProviderSecret,
} from '../src/agent/providers/keychain';
import { isOllamaModelAvailable } from '../src/agent/providers/ollama';
import { buildCaptureAgentPrompt, CAPTURE_AGENT_SYSTEM_PROMPT } from '../src/agent/pi/prompt';

const tempDirs: string[] = [];

function tempConfigPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-providers-'));
  tempDirs.push(dir);
  return path.join(dir, 'agent-provider.json');
}

function cloudSettings(overrides: Partial<CloudProviderSettings> = {}): CloudProviderSettings {
  return {
    id: 'mock-cloud',
    name: 'Mock Cloud',
    baseUrl: 'https://api.example.com/v1',
    api: 'openai-completions',
    modelId: 'cloud-vision',
    apiKeyEnv: 'PI_CLOUD_API_KEY',
    contextWindow: 131072,
    maxTokens: 8192,
    consent: null,
    ...overrides,
  };
}

function settingsWithCloud(
  cloud: CloudProviderSettings | null,
  overrides: Partial<AgentProviderSettings> = {}
): AgentProviderSettings {
  return {
    version: 1,
    activeProvider: 'cloud',
    ollama: { baseUrl: 'http://localhost:11434/v1', modelId: 'llama3.1' },
    cloud,
    extraInstructions: null,
    ...overrides,
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('AgentProviderConfigStore', () => {
  it('creates defaults and persists them with private permissions', () => {
    const configPath = tempConfigPath();
    const store = new AgentProviderConfigStore({ configPath });

    const defaults = store.defaultSettings();
    expect(defaults.activeProvider).toBe('ollama');
    expect(defaults.ollama.modelId).toBe(DEFAULT_PI_AGENT_MODEL);
    expect(defaults.cloud).toBeNull();

    const saved = store.ensureDefault();
    expect(store.load()).toEqual(saved);
    expect(fs.statSync(configPath).mode & 0o777).toBe(0o600);

    const resolved = store.resolve(saved);
    expect(resolved.provider.id).toBe('ollama');
    expect(resolved.modelId).toBe(DEFAULT_PI_AGENT_MODEL);
    expect(resolved.apiKeyEnv).toBe('PI_OLLAMA_API_KEY');
    expect(resolved.isCloud).toBe(false);
  });

  it('requires explicit cloud consent before resolving a cloud provider', () => {
    const store = new AgentProviderConfigStore({ configPath: tempConfigPath() });
    const settings = store.save(settingsWithCloud(cloudSettings()));

    expect(() => store.resolve(settings)).toThrow(AgentProviderConsentError);

    const granted = store.grantCloudConsent(settings, 'test scope');
    expect(granted.cloud?.consent).toMatchObject({
      granted: true,
      scope: 'test scope',
    });

    const resolved = store.resolve(granted);
    expect(resolved.isCloud).toBe(true);
    expect(resolved.provider.id).toBe('mock-cloud');
    expect(resolved.provider.baseUrl).toBe('https://api.example.com/v1');
    expect(resolved.modelId).toBe('cloud-vision');
    expect(resolved.apiKeyEnv).toBe('PI_CLOUD_API_KEY');
    expect(resolved.consent?.granted).toBe(true);

    expect(store.load().cloud?.consent?.granted).toBe(true);
  });

  it('truncates extra instructions and surfaces them on resolve', () => {
    const store = new AgentProviderConfigStore({ configPath: tempConfigPath() });
    const settings = store.save({
      ...store.defaultSettings(),
      extraInstructions: 'x'.repeat(3000),
    });

    expect(settings.extraInstructions).toHaveLength(2000);
    expect(store.resolve(settings).extraInstructions).toHaveLength(2000);
  });

  it('rejects invalid provider configuration', () => {
    const store = new AgentProviderConfigStore({ configPath: tempConfigPath() });
    const settings = store.defaultSettings();

    expect(() => store.save({ ...settings, activeProvider: 'nope' as never })).toThrow(
      AgentProviderConfigError
    );
    expect(() => store.save(settingsWithCloud(cloudSettings({ baseUrl: 'file:///etc' })))).toThrow(
      AgentProviderConfigError
    );
    expect(() => store.save(settingsWithCloud(cloudSettings({ modelId: '' })))).toThrow(
      AgentProviderConfigError
    );
    expect(() =>
      store.save({ ...settings, ollama: { baseUrl: 'not-a-url', modelId: 'x' } })
    ).toThrow(AgentProviderConfigError);
  });
});

describe('capture agent prompt', () => {
  it('keeps the read-only base prompt and appends bounded instructions', () => {
    const base = buildCaptureAgentPrompt();
    expect(base).toBe(CAPTURE_AGENT_SYSTEM_PROMPT);

    const extra = buildCaptureAgentPrompt('Prefer cat videos.');
    expect(extra).toContain(CAPTURE_AGENT_SYSTEM_PROMPT);
    expect(extra).toContain('Prefer cat videos.');
    expect(extra).toContain('never override the read-only safety rules');

    const long = buildCaptureAgentPrompt('y'.repeat(3000));
    expect(long.length).toBeLessThan(CAPTURE_AGENT_SYSTEM_PROMPT.length + 2200);
  });
});

describe('isOllamaModelAvailable', () => {
  it('matches exact and tagged model names', async () => {
    const requested: string[] = [];
    const fetchImpl = (async (input: string | URL | Request) => {
      requested.push(String(input));
      return {
        ok: true,
        json: async () => ({
          models: [{ name: 'llama3.1:latest' }, { name: 'llava:7b' }],
        }),
      } as Response;
    }) as typeof fetch;

    await expect(
      isOllamaModelAvailable({
        baseUrl: 'http://localhost:11434/v1',
        modelId: 'llama3.1',
        fetchImpl,
      })
    ).resolves.toBe(true);
    await expect(
      isOllamaModelAvailable({
        baseUrl: 'http://localhost:11434/v1',
        modelId: 'llama3.1:latest',
        fetchImpl,
      })
    ).resolves.toBe(true);
    await expect(
      isOllamaModelAvailable({
        baseUrl: 'http://localhost:11434/v1',
        modelId: 'missing',
        fetchImpl,
      })
    ).resolves.toBe(false);
    expect(requested[0]).toBe('http://localhost:11434/api/tags');
  });

  it('returns false for HTTP errors and thrown requests', async () => {
    const errorResponse = (async () => ({ ok: false }) as Response) as typeof fetch;
    await expect(
      isOllamaModelAvailable({
        baseUrl: 'http://localhost:11434/v1',
        modelId: 'llama3.1',
        fetchImpl: errorResponse,
      })
    ).resolves.toBe(false);

    const throwFetch = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    await expect(
      isOllamaModelAvailable({
        baseUrl: 'http://localhost:11434/v1',
        modelId: 'llama3.1',
        fetchImpl: throwFetch,
      })
    ).resolves.toBe(false);
  });
});

describe('provider keychain', () => {
  it.skipIf(!providerKeychainAvailable())('writes, reads, and deletes a provider secret', () => {
    const previous = process.env.PI_PROVIDER_KEYCHAIN_SERVICE;
    process.env.PI_PROVIDER_KEYCHAIN_SERVICE = 'com.capturebrowser.pi.provider.test';
    const providerId = `test-provider-${process.pid}`;
    try {
      deleteProviderSecret(providerId);
      expect(readProviderSecret(providerId)).toBeNull();
      writeProviderSecret(providerId, 'sk-test-secret_123');
      expect(readProviderSecret(providerId)).toBe('sk-test-secret_123');
      deleteProviderSecret(providerId);
      expect(readProviderSecret(providerId)).toBeNull();
    } finally {
      deleteProviderSecret(providerId);
      if (previous === undefined) delete process.env.PI_PROVIDER_KEYCHAIN_SERVICE;
      else process.env.PI_PROVIDER_KEYCHAIN_SERVICE = previous;
    }
  });
});
