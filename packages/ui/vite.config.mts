import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

/**
 * In development the Vite React preamble is injected as an inline module
 * script, and HMR needs a WebSocket back to the dev server. Relax those two
 * directives only while serving; the committed HTML keeps the production CSP.
 */
function devCspPlugin(): Plugin {
  return {
    name: 'desktop-ui-dev-csp',
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        if (!context.server) return html;
        return html
          .replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
          .replace(
            "connect-src 'self'",
            "connect-src 'self' ws://127.0.0.1:5173 ws://localhost:5173"
          );
      },
    },
  };
}

export default defineConfig(({ command }) => ({
  root: rootDir,
  base: command === 'build' ? './' : '/',
  plugins: [react(), devCspPlugin()],
  // `i18n` is a linked workspace package built to CommonJS; prebundle it so the
  // dev server exposes its named exports as ESM (the production build handles
  // the interop itself).
  optimizeDeps: {
    include: ['i18n'],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: path.resolve(rootDir, '..', 'desktop', 'renderer', 'ui'),
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      input: {
        shell: path.resolve(rootDir, 'pages/index.html'),
        chat: path.resolve(rootDir, 'pages/chat.html'),
        library: path.resolve(rootDir, 'pages/library.html'),
        tags: path.resolve(rootDir, 'pages/tags.html'),
        automations: path.resolve(rootDir, 'pages/automations.html'),
        settings: path.resolve(rootDir, 'pages/desktop-settings.html'),
        capture: path.resolve(rootDir, 'pages/capture.html'),
        omnibox: path.resolve(rootDir, 'pages/omnibox.html'),
        start: path.resolve(rootDir, 'pages/static/start.html'),
        error: path.resolve(rootDir, 'pages/static/error.html'),
      },
    },
  },
}));
