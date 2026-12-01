import fs from 'node:fs';
import path from 'node:path';
import type { PiProviderConfig } from '../pi/protocol';

export type AgentProviderKind = 'ollama' | 'cloud';

export interface OllamaProviderSettings {
  baseUrl: string;
  modelId: string;
}

export interface CloudConsent {
  granted: boolean;
  grantedAt: string;
  scope: string;
}

export interface CloudProviderSettings {
  id: string;
  name: string;
  baseUrl: string;
  api: string;
  modelId: string;
  apiKeyEnv: string;
  contextWindow: number;
  maxTokens: number;
  compat?: Record<string, unknown>;
  consent: CloudConsent | null;
}

export interface AgentProviderSettings {
  version: 1;
  activeProvider: AgentProviderKind;
  ollama: OllamaProviderSettings;
  cloud: CloudProviderSettings | null;
  extraInstructions: string | null;
}

export interface ResolvedAgentProvider {
  provider: PiProviderConfig;
  modelId: string;
  apiKeyEnv: string;
  isCloud: boolean;
  consent: CloudConsent | null;
  extraInstructions: string | null;
}

export const DEFAULT_PI_AGENT_MODEL = 'fredrezones55/Gemma-4-Uncensored-HauhauCS-Aggressive:e4b';
export const DEFAULT_OLLAMA_BASE_URL = 'http://localhost:11434/v1';
export const DEFAULT_CLOUD_API_KEY_ENV = 'PI_CLOUD_API_KEY';
export const DEFAULT_CLOUD_CONSENT_SCOPE =
  'prompt text, page observations, and media metadata; no cookies or credentials';

export class AgentProviderConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AgentProviderConfigError';
  }
}

export class AgentProviderConsentError extends AgentProviderConfigError {
  constructor(message = 'Cloud provider consent has not been granted') {
    super(message);
    this.name = 'AgentProviderConsentError';
  }
}

export interface AgentProviderConfigStoreOptions {
  configPath: string;
  defaultModel?: string;
  now?: () => Date;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function requireText(value: unknown, field: string, maxLength = 500): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new AgentProviderConfigError(`${field} is required`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new AgentProviderConfigError(`${field} is too long`);
  }
  return trimmed;
}

function optionalPositiveInteger(value: unknown, fallback: number, field: string): number {
  if (value === undefined || value === null) return fallback;
  if (!Number.isInteger(value) || (value as number) <= 0) {
    throw new AgentProviderConfigError(`${field} must be a positive integer`);
  }
  return value as number;
}

function normalizeConsent(raw: unknown): CloudConsent | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AgentProviderConfigError('cloud.consent must be an object');
  }
  const record = raw as Record<string, unknown>;
  if (record.granted !== true) return null;
  return {
    granted: true,
    grantedAt: requireText(record.grantedAt, 'cloud.consent.grantedAt', 100),
    scope:
      typeof record.scope === 'string' && record.scope.trim().length > 0
        ? record.scope.trim().slice(0, 500)
        : DEFAULT_CLOUD_CONSENT_SCOPE,
  };
}

function normalizeCloud(raw: unknown): CloudProviderSettings | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AgentProviderConfigError('cloud must be an object');
  }
  const record = raw as Record<string, unknown>;
  const baseUrl = requireText(record.baseUrl, 'cloud.baseUrl', 500);
  if (!isHttpUrl(baseUrl)) throw new AgentProviderConfigError('cloud.baseUrl must be http(s)');
  const compat =
    record.compat !== undefined && record.compat !== null
      ? (record.compat as Record<string, unknown>)
      : undefined;

  return {
    id: requireText(record.id ?? 'cloud', 'cloud.id', 80),
    name: requireText(record.name ?? 'Cloud provider', 'cloud.name', 120),
    baseUrl,
    api: requireText(record.api ?? 'openai-completions', 'cloud.api', 80),
    modelId: requireText(record.modelId, 'cloud.modelId', 200),
    apiKeyEnv: requireText(record.apiKeyEnv ?? DEFAULT_CLOUD_API_KEY_ENV, 'cloud.apiKeyEnv', 80),
    contextWindow: optionalPositiveInteger(record.contextWindow, 131072, 'cloud.contextWindow'),
    maxTokens: optionalPositiveInteger(record.maxTokens, 8192, 'cloud.maxTokens'),
    ...(compat ? { compat } : {}),
    consent: normalizeConsent(record.consent),
  };
}

export class AgentProviderConfigStore {
  private readonly configPath: string;
  private readonly defaultModel: string;
  private readonly now: () => Date;

  constructor(options: AgentProviderConfigStoreOptions) {
    this.configPath = options.configPath;
    this.defaultModel = options.defaultModel ?? DEFAULT_PI_AGENT_MODEL;
    this.now = options.now ?? (() => new Date());
  }

  defaultSettings(): AgentProviderSettings {
    return {
      version: 1,
      activeProvider: 'ollama',
      ollama: {
        baseUrl: DEFAULT_OLLAMA_BASE_URL,
        modelId: this.defaultModel,
      },
      cloud: null,
      extraInstructions: null,
    };
  }

  load(): AgentProviderSettings {
    if (!fs.existsSync(this.configPath)) return this.defaultSettings();
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
    } catch (error) {
      throw new AgentProviderConfigError(`failed to read agent provider config: ${String(error)}`);
    }
    return this.normalize(parsed);
  }

  ensureDefault(): AgentProviderSettings {
    if (fs.existsSync(this.configPath)) return this.load();
    return this.save(this.defaultSettings());
  }

  save(settings: AgentProviderSettings): AgentProviderSettings {
    const normalized = this.normalize(settings);
    const dir = path.dirname(this.configPath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tempPath = `${this.configPath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(normalized, null, 2), { mode: 0o600 });
    fs.renameSync(tempPath, this.configPath);
    try {
      fs.chmodSync(this.configPath, 0o600);
    } catch {
      // Best effort.
    }
    return normalized;
  }

  resolve(settings: AgentProviderSettings = this.load()): ResolvedAgentProvider {
    if (settings.activeProvider === 'cloud') {
      const cloud = settings.cloud;
      if (!cloud) {
        throw new AgentProviderConfigError('No cloud provider is configured');
      }
      if (!cloud.consent?.granted) {
        throw new AgentProviderConsentError();
      }
      return {
        provider: {
          id: cloud.id,
          name: cloud.name,
          baseUrl: cloud.baseUrl,
          api: cloud.api,
          apiKeyEnv: cloud.apiKeyEnv,
          ...(cloud.compat ? { compat: cloud.compat } : {}),
          models: [
            {
              id: cloud.modelId,
              name: cloud.modelId,
              input: ['text', 'image'],
              contextWindow: cloud.contextWindow,
              maxTokens: cloud.maxTokens,
            },
          ],
        },
        modelId: cloud.modelId,
        apiKeyEnv: cloud.apiKeyEnv,
        isCloud: true,
        consent: cloud.consent,
        extraInstructions: settings.extraInstructions,
      };
    }

    const baseUrl = requireText(settings.ollama.baseUrl, 'ollama.baseUrl', 500);
    if (!isHttpUrl(baseUrl)) {
      throw new AgentProviderConfigError('ollama.baseUrl must be http(s)');
    }
    const modelId = requireText(settings.ollama.modelId, 'ollama.modelId', 200);
    return {
      provider: {
        id: 'ollama',
        name: 'Ollama',
        baseUrl,
        api: 'openai-completions',
        apiKeyEnv: 'PI_OLLAMA_API_KEY',
        compat: {
          supportsDeveloperRole: false,
          supportsReasoningEffort: false,
        },
        models: [
          {
            id: modelId,
            name: modelId,
            input: ['text', 'image'],
            contextWindow: 131072,
            maxTokens: 8192,
          },
        ],
      },
      modelId,
      apiKeyEnv: 'PI_OLLAMA_API_KEY',
      isCloud: false,
      consent: null,
      extraInstructions: settings.extraInstructions,
    };
  }

  grantCloudConsent(settings: AgentProviderSettings, scope?: string): AgentProviderSettings {
    const cloud = settings.cloud;
    if (!cloud) throw new AgentProviderConfigError('No cloud provider is configured');
    const next: AgentProviderSettings = {
      ...settings,
      cloud: {
        ...cloud,
        consent: {
          granted: true,
          grantedAt: this.now().toISOString(),
          scope: scope?.trim() || DEFAULT_CLOUD_CONSENT_SCOPE,
        },
      },
    };
    return this.save(next);
  }

  private normalize(raw: unknown): AgentProviderSettings {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new AgentProviderConfigError('agent provider config must be an object');
    }
    const record = raw as Record<string, unknown>;
    const activeProvider =
      record.activeProvider === 'cloud'
        ? 'cloud'
        : record.activeProvider === 'ollama' || record.activeProvider === undefined
          ? 'ollama'
          : null;
    if (!activeProvider) {
      throw new AgentProviderConfigError('activeProvider must be ollama or cloud');
    }

    const ollamaRecord =
      record.ollama !== null && typeof record.ollama === 'object' && !Array.isArray(record.ollama)
        ? (record.ollama as Record<string, unknown>)
        : {};
    const ollamaBaseUrl = requireText(
      ollamaRecord.baseUrl ?? DEFAULT_OLLAMA_BASE_URL,
      'ollama.baseUrl',
      500
    );
    if (!isHttpUrl(ollamaBaseUrl)) {
      throw new AgentProviderConfigError('ollama.baseUrl must be http(s)');
    }
    const ollamaModel = requireText(
      ollamaRecord.modelId ?? this.defaultModel,
      'ollama.modelId',
      200
    );

    const extraInstructions =
      typeof record.extraInstructions === 'string'
        ? record.extraInstructions.trim().slice(0, 2000) || null
        : null;

    return {
      version: 1,
      activeProvider,
      ollama: {
        baseUrl: ollamaBaseUrl,
        modelId: ollamaModel,
      },
      cloud: normalizeCloud(record.cloud),
      extraInstructions,
    };
  }
}
