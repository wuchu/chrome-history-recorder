// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AutomationTaskView } from '../src/bridge/types';

const api = {
  automationsList: vi.fn(),
  automationsCreate: vi.fn(),
  automationsUpdate: vi.fn(),
  automationsDelete: vi.fn(),
  automationsRun: vi.fn(),
  copilotListModels: vi.fn(),
  copilotSwitchThread: vi.fn(),
  appSetPanelState: vi.fn(),
  onAutomations: vi.fn(() => () => undefined),
};

function task(overrides: Partial<AutomationTaskView> = {}): AutomationTaskView {
  return {
    id: 'task-1',
    threadId: 'thread-1',
    name: '每日媒体摘要',
    prompt: '总结最近抓取的媒体',
    providerId: 'p1',
    modelId: 'm1',
    triggers: [{ kind: 'interval', minutes: 60 }],
    enabled: true,
    toolPolicy: 'workspace-readonly',
    seedKey: null,
    createdAt: 1,
    updatedAt: 1,
    nextRunAt: Date.now() + 60_000,
    providerName: 'Local',
    modelName: 'Model A',
    lastRun: null,
    ...overrides,
  };
}

let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function renderPage() {
  const { AutomationsPage } = await import('../src/sections/automations/AutomationsPage');
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<AutomationsPage />);
  });
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function text(): string {
  return host?.textContent ?? '';
}

function button(label: string): HTMLButtonElement | undefined {
  return Array.from(host?.querySelectorAll('button') ?? []).find((entry) =>
    entry.textContent?.includes(label)
  );
}

beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia =
    window.matchMedia ||
    ((query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList);
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;

  api.automationsList.mockResolvedValue({ ok: true, tasks: [] });
  api.copilotListModels.mockResolvedValue({ ok: true, models: [] });
  api.automationsRun.mockResolvedValue({ ok: true, reason: 'ok' });
  api.copilotSwitchThread.mockResolvedValue({ ok: true });
  api.appSetPanelState.mockResolvedValue({ ok: true });
  api.onAutomations.mockReturnValue(() => undefined);
  window.desktop = api as unknown as typeof window.desktop;
});

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  host?.remove();
  host = null;
  vi.clearAllMocks();
  document.body.innerHTML = '';
});

describe('AutomationsPage', () => {
  it('shows an empty state with a create action', async () => {
    await renderPage();
    expect(text()).toContain('还没有自动任务');
    expect(button('创建第一个任务')).toBeTruthy();
  });

  it('lists tasks and dims disabled ones', async () => {
    const enabled = task();
    const disabled = task({ id: 'task-2', threadId: 'thread-2', name: '停用任务', enabled: false });
    api.automationsList.mockResolvedValue({ ok: true, tasks: [enabled, disabled] });

    await renderPage();

    expect(text()).toContain('每日媒体摘要');
    expect(text()).toContain('停用任务');
    expect(text()).toContain('每 60 分钟');
    expect(text()).toContain('已停用');
    expect(host?.querySelectorAll('.automation-row.is-disabled')).toHaveLength(1);
  });

  it('runs a task and opens its conversation', async () => {
    api.automationsList.mockResolvedValue({ ok: true, tasks: [task()] });
    await renderPage();

    await act(async () => {
      button('立即运行')?.click();
    });
    expect(api.automationsRun).toHaveBeenCalledWith('task-1');

    await act(async () => {
      button('打开会话')?.click();
    });
    expect(api.copilotSwitchThread).toHaveBeenCalledWith('thread-1');
    expect(api.appSetPanelState).toHaveBeenCalledWith('chat', true);
  });

  it('marks seeded defaults and hides their delete action', async () => {
    const seeded = task({ seedKey: 'classify', name: '自动打标签' });
    const custom = task({ id: 'task-2', threadId: 'thread-2', name: '普通任务' });
    api.automationsList.mockResolvedValue({ ok: true, tasks: [seeded, custom] });

    await renderPage();

    expect(text()).toContain('默认');
    expect(
      Array.from(host?.querySelectorAll('button') ?? []).filter((entry) =>
        entry.textContent?.replace(/\s/g, '').includes('删除')
      )
    ).toHaveLength(1);
  });

  it('warns when the selected model appears text-only', async () => {
    api.copilotListModels.mockResolvedValue({
      ok: true,
      models: [
        {
          providerId: 'p1',
          providerName: 'Local',
          modelId: 'text-only',
          label: 'Local · Text',
          vision: false,
        },
      ],
    });
    await renderPage();

    await act(async () => {
      button('创建第一个任务')?.click();
    });

    expect(document.body.textContent).toContain('该模型可能不支持图像输入');
  });
});
