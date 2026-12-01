import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { Protocol } from 'electron';

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  tiff: 'image/tiff',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  avi: 'video/x-msvideo',
  ogv: 'video/ogg',
  mkv: 'video/x-matroska',
};

const THUMBNAIL_DIMENSIONS: Record<string, number> = {
  small: 100,
  medium: 200,
  large: 400,
};

const HASH_PATTERN = /^[a-f0-9]{16}$/i;

export interface MediaResolution {
  filePath: string;
  mimeType: string;
  downloadName: string;
  size: number;
  etag: string;
  lastModified: string;
  attachment: boolean;
}

export type ParsedByteRange = { start: number; end: number } | null | 'invalid';

export function parseByteRange(header: string | null, size: number): ParsedByteRange {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match) return 'invalid';
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return 'invalid';

  if (!rawStart) {
    const suffix = Number.parseInt(rawEnd!, 10);
    if (!Number.isFinite(suffix) || suffix <= 0 || size <= 0) return 'invalid';
    const start = Math.max(0, size - suffix);
    return { start, end: size - 1 };
  }

  const start = Number.parseInt(rawStart, 10);
  const end = rawEnd ? Number.parseInt(rawEnd, 10) : size - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
    return 'invalid';
  }
  return { start, end: Math.min(end, size - 1) };
}

function blobFile(workspacePath: string, hash: string): { filePath: string; ext: string } | null {
  const blobs = path.join(workspacePath, 'blobs');
  try {
    const name = fs
      .readdirSync(blobs)
      .find((entry) => entry.toLowerCase().startsWith(`${hash.toLowerCase()}.`));
    if (!name) return null;
    const filePath = path.join(blobs, name);
    const stats = fs.statSync(filePath);
    if (!stats.isFile()) return null;
    return { filePath, ext: path.extname(name).slice(1).toLowerCase() };
  } catch {
    return null;
  }
}

export function resolveMediaPath(
  workspacePath: string,
  requestUrl: string
): MediaResolution | null {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'media:' || url.hostname !== 'vfs') return null;

  const segments = url.pathname.split('/').filter(Boolean);
  if (segments[0] !== 'files' || segments.length < 2) return null;
  const hash = segments[1]!;
  if (!HASH_PATTERN.test(hash)) return null;

  if (segments[2] === 'thumbnail') {
    const sizeName = url.searchParams.get('size') || 'medium';
    const dimension = THUMBNAIL_DIMENSIONS[sizeName];
    if (!dimension) return null;
    const filePath = path.join(workspacePath, 'thumbnails', `${hash}-${dimension}.jpg`);
    try {
      const stats = fs.statSync(filePath);
      if (!stats.isFile()) return null;
      return {
        filePath,
        mimeType: 'image/jpeg',
        downloadName: `${hash}-${sizeName}.jpg`,
        size: stats.size,
        etag: `"${hash}-${dimension}"`,
        lastModified: stats.mtime.toUTCString(),
        attachment: false,
      };
    } catch {
      return null;
    }
  }

  if (segments.length !== 2) return null;
  const blob = blobFile(workspacePath, hash);
  if (!blob) return null;
  try {
    const stats = fs.statSync(blob.filePath);
    if (!stats.isFile()) return null;
    return {
      filePath: blob.filePath,
      mimeType: MIME_BY_EXT[blob.ext] || 'application/octet-stream',
      downloadName: `${hash}${blob.ext ? `.${blob.ext}` : ''}`,
      size: stats.size,
      etag: `"${hash}"`,
      lastModified: stats.mtime.toUTCString(),
      attachment: url.searchParams.get('download') === '1',
    };
  } catch {
    return null;
  }
}

export function registerMediaProtocol(
  protocol: Protocol,
  workspacePath: () => string | undefined
): void {
  protocol.handle('media', async (request) => {
    const workspace = workspacePath();
    if (!workspace) return new Response('Backend unavailable', { status: 503 });
    const media = resolveMediaPath(workspace, request.url);
    if (!media) return new Response('Not found', { status: 404 });

    const headers = new Headers({
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=3600',
      ETag: media.etag,
      'Last-Modified': media.lastModified,
      'X-Content-Type-Options': 'nosniff',
      'Content-Type': media.mimeType,
      'Content-Disposition': media.attachment
        ? `attachment; filename="${media.downloadName}"`
        : 'inline',
    });

    if (request.headers.get('if-none-match') === media.etag) {
      return new Response(null, { status: 304, headers });
    }

    const range = parseByteRange(request.headers.get('range'), media.size);
    if (range === 'invalid') {
      headers.set('Content-Range', `bytes */${media.size}`);
      return new Response(null, { status: 416, headers });
    }

    if (range) {
      const length = range.end - range.start + 1;
      headers.set('Content-Range', `bytes ${range.start}-${range.end}/${media.size}`);
      headers.set('Content-Length', String(length));
    } else {
      headers.set('Content-Length', String(media.size));
    }

    const status = range ? 206 : 200;
    if (request.method === 'HEAD') {
      return new Response(null, { status, headers });
    }

    const stream = fs.createReadStream(media.filePath, range ?? undefined);
    return new Response(Readable.toWeb(stream) as unknown as ReadableStream, {
      status,
      headers,
    });
  });
}
