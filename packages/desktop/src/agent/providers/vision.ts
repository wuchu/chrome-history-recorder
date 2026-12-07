import { isLocalBaseUrl, type AgentProvider } from './config';
import { nt } from '../../native-i18n';

export interface MediaVisionTarget {
  baseUrl: string;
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
 * Resolve the vision target from the invoking task's provider. Media bytes
 * may only go to a loopback OpenAI-compatible provider.
 */
export function resolveTaskVisionTarget(
  modelId: string,
  provider: AgentProvider
): MediaVisionTarget {
  const model = modelId.trim();
  if (!model) throw new Error(nt('automation.error.noModel'));
  if (provider.api !== 'openai-completions') {
    throw new Error(nt('automation.error.visionApiOnly'));
  }
  const baseUrl = provider.baseUrl.trim();
  if (!/^https?:\/\//i.test(baseUrl) || !isLocalBaseUrl(baseUrl)) {
    throw new Error(nt('automation.error.visionLocalOnly'));
  }
  return { baseUrl: baseUrl.replace(/\/+$/, ''), model };
}
