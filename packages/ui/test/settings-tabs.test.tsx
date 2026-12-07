// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  SETTINGS_TAB_KEYS,
  SETTINGS_TAB_LABELS,
  SettingsTabs,
} from '../src/sections/settings/SettingsTabs';
import { SOURCE_LOCALE, translate } from 'i18n';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function render() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(
      <SettingsTabs
        general={
          <>
            <div data-testid="general-card">general</div>
            <input data-testid="general-draft" defaultValue="" />
          </>
        }
        ai={<div data-testid="ai-card">ai</div>}
        capture={<div data-testid="capture-card">capture</div>}
        storage={<div data-testid="storage-card">storage</div>}
        diagnostics={<div data-testid="diagnostics-card">diagnostics</div>}
      />
    );
  });
  return container;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
});

function tab(view: HTMLElement, key: string) {
  const node = view.querySelector<HTMLElement>(`[data-testid="settings-tab-${key}"]`);
  if (!node) throw new Error(`missing tab ${key}`);
  return node;
}

describe('SettingsTabs', () => {
  it('renders the five tabs in order with the general tab active', () => {
    const view = render();
    expect(SETTINGS_TAB_KEYS).toEqual(['general', 'ai', 'capture', 'storage', 'diagnostics']);
    const labels = [...view.querySelectorAll('[role="tab"]')].map((node) => node.textContent);
    expect(labels).toEqual(
      SETTINGS_TAB_KEYS.map((key) => translate(SOURCE_LOCALE, SETTINGS_TAB_LABELS[key]))
    );

    const general = view.querySelector('[data-testid="settings-tab-general"]')!;
    expect(general.closest('[role="tab"]')?.getAttribute('aria-selected')).toBe('true');
    expect(view.querySelector('[data-testid="settings-pane-general"]')).not.toBeNull();
    expect(view.querySelector('[data-testid="general-card"]')).not.toBeNull();
  });

  it('lazily renders panes and keeps visited panes mounted', () => {
    const view = render();
    expect(view.querySelector('[data-testid="settings-pane-ai"]')).toBeNull();
    expect(view.querySelector('[data-testid="ai-card"]')).toBeNull();

    act(() => tab(view, 'ai').click());
    expect(view.querySelector('[data-testid="settings-pane-ai"]')).not.toBeNull();
    expect(view.querySelector('[data-testid="ai-card"]')?.textContent).toBe('ai');
    expect(view.querySelector('[data-testid="settings-pane-capture"]')).toBeNull();

    act(() => tab(view, 'capture').click());
    expect(view.querySelector('[data-testid="capture-card"]')?.textContent).toBe('capture');
  });

  it('preserves drafts when switching between tabs', () => {
    const view = render();
    const draft = view.querySelector<HTMLInputElement>('[data-testid="general-draft"]')!;
    act(() => {
      draft.value = 'half-typed';
    });

    act(() => tab(view, 'ai').click());
    act(() => tab(view, 'general').click());

    expect(view.querySelector<HTMLInputElement>('[data-testid="general-draft"]')?.value).toBe(
      'half-typed'
    );
  });
});
