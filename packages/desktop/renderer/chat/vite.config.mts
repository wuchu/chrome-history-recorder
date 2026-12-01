import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: rootDir,
  base: './',
  plugins: [react()],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    'process.env': JSON.stringify({ NODE_ENV: 'production' }),
    global: 'globalThis',
  },
  build: {
    outDir: path.resolve(rootDir, '..', 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    lib: {
      entry: path.resolve(rootDir, 'main.tsx'),
      formats: ['es'],
      fileName: () => 'copilot.js',
      cssFileName: 'copilot',
    },
  },
});
