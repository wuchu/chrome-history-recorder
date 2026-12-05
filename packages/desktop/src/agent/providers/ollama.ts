export interface OllamaAvailabilityOptions {
  baseUrl: string;
  modelId: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

interface OllamaTagsResponse {
  models?: Array<{ name?: string; model?: string }>;
}

export interface OllamaListOptions {
  baseUrl: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** List installed Ollama models; returns an empty list when unreachable. */
export async function listOllamaModels(options: OllamaListOptions): Promise<string[]> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') return [];

  let origin: string;
  try {
    origin = new URL(options.baseUrl).origin;
  } catch {
    return [];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 1500);
  try {
    const response = await fetchImpl(`${origin}/api/tags`, { signal: controller.signal });
    if (!response.ok) return [];
    const data = (await response.json()) as OllamaTagsResponse;
    const names = new Set<string>();
    for (const model of data.models ?? []) {
      const name = model.name ?? model.model;
      if (typeof name === 'string' && name) names.add(name);
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Best-effort preflight used to decide between the Pi provider and the
 * rule-based fallback. It never throws; an unreachable Ollama is unavailable.
 */
export async function isOllamaModelAvailable(options: OllamaAvailabilityOptions): Promise<boolean> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') return false;

  let origin: string;
  try {
    origin = new URL(options.baseUrl).origin;
  } catch {
    return false;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 1500);
  try {
    const response = await fetchImpl(`${origin}/api/tags`, {
      signal: controller.signal,
    });
    if (!response.ok) return false;
    const data = (await response.json()) as OllamaTagsResponse;
    const names = (data.models ?? []).flatMap((model) =>
      [model.name, model.model].filter((name): name is string => typeof name === 'string')
    );
    return names.some(
      (name) =>
        name === options.modelId ||
        name.startsWith(`${options.modelId}:`) ||
        options.modelId.startsWith(`${name}:`)
    );
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
