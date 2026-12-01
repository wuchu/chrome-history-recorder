import type { WebContents } from 'electron';
import { inferMimeType, isHttpUrl, parseDataUrl, resolveMimeType } from './filters';
import type { CaptureSink, MediaCandidate, PageScanResult } from './types';

const SCAN_SCRIPT = `(() => {
  const MIN_DIMENSION = 128;
  const MAX_CANDIDATES = 300;
  const candidates = [];
  const seen = new Set();
  let totalFound = 0;
  let skippedSmall = 0;
  let skippedSvg = 0;

  const pageUrl = location.href;
  const baseUrl = document.baseURI || pageUrl;
  const resolve = (raw) => {
    try { return new URL(raw, baseUrl).href; } catch { return ''; }
  };
  const isSvg = (url) => {
    const lower = url.toLowerCase();
    return lower.startsWith('data:image/svg+xml') || /\\.svg(?:[?#]|$)/i.test(lower);
  };
  const add = (candidate) => {
    if (!candidate.url || seen.has(candidate.url)) return;
    seen.add(candidate.url);
    candidates.push(candidate);
  };

  for (const img of Array.from(document.images)) {
    const raw = img.currentSrc || img.src;
    if (!raw) continue;
    totalFound += 1;
    const url = resolve(raw);
    if (!url) continue;
    if (isSvg(url)) { skippedSvg += 1; continue; }
    const width = img.naturalWidth > 0 ? img.naturalWidth : undefined;
    const height = img.naturalHeight > 0 ? img.naturalHeight : undefined;
    if ((width !== undefined && width < MIN_DIMENSION) || (height !== undefined && height < MIN_DIMENSION)) {
      skippedSmall += 1;
      continue;
    }
    add({ id: 'img:' + url, kind: 'img', url, pageUrl, width, height, label: img.alt || undefined });
  }

  for (const element of Array.from(document.querySelectorAll('*'))) {
    const background = getComputedStyle(element).backgroundImage;
    if (!background || background === 'none' || !background.includes('url(')) continue;
    const pattern = /url\\(\\s*(['"]?)(.*?)\\1\\s*\\)/g;
    let match;
    while ((match = pattern.exec(background)) !== null) {
      const raw = match[2];
      if (!raw) continue;
      totalFound += 1;
      const url = resolve(raw);
      if (!url) continue;
      if (isSvg(url)) { skippedSvg += 1; continue; }
      add({ id: 'background:' + url, kind: 'background', url, pageUrl, label: element.getAttribute('aria-label') || undefined });
    }
  }

  for (const video of Array.from(document.querySelectorAll('video'))) {
    const raw = video.poster;
    if (!raw) continue;
    totalFound += 1;
    const url = resolve(raw);
    if (!url) continue;
    if (isSvg(url)) { skippedSvg += 1; continue; }
    add({ id: 'poster:' + url, kind: 'poster', url, pageUrl, label: video.getAttribute('title') || undefined });
  }

  const sorted = candidates.sort((a, b) => (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0));
  const kept = sorted.slice(0, MAX_CANDIDATES);
  return {
    candidates: kept,
    totalFound,
    skippedSmall,
    skippedSvg,
    skippedIframes: document.querySelectorAll('iframe').length,
    capped: sorted.length - kept.length,
  };
})()`;

export interface SavedCandidateItem {
  candidateId: string;
  hash: string;
  path: string;
  size: number;
  mimeType: string;
  sourceUrl: string;
  pageUrl: string;
  duplicate: boolean;
}

export interface OneShotSaveResult {
  saved: number;
  duplicate: number;
  failed: number;
  skipped: number;
  items?: SavedCandidateItem[];
}

function isClearlyNonMedia(mimeType: string): boolean {
  return /^(text\/|application\/(json|xml|xhtml))/i.test(mimeType);
}

function refererHeaders(pageUrl: string): Record<string, string> {
  if (!pageUrl) return {};
  try {
    return { Referer: new URL(pageUrl).origin + '/' };
  } catch {
    return {};
  }
}

export async function scanPage(webContents: WebContents): Promise<PageScanResult> {
  const result = (await webContents.executeJavaScript(SCAN_SCRIPT, false)) as PageScanResult;
  return {
    candidates: Array.isArray(result?.candidates) ? result.candidates : [],
    totalFound: Number(result?.totalFound ?? 0),
    skippedSmall: Number(result?.skippedSmall ?? 0),
    skippedSvg: Number(result?.skippedSvg ?? 0),
    skippedIframes: Number(result?.skippedIframes ?? 0),
    capped: Number(result?.capped ?? 0),
  };
}

export interface LoadedMedia {
  bytes: Buffer;
  mimeType: string;
  sourceUrl: string;
  pageUrl: string;
}

export async function loadCandidateMedia(
  webContents: WebContents,
  candidate: MediaCandidate,
  maxBytes: number
): Promise<LoadedMedia | null> {
  if (candidate.url.startsWith('data:')) {
    const decoded = parseDataUrl(candidate.url);
    if (!decoded || decoded.bytes.length > maxBytes) return null;
    return {
      bytes: decoded.bytes,
      mimeType: decoded.mimeType,
      sourceUrl: candidate.url,
      pageUrl: candidate.pageUrl,
    };
  }

  if (candidate.url.startsWith('blob:')) {
    const result = (await webContents.executeJavaScript(
      `(async () => {
        try {
          const response = await fetch(${JSON.stringify(candidate.url)});
          if (!response.ok) return { error: 'fetch-failed-' + response.status };
          const blob = await response.blob();
          if (blob.size > ${maxBytes}) return { error: 'too-large', size: blob.size };
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          });
          return { dataUrl };
        } catch (error) {
          return { error: String(error) };
        }
      })()`,
      false
    )) as { dataUrl?: string; error?: string };

    if (!result?.dataUrl) return null;
    const decoded = parseDataUrl(result.dataUrl);
    if (!decoded || decoded.bytes.length > maxBytes) return null;
    return {
      bytes: decoded.bytes,
      mimeType: decoded.mimeType,
      sourceUrl: candidate.url,
      pageUrl: candidate.pageUrl,
    };
  }

  if (!isHttpUrl(candidate.url)) return null;

  try {
    const response = await webContents.session.fetch(candidate.url, {
      headers: refererHeaders(candidate.pageUrl),
      redirect: 'follow',
    });
    if (!response.ok) return null;

    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > maxBytes) return null;

    const mimeType =
      resolveMimeType(
        response.headers.get('content-type') ?? undefined,
        candidate.mimeType,
        candidate.url
      ) ??
      inferMimeType(candidate.url) ??
      'application/octet-stream';

    return {
      bytes,
      mimeType,
      sourceUrl: candidate.url,
      pageUrl: candidate.pageUrl,
    };
  } catch {
    return null;
  }
}

export interface SaveCandidatesOptions {
  maxBytes: number;
  /** Bounded per-candidate attempts for transient fetch/save failures. */
  attempts?: number;
  retryDelayMs?: number;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function saveCandidates(
  webContents: WebContents,
  candidates: MediaCandidate[],
  sink: CaptureSink,
  options: SaveCandidatesOptions
): Promise<OneShotSaveResult> {
  const result: OneShotSaveResult = {
    saved: 0,
    duplicate: 0,
    failed: 0,
    skipped: 0,
    items: [],
  };
  const attempts = Math.min(3, Math.max(1, options.attempts ?? 2));
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? 150);

  for (const candidate of candidates) {
    let media: LoadedMedia | null = null;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        media = await loadCandidateMedia(webContents, candidate, options.maxBytes);
      } catch {
        media = null;
      }
      if (media) break;
      if (attempt < attempts) await delay(retryDelayMs);
    }

    if (!media || isClearlyNonMedia(media.mimeType)) {
      result.skipped += 1;
      continue;
    }

    let saved: Awaited<ReturnType<CaptureSink['save']>> | null = null;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        saved = await sink.save({
          bytes: media.bytes,
          mimeType: media.mimeType,
          sourceUrl: media.sourceUrl,
          pageUrl: media.pageUrl,
        });
      } catch {
        saved = null;
      }
      if (saved) break;
      if (attempt < attempts) await delay(retryDelayMs);
    }

    if (!saved) {
      result.failed += 1;
      continue;
    }

    if (saved.duplicate) result.duplicate += 1;
    else result.saved += 1;
    result.items?.push({
      candidateId: candidate.id,
      hash: saved.hash,
      path: saved.path,
      size: saved.size,
      mimeType: saved.mimeType,
      sourceUrl: media.sourceUrl,
      pageUrl: media.pageUrl,
      duplicate: saved.duplicate,
    });
  }

  return result;
}
