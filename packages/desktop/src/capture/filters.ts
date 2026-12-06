import type { CaptureConfig, TrackKind } from './types';

const GENERIC_MIME_TYPES = new Set(['application/octet-stream', 'binary/octet-stream']);
const SUPPORTED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/tiff',
  'image/x-icon',
  'image/vnd.microsoft.icon',
]);
const SVG_MIME_TYPE = 'image/svg+xml';

export function stripMimeParameters(mimeType: string | undefined): string {
  return (mimeType ?? '').split(';', 1)[0].trim().toLowerCase();
}

export function normalizeHeaders(
  headers: Record<string, unknown> | undefined
): Record<string, string> {
  const normalized: Record<string, string> = {};
  if (!headers) return normalized;
  for (const [name, value] of Object.entries(headers)) {
    normalized[name.toLowerCase()] = String(value);
  }
  return normalized;
}

export function getHeader(headers: Record<string, string>, name: string): string | undefined {
  return headers[name.toLowerCase()];
}

export function inferMimeType(url: string): string | null {
  const pathname = (() => {
    try {
      return new URL(url).pathname.toLowerCase();
    } catch {
      return url.toLowerCase();
    }
  })();

  if (pathname.endsWith('.jpg') || pathname.endsWith('.jpeg')) return 'image/jpeg';
  if (pathname.endsWith('.png')) return 'image/png';
  if (pathname.endsWith('.webp')) return 'image/webp';
  if (pathname.endsWith('.gif')) return 'image/gif';
  if (pathname.endsWith('.bmp')) return 'image/bmp';
  if (pathname.endsWith('.tif') || pathname.endsWith('.tiff')) return 'image/tiff';
  if (pathname.endsWith('.ico')) return 'image/x-icon';
  if (pathname.endsWith('.svg')) return SVG_MIME_TYPE;
  if (pathname.endsWith('.mp4') || pathname.endsWith('.m4v')) return 'video/mp4';
  if (pathname.endsWith('.webm')) return 'video/webm';
  if (pathname.endsWith('.mov')) return 'video/quicktime';
  if (pathname.endsWith('.avi')) return 'video/x-msvideo';
  if (pathname.endsWith('.ogv')) return 'video/ogg';
  if (pathname.endsWith('.mkv')) return 'video/x-matroska';
  if (pathname.endsWith('.m4a')) return 'audio/mp4';
  if (pathname.endsWith('.mp3')) return 'audio/mpeg';
  return null;
}

export function resolveMimeType(
  headerMimeType: string | undefined,
  sniffedMimeType: string | undefined,
  url: string
): string | null {
  const header = stripMimeParameters(headerMimeType);
  const sniffed = stripMimeParameters(sniffedMimeType);

  if (header && !GENERIC_MIME_TYPES.has(header)) return header;
  if (sniffed && !GENERIC_MIME_TYPES.has(sniffed)) return sniffed;
  if (header) return header;
  if (sniffed) return sniffed;
  return inferMimeType(url);
}

export function isSupportedImageMime(mimeType: string): boolean {
  return SUPPORTED_IMAGE_TYPES.has(stripMimeParameters(mimeType));
}

export function isVideoMime(mimeType: string): boolean {
  return stripMimeParameters(mimeType).startsWith('video/');
}

export function isAudioMime(mimeType: string): boolean {
  return stripMimeParameters(mimeType).startsWith('audio/');
}

export function isPlaylistMime(mimeType: string): boolean {
  const mime = stripMimeParameters(mimeType);
  return (
    mime === 'application/vnd.apple.mpegurl' ||
    mime === 'application/x-mpegurl' ||
    mime === 'application/dash+xml'
  );
}

export function isStreamingSegmentUrl(url: string): boolean {
  const pathname = (() => {
    try {
      return new URL(url).pathname.toLowerCase();
    } catch {
      return url.toLowerCase();
    }
  })();
  return /\.(ts|m4s)$/.test(pathname);
}

export function isHttpUrl(url: string): boolean {
  try {
    const protocol = new URL(url).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

export interface ResourceRange {
  start: number;
  end: number;
  total: number;
}

export function parseContentRange(headers: Record<string, string>): ResourceRange | null {
  const contentRange = getHeader(headers, 'content-range');
  if (!contentRange) return null;

  const match = /^bytes\s+(\d+)-(\d+)\/(\d+)$/i.exec(contentRange.trim());
  if (!match) return null;

  return {
    start: Number.parseInt(match[1], 10),
    end: Number.parseInt(match[2], 10),
    total: Number.parseInt(match[3], 10),
  };
}

export function analyzeResource(
  headers: Record<string, string>,
  contentLength: number
): { ranged: boolean; totalSize: number } {
  const range = parseContentRange(headers);
  if (range) return { ranged: true, totalSize: range.total };
  return { ranged: false, totalSize: contentLength };
}

export interface VideoEvaluationInput {
  url: string;
  mimeType: string;
  status?: number;
  headers: Record<string, string>;
  contentLength: number;
  config: CaptureConfig;
  seenUrls: Set<string>;
}

export interface VideoEvaluation {
  eligible: boolean;
  silent?: boolean;
  reason?: string;
  totalSize: number;
}

export function evaluateVideoResponse(input: VideoEvaluationInput): VideoEvaluation {
  const { url, mimeType, status, headers, contentLength, config, seenUrls } = input;
  const { ranged, totalSize } = analyzeResource(headers, contentLength);

  if (config.videoMode === 'off') return { eligible: false, silent: true, totalSize };
  if (!config.captureVideos) return { eligible: false, silent: true, totalSize };
  if (!isVideoMime(mimeType) && !isAudioMime(mimeType)) {
    return { eligible: false, silent: true, totalSize };
  }
  if (isVideoMime(mimeType) && config.enabledVideoTypes.length > 0) {
    const base = stripMimeParameters(mimeType);
    if (!config.enabledVideoTypes.some((type) => stripMimeParameters(type) === base)) {
      return { eligible: false, reason: 'video-type-disabled', totalSize };
    }
  }
  if (!isHttpUrl(url)) return { eligible: false, silent: true, totalSize };
  if (isPlaylistMime(mimeType) || isStreamingSegmentUrl(url)) {
    return { eligible: false, reason: 'streaming-segment', totalSize };
  }
  if (status !== 200 && status !== 206) {
    return { eligible: false, reason: `unsupported-status-${status ?? 'unknown'}`, totalSize };
  }
  if (status === 206 && !ranged) {
    return { eligible: false, reason: 'partial-without-content-range', totalSize };
  }
  if (totalSize > 0 && totalSize < config.minVideoBytes) {
    return { eligible: false, reason: 'video-too-small', totalSize };
  }
  if (totalSize > config.maxVideoBytes) {
    return { eligible: false, reason: 'video-too-large', totalSize };
  }
  if (seenUrls.has(url)) return { eligible: false, silent: true, totalSize };

  return { eligible: true, totalSize };
}

export function mimeToExtension(mimeType: string): string {
  const mime = stripMimeParameters(mimeType);
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    case 'image/bmp':
      return 'bmp';
    case 'image/tiff':
      return 'tiff';
    case 'image/x-icon':
    case 'image/vnd.microsoft.icon':
      return 'ico';
    case 'image/svg+xml':
      return 'svg';
    case 'video/mp4':
      return 'mp4';
    case 'video/webm':
      return 'webm';
    case 'audio/mp4':
      return 'm4a';
    case 'audio/mpeg':
      return 'mp3';
    case 'application/octet-stream':
      return 'bin';
    default:
      return 'bin';
  }
}

export function detectTrackKind(url: string, mimeType: string): TrackKind {
  const lowerUrl = url.toLowerCase();
  if (lowerUrl.includes('media-audio') || lowerUrl.includes('mp4a')) return 'audio';
  if (lowerUrl.includes('media-video') || lowerUrl.includes('hvc1') || lowerUrl.includes('avc1')) {
    return 'video';
  }
  if (isAudioMime(mimeType)) return 'audio';
  if (isVideoMime(mimeType)) {
    // A regular video response normally contains both streams. MSE track URLs
    // are identified above by their names.
    return 'av';
  }
  return 'av';
}

export interface DecodedDataUrl {
  mimeType: string;
  bytes: Buffer;
}

export function parseDataUrl(url: string): DecodedDataUrl | null {
  if (!url.startsWith('data:')) return null;
  const comma = url.indexOf(',');
  if (comma === -1) return null;

  const header = url.slice(5, comma);
  const payload = url.slice(comma + 1);
  const base64 = /;base64$/i.test(header);
  const mimeType = header.replace(/;base64$/i, '') || 'text/plain';

  try {
    const bytes = base64
      ? Buffer.from(payload, 'base64')
      : Buffer.from(decodeURIComponent(payload), 'binary');
    return { mimeType, bytes };
  } catch {
    return null;
  }
}
