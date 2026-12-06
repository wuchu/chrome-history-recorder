import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

function readJson(url: URL): {
  scripts?: Record<string, string>;
} {
  return JSON.parse(fs.readFileSync(url, 'utf8')) as { scripts?: Record<string, string> };
}

const root = readJson(new URL('../../../package.json', import.meta.url));
const extension = readJson(new URL('../../extension/package.json', import.meta.url));
const rootScripts = root.scripts ?? {};
const extensionScripts = extension.scripts ?? {};

describe('development command surface', () => {
  it('runs the full desktop plus extension stack from pnpm dev', () => {
    const dev = rootScripts.dev ?? '';
    expect(dev).toContain('dev:setup');
    expect(dev).toContain('build:app');
    expect(dev).toContain('pnpm --filter extension dev');
    expect(dev).toContain('pnpm --filter desktop dev:electron');
    expect(dev).toContain('BMR_PROFILE=development');
  });

  it('keeps debug instrumentation behind an opt-in command', () => {
    expect(rootScripts['dev:debug']).toBe('cross-env CAPTURE_DEV_DEBUG=1 pnpm dev');
    expect(rootScripts.dev).not.toContain('CAPTURE_DEV_DEBUG');
    expect(rootScripts.dev).not.toContain('--inspect');
    expect(rootScripts.dev).not.toContain('--remote-debugging-port');
  });

  it('forces the development profile for focused dev commands', () => {
    expect(rootScripts['dev:extension']).toContain('BMR_PROFILE=development');
    expect(rootScripts['dev:desktop:ui']).toContain('BMR_PROFILE=development');
  });

  it('no longer exposes the standalone app plus extension or no-browser modes', () => {
    expect(rootScripts['dev:extension-app']).toBeUndefined();
    expect(rootScripts['dev:no-browser']).toBeUndefined();
    expect(extensionScripts['dev:no-browser']).toBeUndefined();
  });

  it('removes the NO_BROWSER branch and the retired capability spec', () => {
    const wxtConfig = fs.readFileSync(
      new URL('../../extension/wxt.config.ts', import.meta.url),
      'utf8'
    );
    expect(wxtConfig).not.toContain('NO_BROWSER');
    expect(
      fs.existsSync(new URL('../../../openspec/specs/dev-no-browser-mode', import.meta.url))
    ).toBe(false);
  });
});
