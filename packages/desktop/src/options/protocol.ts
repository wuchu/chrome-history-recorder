import type { Session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const MIME_BY_EXTENSION: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
};

function mimeFor(filePath: string): string {
  return MIME_BY_EXTENSION[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * Serve the built extension Options bundle from a custom scheme so the
 * Vite-generated root-absolute asset URLs (`/chunks/...`, `/assets/...`)
 * resolve correctly.
 */
export function registerOptionsProtocol(target: Session, rootDir: string): void {
  const resolvedRoot = path.resolve(rootDir) + path.sep;

  target.protocol.handle('options', async (request) => {
    const url = new URL(request.url);
    const relative = decodeURIComponent(url.pathname.replace(/^\/+/, '')) || 'options.html';
    const filePath = path.resolve(rootDir, relative);

    if (!filePath.startsWith(resolvedRoot)) {
      return new Response('Forbidden', { status: 403 });
    }

    try {
      const data = fs.readFileSync(filePath);
      return new Response(new Uint8Array(data), {
        status: 200,
        headers: {
          'Content-Type': mimeFor(filePath),
          'Cache-Control': 'no-store',
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}
