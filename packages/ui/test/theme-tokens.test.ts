import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CSS_VAR_MAP, darkTheme, lightTheme } from '../src/theme/tokens';

const GLOBAL_CSS = fs.readFileSync(path.resolve(__dirname, '..', 'src/styles/global.css'), 'utf8');
const SHELL_CSS = fs.readFileSync(path.resolve(__dirname, '..', 'src/styles/shell.css'), 'utf8');
const CHAT_CSS = fs.readFileSync(path.resolve(__dirname, '..', 'src/chat/styles.css'), 'utf8');
const CHAT_PAGE_CSS = fs.readFileSync(path.resolve(__dirname, '..', 'src/chat/page.css'), 'utf8');

function extractBlock(pattern: RegExp): Record<string, string> {
  const match = GLOBAL_CSS.match(pattern);
  if (!match) throw new Error(`Missing CSS block: ${pattern}`);
  const block: Record<string, string> = {};
  for (const declaration of match[1].matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    block[`--${declaration[1]}`] = declaration[2].trim().replace(/\s+/g, ' ').toLowerCase();
  }
  return block;
}

const lightBlock = extractBlock(/(?:^|\n):root\s*\{([\s\S]*?)\n\}/);
const darkBlock = extractBlock(/:root\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/);
const fallbackBlock = extractBlock(/:root:not\(\[data-theme\]\)\s*\{([\s\S]*?)\n\}/);

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

describe('theme palettes', () => {
  it('defines identical fields in light and dark themes', () => {
    expect(Object.keys(darkTheme).sort()).toEqual(Object.keys(lightTheme).sort());
  });

  it('uses the shared base scale', () => {
    for (const palette of [lightTheme, darkTheme]) {
      expect(palette.fontSize).toBe(14);
      expect(palette.controlHeight).toBe(32);
      expect(palette.borderRadius).toBe(8);
      expect(palette.fontFamily).toContain('-apple-system');
    }
  });

  it('pins the specified light values', () => {
    expect(lightTheme).toMatchObject({
      colorPrimary: '#34322E',
      BgBase: '#EFEFEE',
      BgLayout: '#EFEFEE',
      BgContainer: '#FFFFFF',
      Border: '#D8D7D4',
      Text: '#34322E',
      TextTertiary: '#73726C',
      Error: '#DC2626',
      Link: '#2C84DC',
      Success: '#48B96C',
    });
  });

  it('pins the specified dark values', () => {
    expect(darkTheme).toMatchObject({
      colorPrimary: '#F4EEE7',
      BgBase: '#1F1F1F',
      BgContainer: '#1F1F1F',
      BgLayout: '#2A2A2A',
      BgElevated: '#262626',
      Border: '#FFFFFF1A',
      BorderSecondary: '#FFFFFF0F',
      Text: '#F4EEE7',
      TextTertiary: '#A8A6A0',
      Error: '#FF6B6B',
      Link: '#E9C7AA',
      Success: '#48B96C',
    });
  });

  it('pins the glass tints for both themes', () => {
    expect(lightTheme).toMatchObject({
      GlassChromeTint: '#EFEFEE9C',
      GlassChatTint: '#EFEFEEB8',
      GlassEdge: '#FFFFFFB3',
      GlassHighlight: '#FFFFFF66',
    });
    expect(darkTheme).toMatchObject({
      GlassChromeTint: '#1F1F1F9C',
      GlassChatTint: '#1F1F1FB8',
      GlassEdge: '#FFFFFF24',
      GlassHighlight: '#FFFFFF1A',
    });
  });
});

describe('css variable contract', () => {
  it('keeps light CSS variables in sync with lightTheme', () => {
    for (const [cssVar, key] of Object.entries(CSS_VAR_MAP)) {
      expect(lightBlock[cssVar], `${cssVar} (light)`).toBe(normalize(lightTheme[key]));
    }
  });

  it('keeps dark CSS variables in sync with darkTheme', () => {
    for (const [cssVar, key] of Object.entries(CSS_VAR_MAP)) {
      expect(darkBlock[cssVar], `${cssVar} (dark)`).toBe(normalize(darkTheme[key]));
    }
  });

  it('keeps the first-paint fallback identical to the explicit dark block', () => {
    for (const [cssVar] of Object.entries(CSS_VAR_MAP)) {
      expect(fallbackBlock[cssVar], `${cssVar} (fallback)`).toBe(darkBlock[cssVar]);
    }
  });

  it('defines the required interaction, tooltip, and motion variables in both blocks', () => {
    for (const cssVar of [
      '--interactive-hover',
      '--selection-bg',
      '--brand-tooltip',
      '--motion-duration-fast',
      '--motion-duration-base',
      '--motion-ease-standard',
    ]) {
      expect(lightBlock[cssVar], `${cssVar} (light)`).toBeTruthy();
      expect(darkBlock[cssVar], `${cssVar} (dark)`).toBeTruthy();
    }
  });
});

describe('glass surface wiring', () => {
  it('tints the chrome bands only under the window-glass class', () => {
    expect(SHELL_CSS).toContain('body.window-glass #titleband');
    expect(SHELL_CSS).toContain('body.window-glass #nav-rail');
    expect(SHELL_CSS).toContain('body.window-glass .tab.active');
  });

  it('has an opaque reduced-transparency fallback for chrome and chat', () => {
    expect(SHELL_CSS).toContain('(prefers-reduced-transparency: reduce)');
    expect(CHAT_CSS).toContain('(prefers-reduced-transparency: reduce)');
    expect(CHAT_PAGE_CSS).toContain('body.chat-page.chat-glass');
  });

  it('makes the chat canvas transparent under data-glass', () => {
    expect(CHAT_CSS).toContain(".chat-root[data-glass='true']");
    expect(CHAT_CSS).toContain('--chat-canvas: transparent');
  });
});
