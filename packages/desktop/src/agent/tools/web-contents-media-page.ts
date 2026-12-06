import { nativeImage } from 'electron';
import type { WebContents } from 'electron';
import { createLocalCaptureTarget } from '../../capture/local-target';
import { loadCandidateMedia, scanPage } from '../../capture/one-shot';
import type { MediaCandidate } from '../../capture/types';
import type { CandidateThumbnail, MediaPage } from './media-tools';

const MAX_THUMBNAIL_SOURCE_BYTES = 5 * 1024 * 1024;
const MAX_THUMBNAIL_OUTPUT_BYTES = 1_500_000;

const VIDEO_SCAN_SCRIPT = `(() => {
  const resolve = (raw) => {
    if (!raw) return '';
    const value = String(raw);
    if (value.startsWith('data:')) return 'data:[omitted]';
    try { return new URL(value, document.baseURI || location.href).href; }
    catch { return ''; }
  };
  const out = [];
  const seen = new Set();
  Array.from(document.querySelectorAll('video')).forEach((video, index) => {
    const sources = Array.from(video.querySelectorAll('source'))
      .map((source) => resolve(source.src))
      .filter(Boolean);
    const url = resolve(video.currentSrc || video.src) || sources[0] || '';
    const posterUrl = resolve(video.poster);
    if (!url && !posterUrl) return;
    const id = 'video:' + (url || posterUrl || index);
    if (seen.has(id)) return;
    seen.add(id);
    out.push({
      id,
      kind: 'video',
      url,
      pageUrl: location.href,
      width: video.videoWidth || video.clientWidth || undefined,
      height: video.videoHeight || video.clientHeight || undefined,
      label: video.title || video.getAttribute('aria-label') || undefined,
      posterUrl: posterUrl || undefined,
    });
  });
  return out;
})()`;

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringValue(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function normalizeVideoCandidate(raw: unknown): MediaCandidate | null {
  const record = asRecord(raw);
  const id = stringValue(record, 'id');
  const pageUrl = stringValue(record, 'pageUrl');
  const url = stringValue(record, 'url') ?? '';
  const posterUrl = stringValue(record, 'posterUrl');
  if (!id || !pageUrl || (!url && !posterUrl)) return null;

  const width = typeof record.width === 'number' ? record.width : undefined;
  const height = typeof record.height === 'number' ? record.height : undefined;
  const label = stringValue(record, 'label');
  const mimeType = stringValue(record, 'mimeType');

  return {
    id,
    kind: 'video',
    url,
    pageUrl,
    ...(width !== undefined ? { width } : {}),
    ...(height !== undefined ? { height } : {}),
    ...(label ? { label } : {}),
    ...(mimeType ? { mimeType } : {}),
    ...(posterUrl ? { posterUrl } : {}),
  };
}

function resizeThumbnail(
  image: ReturnType<typeof nativeImage.createFromBuffer>,
  maxDimension: number
): CandidateThumbnail | null {
  if (image.isEmpty()) return null;
  const size = image.getSize();
  const resized =
    size.width > maxDimension || size.height > maxDimension
      ? image.resize(size.width >= size.height ? { width: maxDimension } : { height: maxDimension })
      : image;
  const resizedSize = resized.getSize();

  let data = resized.toJPEG(75);
  let mimeType: CandidateThumbnail['mimeType'] = 'image/jpeg';
  if (data.length === 0) {
    data = resized.toPNG();
    mimeType = 'image/png';
  }
  if (data.length === 0 || data.length > MAX_THUMBNAIL_OUTPUT_BYTES) return null;

  return {
    data: data.toString('base64'),
    mimeType,
    width: resizedSize.width,
    height: resizedSize.height,
  };
}

/**
 * Read-only media adapter over a page tab. Candidate bytes are fetched with
 * the page's session so authenticated images and posters work.
 */
export function createWebContentsMediaPage(contents: WebContents): MediaPage {
  const target = createLocalCaptureTarget(contents, 'agent');
  return {
    getUrl: () => contents.getURL(),
    scanImageCandidates: () => scanPage(target),
    scanVideoCandidates: async () => {
      const raw = await target.fetcher.executeJavaScript<unknown>(VIDEO_SCAN_SCRIPT);
      return Array.isArray(raw)
        ? raw.map(normalizeVideoCandidate).filter((item): item is MediaCandidate => item !== null)
        : [];
    },
    loadThumbnail: async (candidate, maxDimension) => {
      const raw = candidate.posterUrl ?? candidate.url;
      if (!raw || raw.startsWith('data:[omitted]')) return null;

      const media = await loadCandidateMedia(
        target,
        { ...candidate, url: raw, posterUrl: undefined },
        MAX_THUMBNAIL_SOURCE_BYTES
      );
      if (!media) return null;

      return resizeThumbnail(nativeImage.createFromBuffer(media.bytes), maxDimension);
    },
  };
}
