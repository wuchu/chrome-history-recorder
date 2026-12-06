import type { VideoMode } from './types';

function normalizeHostSuffix(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^\*?\./, '');
}

export function hostMatchesSuffix(host: string, suffix: string): boolean {
  const normalizedHost = host.trim().toLowerCase();
  const normalizedSuffix = normalizeHostSuffix(suffix);
  if (!normalizedHost || !normalizedSuffix) return false;
  return normalizedHost === normalizedSuffix || normalizedHost.endsWith(`.${normalizedSuffix}`);
}

/**
 * Pick the video mode for a page: the longest matching per-host suffix wins,
 * otherwise the configured default mode applies.
 */
export function resolveVideoCaptureMode(
  pageUrl: string | undefined,
  defaultMode: VideoMode,
  byHost: Readonly<Record<string, VideoMode>> | undefined
): VideoMode {
  if (!pageUrl) return defaultMode;
  let host: string;
  try {
    host = new URL(pageUrl).hostname;
  } catch {
    return defaultMode;
  }
  if (!byHost) return defaultMode;

  let bestSuffix = '';
  let mode = defaultMode;
  for (const [suffix, candidate] of Object.entries(byHost)) {
    if (candidate !== 'buffer-only' && candidate !== 're-download') continue;
    if (!hostMatchesSuffix(host, suffix)) continue;
    if (suffix.length > bestSuffix.length) {
      bestSuffix = suffix;
      mode = candidate;
    }
  }
  return mode;
}
