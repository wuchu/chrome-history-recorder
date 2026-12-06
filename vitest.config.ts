import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
// A throwaway data home so no test can resolve (or touch) the real user home.
const testHome = fs.mkdtempSync(path.join(os.tmpdir(), 'bmr-vitest-home-'));

export default defineConfig({
  resolve: {
    // Tests import package source directly so they do not require a prior
    // `tsc` build of vfs/ai.
    alias: {
      vfs: path.resolve(rootDir, 'packages/vfs/src/lib.ts'),
      ai: path.resolve(rootDir, 'packages/ai/src/index.ts'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    root: '.',
    env: {
      BMR_PROFILE: 'test',
      BMR_HOME: testHome,
    },
    include: ['packages/**/test/**/*.test.{ts,tsx}'],
    exclude: ['node_modules/**', '**/node_modules/**', 'dist', '.wxt', 'packages/desktop/build/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: ['node_modules', 'dist', '.wxt', '**/*.d.ts'],
    },
  },
});
