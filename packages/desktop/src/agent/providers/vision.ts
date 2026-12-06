import { isLocalBaseUrl } from './config';

export interface MediaVisionTarget {
  endpoint: string;
  model: string;
}

const VISION_MODEL_MARKERS = [
  'llava',
  'bakllava',
  'moondream',
  'minicpmv',
  'qwen2vl',
  'qwen25vl',
  'qwenvl',
  'vision',
  'vl',
  'gemma3',
  'gemma4',
];

function normalizeModelToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Name-based vision heuristic. Advisory only: hyphenated names such as
 * `Gemma-4` and dotted names such as `qwen2.5-vl` are normalized first.
 */
export function appearsVisionModel(name: string | undefined, family?: string): boolean {
  if (!name) return false;
  const normalizedName = normalizeModelToken(name);
  const normalizedFamily = normalizeModelToken(family ?? '');
  return VISION_MODEL_MARKERS.some(
    (marker) => normalizedName.includes(marker) || normalizedFamily.includes(marker)
  );
}

/**
 * The agent transport uses the OpenAI-compatible `/v1` base URL while the
 * media client speaks native Ollama; strip one trailing version segment.
 */
export function deriveNativeOllamaEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  return trimmed.replace(/\/v1$/i, '').replace(/\/+$/, '');
}

export function resolveTaskVisionTarget(
  modelId: string,
  providerBaseUrl: string
): MediaVisionTarget {
  const model = modelId.trim();
  if (!model) throw new Error('自动任务未选择模型。');
  if (!/^https?:\/\//i.test(providerBaseUrl.trim()) || !isLocalBaseUrl(providerBaseUrl)) {
    throw new Error('媒体识别仅支持本地模型，请为该任务选择本地 Ollama 提供商。');
  }
  const endpoint = deriveNativeOllamaEndpoint(providerBaseUrl);
  if (!endpoint) throw new Error('无法从提供商地址解析本地 Ollama 端点。');
  return { endpoint, model };
}
