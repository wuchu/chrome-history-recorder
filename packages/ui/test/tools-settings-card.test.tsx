// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ToolCatalogSnapshot } from '../src/bridge/types';

const catalog: ToolCatalogSnapshot = {
  tools: [
    {
      name: 'navigate',
      label: 'Navigate',
      description: 'Open a URL in the browser tab',
      category: 'browser',
      access: 'write',
      enabled: true,
    },
    {
      name: 'read_file',
      label: 'Read file',
      description: 'Read a workspace file',
      category: 'workspace',
      access: 'read',
      enabled: true,
    },
  ],
  disabledTools: [],
};

const toolsList = vi.fn(async () => ({ ok: true, catalog }));
const toolsUpdate = vi.fn(async (disabled: string[]) => ({
  ok: true,
  catalog: {
    ...catalog,
    tools: catalog.tools.map((tool) => ({ ...tool, enabled: !disabled.includes(tool.name) })),
    disabledTools: disabled,
  },
}));
const onTools = vi.fn(() => () => undefined);

(globalThis as unknown as { window: { desktop: unknown } }).window.desktop = {
  toolsList,
  toolsUpdate,
  onTools,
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
  const { ToolsSettingsCard } = await import('../src/sections/settings/ToolsSettingsCard');
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<ToolsSettingsCard />);
  });
  return container;
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  vi.clearAllMocks();
});

describe('ToolsSettingsCard', () => {
  it('groups tools by category and shows access tags', async () => {
    const view = await render();
    expect(view.textContent).toContain('浏览器与 CDP');
    expect(view.textContent).toContain('AI 工作区');
    expect(view.textContent).toContain('已启用 2/2');
    expect(view.querySelectorAll('.tool-row')).toHaveLength(2);
    expect(view.textContent).toContain('写入');
    expect(view.textContent).toContain('只读');
  });

  it('persists a disabled tool', async () => {
    const view = await render();
    const switches = [...view.querySelectorAll<HTMLButtonElement>('.tool-row .ant-switch')];
    await act(async () => {
      switches[0].click();
    });
    expect(toolsUpdate).toHaveBeenCalledWith(['navigate']);
    expect(view.textContent).toContain('已启用 1/2');
  });

  it('reverts the optimistic toggle when the save fails', async () => {
    toolsUpdate.mockResolvedValueOnce({ ok: false, error: 'persist-failed' } as never);
    const view = await render();
    const switches = [...view.querySelectorAll<HTMLButtonElement>('.tool-row .ant-switch')];
    await act(async () => {
      switches[0].click();
    });
    expect(toolsUpdate).toHaveBeenCalledWith(['navigate']);
    expect(view.textContent).toContain('已启用 2/2');
    expect(switches[0].getAttribute('aria-checked')).toBe('true');
  });

  it('restores every tool from the summary card', async () => {
    const view = await render();
    const switches = [...view.querySelectorAll<HTMLButtonElement>('.tool-row .ant-switch')];
    await act(async () => {
      switches[0].click();
    });
    const restore = [...view.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.includes('全部启用')
    );
    expect(restore).toBeTruthy();
    await act(async () => {
      restore!.click();
    });
    expect(toolsUpdate).toHaveBeenLastCalledWith([]);
    expect(view.textContent).toContain('已启用 2/2');
  });
});
