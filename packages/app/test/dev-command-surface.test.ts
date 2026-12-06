import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

function readJson(url: URL): {
  scripts?: Record<string, string>;
} {
  return JSON.parse(fs.readFileSync(url, 'utf8')) as { scripts?: Record<string, string> };
}

const root = readJson(new URL('../../../package.json', import.meta.url));
const rootScripts = root.scripts ?? {};

describe('development command surface', () => {
  it('runs the desktop stack from pnpm dev', () => {
    const dev = rootScripts.dev ?? '';
    expect(dev).toContain('dev:setup');
    expect(dev).toContain('build:app');
    expect(dev).toContain('pnpm --filter ui dev');
    expect(dev).toContain('pnpm --filter desktop dev:electron');
    expect(dev).toContain('BMR_PROFILE=development');
    expect(dev).not.toContain('extension');
  });

  it('keeps debug instrumentation behind an opt-in command', () => {
    expect(rootScripts['dev:debug']).toBe('cross-env CAPTURE_DEV_DEBUG=1 pnpm dev');
    expect(rootScripts.dev).not.toContain('CAPTURE_DEV_DEBUG');
    expect(rootScripts.dev).not.toContain('--inspect');
    expect(rootScripts.dev).not.toContain('--remote-debugging-port');
  });

  it('forces the development profile for focused dev commands', () => {
    expect(rootScripts['dev:desktop:ui']).toContain('BMR_PROFILE=development');
  });

  it('no longer exposes extension or no-browser commands', () => {
    expect(rootScripts['dev:extension-app']).toBeUndefined();
    expect(rootScripts['dev:no-browser']).toBeUndefined();
    expect(rootScripts['dev:extension']).toBeUndefined();
    expect(rootScripts['build:extension']).toBeUndefined();
    expect(rootScripts.zip).toBeUndefined();
  });

  it('removes the extension package and the retired capability spec', () => {
    expect(fs.existsSync(new URL('../../extension/package.json', import.meta.url))).toBe(false);
    expect(
      fs.existsSync(new URL('../../../openspec/specs/dev-no-browser-mode', import.meta.url))
    ).toBe(false);
  });
});
