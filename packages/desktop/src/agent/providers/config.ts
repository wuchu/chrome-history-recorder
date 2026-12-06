import fs from 'node:fs';
import path from 'node:path';
import type { PiProviderConfig } from '../pi/protocol';

export const AGENT_PROVIDER_API_KINDS = [
  'openai-completions',
  'openai-responses',
  'anthropic-messages',
  'google-generative-ai',
] as const;

export type AgentProviderApiKind = (typeof AGENT_PROVIDER_API_KINDS)[number];

export const CHAT_PERSONALITY_PRESETS = [
  'assistant',
  'concise',
  'analyst',
  'friendly',
  'custom',
] as const;

export type ChatPersonalityPreset = (typeof CHAT_PERSONALITY_PRESETS)[number];

export interface ChatPersonality {
  presetId: ChatPersonalityPreset;
  instructions: string | null;
}

export interface AgentProviderModel {
  id: string;
  name?: string;
  contextWindow?: number;
  maxTokens?: number;
}

export interface CloudConsent {
  granted: boolean;
  grantedAt: string;
  scope: string;
}

export interface AgentProvider {
  id: string;
  name: string;
  preset: string | null;
  api: AgentProviderApiKind;
  baseUrl: string;
  models: AgentProviderModel[];
  headers?: Record<string, string>;
  authHeader?: boolean;
  compat?: Record<string, unknown>;
  consent: CloudConsent | null;
}

export interface AgentProviderSettings {
  version: 2;
  providers: AgentProvider[];
  activeProviderId: string;
  personality: ChatPersonality;
  workingDir: string | null;
  extraInstructions: string | null;
}

export interface ResolvedAgentProvider {
  providerId: string;
  providerName: string;
  provider: PiProviderConfig;
  modelId: string;
  apiKeyEnv: string;
  isCloud: boolean;
  consent: CloudConsent | null;
  extraInstructions: string | null;
  personality: ChatPersonality;
}

export interface AgentProviderPreset {
  id: string;
  name: string;
  api: AgentProviderApiKind;
  baseUrl: string;
  authHeader?: boolean;
  local: boolean;
  models: AgentProviderModel[];
}

export const PI_PROVIDER_API_KEY_ENV = 'PI_PROVIDER_API_KEY';
export const DEFAULT_PI_AGENT_MODEL = 'fredrezones55/Gemma-4-Uncensored-HauhauCS-Aggressive:e4b';
export const DEFAULT_OLLAMA_BASE_URL = 'http://localhost:11434/v1';
export const DEFAULT_CLOUD_CONSENT_SCOPE =
  'prompt text, page observations, and media metadata; no cookies or credentials';
export const DEFAULT_CHAT_PERSONALITY: ChatPersonality = {
  presetId: 'assistant',
  instructions: null,
};
export const MAX_PERSONALITY_INSTRUCTIONS = 2000;
export const MAX_EXTRA_INSTRUCTIONS = 2000;

export const AGENT_PROVIDER_PRESETS: AgentProviderPreset[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    api: 'openai-completions',
    baseUrl: 'https://api.openai.com/v1',
    authHeader: true,
    local: false,
    models: [
      { id: 'gpt-4.1', contextWindow: 1047576, maxTokens: 32768 },
      { id: 'gpt-4o', contextWindow: 128000, maxTokens: 16384 },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    api: 'anthropic-messages',
    baseUrl: 'https://api.anthropic.com',
    local: false,
    models: [
      { id: 'claude-sonnet-4-5', contextWindow: 200000, maxTokens: 16000 },
      { id: 'claude-opus-4-1', contextWindow: 200000, maxTokens: 16000 },
    ],
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    api: 'google-generative-ai',
    baseUrl: 'https://generativelanguage.googleapis.com',
    local: false,
    models: [
      { id: 'gemini-2.5-pro', contextWindow: 1048576, maxTokens: 65536 },
      { id: 'gemini-2.5-flash', contextWindow: 1048576, maxTokens: 65536 },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    api: 'openai-completions',
    baseUrl: 'https://openrouter.ai/api/v1',
    authHeader: true,
    local: false,
    models: [{ id: 'openai/gpt-4.1', contextWindow: 1047576, maxTokens: 32768 }],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    api: 'openai-completions',
    baseUrl: 'https://api.deepseek.com/v1',
    authHeader: true,
    local: false,
    models: [
      { id: 'deepseek-chat', contextWindow: 131072, maxTokens: 8192 },
      { id: 'deepseek-reasoner', contextWindow: 131072, maxTokens: 8192 },
    ],
  },
  {
    id: 'groq',
    name: 'Groq',
    api: 'openai-completions',
    baseUrl: 'https://api.groq.com/openai/v1',
    authHeader: true,
    local: false,
    models: [{ id: 'llama-3.3-70b-versatile', contextWindow: 131072, maxTokens: 8192 }],
  },
  {
    id: 'ollama',
    name: 'Ollama',
    api: 'openai-completions',
    baseUrl: DEFAULT_OLLAMA_BASE_URL,
    local: true,
    models: [{ id: DEFAULT_PI_AGENT_MODEL, contextWindow: 131072, maxTokens: 8192 }],
  },
];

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

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

export function isLocalBaseUrl(value: string): boolean {
  try {
    return isLoopbackHostname(new URL(value).hostname);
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

function assertProviderId(value: string): void {
  if (!/^[A-Za-z0-9._-]+$/.test(value)) {
    throw new AgentProviderConfigError('provider id contains unsupported characters');
  }
}

function optionalPositiveInteger(value: unknown, field: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Number.isInteger(value) || (value as number) <= 0) {
    throw new AgentProviderConfigError(`${field} must be a positive integer`);
  }
  return value as number;
}

function isApiKind(value: unknown): value is AgentProviderApiKind {
  return (
    typeof value === 'string' && (AGENT_PROVIDER_API_KINDS as readonly string[]).includes(value)
  );
}

function isPersonalityPreset(value: unknown): value is ChatPersonalityPreset {
  return (
    typeof value === 'string' && (CHAT_PERSONALITY_PRESETS as readonly string[]).includes(value)
  );
}

function normalizeConsent(raw: unknown): CloudConsent | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AgentProviderConfigError('consent must be an object');
  }
  const record = raw as Record<string, unknown>;
  if (record.granted !== true) return null;
  return {
    granted: true,
    grantedAt: requireText(record.grantedAt, 'consent.grantedAt', 100),
    scope:
      typeof record.scope === 'string' && record.scope.trim().length > 0
        ? record.scope.trim().slice(0, 500)
        : DEFAULT_CLOUD_CONSENT_SCOPE,
  };
}

function normalizeModels(raw: unknown): AgentProviderModel[] {
  if (!Array.isArray(raw)) {
    throw new AgentProviderConfigError('models must be an array');
  }
  const seen = new Set<string>();
  const models: AgentProviderModel[] = [];
  for (const entry of raw) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    const id = requireText(record.id, 'model.id', 200);
    if (seen.has(id)) continue;
    seen.add(id);
    const contextWindow = optionalPositiveInteger(record.contextWindow, 'model.contextWindow');
    const maxTokens = optionalPositiveInteger(record.maxTokens, 'model.maxTokens');
    const name =
      typeof record.name === 'string' && record.name.trim().length > 0
        ? record.name.trim().slice(0, 200)
        : undefined;
    models.push({
      id,
      ...(name ? { name } : {}),
      ...(contextWindow ? { contextWindow } : {}),
      ...(maxTokens ? { maxTokens } : {}),
    });
  }
  if (models.length === 0) {
    throw new AgentProviderConfigError('models must contain at least one model');
  }
  return models;
}

function normalizeHeaders(raw: unknown): Record<string, string> | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AgentProviderConfigError('headers must be an object');
  }
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string') {
      throw new AgentProviderConfigError('header values must be strings');
    }
    headers[key] = value;
  }
  return Object.keys(headers).length > 0 ? headers : undefined;
}

function normalizeProvider(raw: unknown): AgentProvider {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AgentProviderConfigError('provider must be an object');
  }
  const record = raw as Record<string, unknown>;
  const id = requireText(record.id, 'provider.id', 80);
  assertProviderId(id);
  const api = record.api ?? 'openai-completions';
  if (!isApiKind(api)) {
    throw new AgentProviderConfigError(`provider ${id} has an unsupported api`);
  }
  const baseUrl = requireText(record.baseUrl, `provider ${id} baseUrl`, 500);
  if (!isHttpUrl(baseUrl)) {
    throw new AgentProviderConfigError(`provider ${id} baseUrl must be http(s)`);
  }
  const compat =
    record.compat !== undefined && record.compat !== null
      ? (record.compat as Record<string, unknown>)
      : undefined;
  const headers = normalizeHeaders(record.headers);
  return {
    id,
    name: requireText(record.name ?? id, `provider ${id} name`, 120),
    preset:
      typeof record.preset === 'string' && record.preset.trim().length > 0
        ? record.preset.trim().slice(0, 80)
        : null,
    api,
    baseUrl,
    models: normalizeModels(record.models),
    ...(headers ? { headers } : {}),
    ...(typeof record.authHeader === 'boolean' ? { authHeader: record.authHeader } : {}),
    ...(compat ? { compat } : {}),
    consent: normalizeConsent(record.consent),
  };
}

export function providerRequiresConsent(provider: AgentProvider): boolean {
  return !isLocalBaseUrl(provider.baseUrl);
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
      version: 2,
      providers: [
        {
          id: 'ollama',
          name: 'Ollama',
          preset: 'ollama',
          api: 'openai-completions',
          baseUrl: DEFAULT_OLLAMA_BASE_URL,
          models: [{ id: this.defaultModel, contextWindow: 131072, maxTokens: 8192 }],
          consent: null,
        },
      ],
      activeProviderId: 'ollama',
      personality: { ...DEFAULT_CHAT_PERSONALITY },
      workingDir: null,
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
    if (this.isVersionOne(parsed)) {
      return this.migrateVersionOne(parsed as Record<string, unknown>);
    }
    return this.normalize(parsed);
  }

  ensureDefault(): AgentProviderSettings {
    if (fs.existsSync(this.configPath)) return this.load();
    return this.save(this.defaultSettings());
  }

  save(settings: AgentProviderSettings): AgentProviderSettings {
    const normalized = this.normalize(settings, true);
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

  findProvider(
    settings: AgentProviderSettings,
    providerId: string | null | undefined
  ): AgentProvider | null {
    const id = providerId ?? settings.activeProviderId;
    return settings.providers.find((provider) => provider.id === id) ?? null;
  }

  resolve(
    settings: AgentProviderSettings = this.load(),
    providerId?: string | null,
    modelId?: string | null
  ): ResolvedAgentProvider {
    const provider = this.findProvider(settings, providerId);
    if (!provider) {
      throw new AgentProviderConfigError('No provider is configured');
    }
    const requiresConsent = providerRequiresConsent(provider);
    if (requiresConsent && !provider.consent?.granted) {
      throw new AgentProviderConsentError();
    }
    const resolvedModelId = modelId ?? provider.models[0]?.id;
    if (!resolvedModelId) {
      throw new AgentProviderConfigError(`provider ${provider.id} has no models`);
    }
    if (!provider.models.some((model) => model.id === resolvedModelId)) {
      throw new AgentProviderConfigError(
        `model ${resolvedModelId} is not configured for provider ${provider.id}`
      );
    }
    return {
      providerId: provider.id,
      providerName: provider.name,
      provider: this.toPiProvider(provider),
      modelId: resolvedModelId,
      apiKeyEnv: PI_PROVIDER_API_KEY_ENV,
      isCloud: requiresConsent,
      consent: provider.consent,
      extraInstructions: settings.extraInstructions,
      personality: settings.personality,
    };
  }

  grantConsent(
    settings: AgentProviderSettings,
    providerId: string | null | undefined,
    scope?: string
  ): AgentProviderSettings {
    const provider = this.findProvider(settings, providerId);
    if (!provider) throw new AgentProviderConfigError('No provider is configured');
    const next: AgentProviderSettings = {
      ...settings,
      providers: settings.providers.map((entry) =>
        entry.id === provider.id
          ? {
              ...entry,
              consent: {
                granted: true,
                grantedAt: this.now().toISOString(),
                scope: scope?.trim() || DEFAULT_CLOUD_CONSENT_SCOPE,
              },
            }
          : entry
      ),
    };
    return this.save(next);
  }

  providerConfig(provider: AgentProvider): PiProviderConfig {
    return this.toPiProvider(provider);
  }

  private toPiProvider(provider: AgentProvider): PiProviderConfig {
    return {
      id: provider.id,
      name: provider.name,
      baseUrl: provider.baseUrl,
      api: provider.api,
      apiKeyEnv: PI_PROVIDER_API_KEY_ENV,
      models: provider.models,
      ...(provider.headers ? { headers: provider.headers } : {}),
      ...(provider.authHeader !== undefined ? { authHeader: provider.authHeader } : {}),
      ...(provider.compat ? { compat: provider.compat } : {}),
    };
  }

  private isVersionOne(raw: unknown): boolean {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return false;
    const record = raw as Record<string, unknown>;
    return (
      record.version === 1 ||
      (record.activeProvider !== undefined && record.providers === undefined)
    );
  }

  private migrateVersionOne(raw: Record<string, unknown>): AgentProviderSettings {
    this.backupVersionOne();
    const settings = this.defaultSettings();
    settings.providers = [];

    const ollama =
      raw.ollama !== null && typeof raw.ollama === 'object' && !Array.isArray(raw.ollama)
        ? (raw.ollama as Record<string, unknown>)
        : {};
    try {
      settings.providers.push(
        normalizeProvider({
          id: 'ollama',
          name: 'Ollama',
          preset: 'ollama',
          api: 'openai-completions',
          baseUrl: ollama.baseUrl ?? DEFAULT_OLLAMA_BASE_URL,
          models: [
            {
              id: ollama.modelId ?? this.defaultModel,
              contextWindow: 131072,
              maxTokens: 8192,
            },
          ],
          consent: null,
        })
      );
    } catch {
      // Ollama is always reconstructible from defaults.
      settings.providers.push(this.defaultSettings().providers[0]);
    }

    const cloud =
      raw.cloud !== null && typeof raw.cloud === 'object' && !Array.isArray(raw.cloud)
        ? (raw.cloud as Record<string, unknown>)
        : null;
    if (cloud) {
      try {
        const cloudProvider = normalizeProvider({
          id: cloud.id ?? 'cloud',
          name: cloud.name ?? 'Cloud provider',
          preset: 'custom',
          api: cloud.api ?? 'openai-completions',
          baseUrl: cloud.baseUrl,
          models: [
            {
              id: cloud.modelId,
              contextWindow: cloud.contextWindow,
              maxTokens: cloud.maxTokens,
            },
          ],
          ...(cloud.compat !== undefined ? { compat: cloud.compat } : {}),
          consent: cloud.consent,
        });
        const duplicate = settings.providers.some((provider) => provider.id === cloudProvider.id);
        if (duplicate) {
          cloudProvider.id = `${cloudProvider.id}-cloud`;
        }
        settings.providers.push(cloudProvider);
      } catch {
        console.warn('[agent] legacy cloud provider is invalid; skipping migration');
      }
    }

    const requestedActive = raw.activeProvider === 'cloud' && cloud ? String(cloud.id) : 'ollama';
    const activeExists = settings.providers.some((provider) => provider.id === requestedActive);
    settings.activeProviderId = activeExists
      ? requestedActive
      : (settings.providers[0]?.id ?? 'ollama');
    settings.extraInstructions =
      typeof raw.extraInstructions === 'string' && raw.extraInstructions.trim().length > 0
        ? raw.extraInstructions.trim().slice(0, MAX_EXTRA_INSTRUCTIONS)
        : null;
    settings.workingDir =
      typeof raw.workingDir === 'string' && path.isAbsolute(raw.workingDir.trim())
        ? raw.workingDir.trim()
        : null;
    return this.save(settings);
  }

  private backupVersionOne(): void {
    const backupPath = this.configPath.replace(/\.json$/i, '.v1.json');
    if (fs.existsSync(backupPath)) return;
    try {
      fs.copyFileSync(this.configPath, backupPath);
      fs.chmodSync(backupPath, 0o600);
    } catch (error) {
      console.warn(`[agent] could not back up version 1 provider config: ${String(error)}`);
    }
  }

  private normalize(raw: unknown, strict = false): AgentProviderSettings {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new AgentProviderConfigError('agent provider config must be an object');
    }
    const record = raw as Record<string, unknown>;
    if (!Array.isArray(record.providers)) {
      throw new AgentProviderConfigError('providers must be an array');
    }

    const providers: AgentProvider[] = [];
    for (const entry of record.providers) {
      try {
        const provider = normalizeProvider(entry);
        if (providers.some((existing) => existing.id === provider.id)) {
          if (strict) {
            throw new AgentProviderConfigError(`duplicate provider id ${provider.id}`);
          }
          console.warn(`[agent] duplicate provider ${provider.id}; skipping`);
          continue;
        }
        providers.push(provider);
      } catch (error) {
        if (strict) throw error;
        console.warn(`[agent] invalid provider entry skipped: ${String(error)}`);
      }
    }

    const requestedActive =
      typeof record.activeProviderId === 'string' ? record.activeProviderId.trim() : '';
    const activeProviderId = providers.some((provider) => provider.id === requestedActive)
      ? requestedActive
      : (providers[0]?.id ?? '');

    const extraInstructions =
      typeof record.extraInstructions === 'string'
        ? record.extraInstructions.trim().slice(0, MAX_EXTRA_INSTRUCTIONS) || null
        : null;

    return {
      version: 2,
      providers,
      activeProviderId,
      personality: this.normalizePersonality(record.personality),
      workingDir: this.normalizeWorkingDir(record.workingDir),
      extraInstructions,
    };
  }

  private normalizePersonality(raw: unknown): ChatPersonality {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ...DEFAULT_CHAT_PERSONALITY };
    }
    const record = raw as Record<string, unknown>;
    const presetId = isPersonalityPreset(record.presetId) ? record.presetId : 'assistant';
    const instructions =
      typeof record.instructions === 'string'
        ? record.instructions.trim().slice(0, MAX_PERSONALITY_INSTRUCTIONS) || null
        : null;
    return { presetId, instructions };
  }

  private normalizeWorkingDir(raw: unknown): string | null {
    if (raw === null || raw === undefined || raw === '') return null;
    if (typeof raw !== 'string') {
      throw new AgentProviderConfigError('workingDir must be a string');
    }
    const trimmed = raw.trim();
    if (!path.isAbsolute(trimmed)) {
      throw new AgentProviderConfigError('workingDir must be an absolute path');
    }
    return trimmed;
  }
}
