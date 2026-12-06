// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const snapshot = {
  providers: [],
  activeProviderId: '',
  chatSelection: null,
  chat: {
    personality: { presetId: 'assistant', instructions: null },
    workingDir: null,
    defaultWorkingDir: '/tmp/workspace',
    agentsMdPresent: false,
  },
};

(globalThis as unknown as { window: { desktop: unknown } }).window.desktop = {
  agentConfigGet: vi.fn(async () => ({ ok: true, config: snapshot })),
  agentChatConfigSet: vi.fn(async () => ({ ok: true, config: snapshot })),
  agentPickWorkspace: vi.fn(async () => ({})),
  toolsList: vi.fn(async () => ({ ok: true, catalog: { tools: [], disabledTools: [] } })),
  toolsUpdate: vi.fn(async () => ({ ok: true, catalog: { tools: [], disabledTools: [] } })),
  onTools: vi.fn(() => () => undefined),
  skillsList: vi.fn(async () => ({
    ok: true,
    catalog: { root: null, skills: [], diagnostics: [] },
  })),
  skillsUpdate: vi.fn(async () => ({
    ok: true,
    catalog: { root: null, skills: [], diagnostics: [] },
  })),
  skillsImport: vi.fn(async () => ({ ok: true })),
  skillsRemove: vi.fn(async () => ({ ok: true })),
  onSkills: vi.fn(() => () => undefined),
};

let root: Root | null = null;
let container: HTMLDivElement | null = null;

beforeAll(() => {
  class FakeResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = FakeResizeObserver;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

async function render() {
  const { AiSettingsPane } = await import('../src/sections/settings/AiSettingsPane');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<AiSettingsPane />);
  });
  return container;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  document.body.innerHTML = '';
});

function subtab(view: HTMLElement, key: string) {
  const node = view.querySelector<HTMLElement>(`[data-testid="ai-subtab-${key}"]`);
  if (!node) throw new Error(`missing AI sub-tab ${key}`);
  return node;
}

describe('AiSettingsPane', () => {
  it('renders four AI sub-tabs with providers active', async () => {
    const view = await render();
    const labels = [...view.querySelectorAll('[data-testid="ai-subtabs"] [role="tab"]')].map(
      (node) => node.textContent
    );
    expect(labels).toEqual(['提供商', '助手', '工具', '技能']);
    const providers = view.querySelector('[data-testid="ai-subtab-providers"]')!;
    expect(providers.closest('[role="tab"]')?.getAttribute('aria-selected')).toBe('true');
    expect(view.querySelector('[data-testid="ai-subpane-providers"]')).not.toBeNull();
    expect(view.querySelector('[data-testid="ai-subpane-skills"]')).toBeNull();
  });

  it('lazily mounts tools and skills and has no Ollama visual pane', async () => {
    const view = await render();
    expect(view.querySelector('[data-testid="ai-subpane-tools"]')).toBeNull();
    expect(view.querySelector('[data-testid="ai-subtab-ollama-visual"]')).toBeNull();

    await act(async () => {
      subtab(view, 'skills').click();
    });
    expect(view.querySelector('[data-testid="ai-subpane-skills"]')).not.toBeNull();
    expect(view.textContent).toContain('技能库');
  });

  it('keeps drafts when switching AI sub-tabs', async () => {
    const view = await render();
    await act(async () => {
      subtab(view, 'assistant').click();
    });
    const input = view.querySelector<HTMLInputElement>(
      '[data-testid="ai-subpane-assistant"] input[placeholder="留空表示使用默认目录"]'
    );
    expect(input).not.toBeNull();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, '/tmp/custom-workspace');
      input!.dispatchEvent(new Event('input', { bubbles: true }));
    });

    await act(async () => {
      subtab(view, 'tools').click();
    });
    await act(async () => {
      subtab(view, 'assistant').click();
    });
    expect(
      view.querySelector<HTMLInputElement>(
        '[data-testid="ai-subpane-assistant"] input[placeholder="留空表示使用默认目录"]'
      )?.value
    ).toBe('/tmp/custom-workspace');
  });
});
