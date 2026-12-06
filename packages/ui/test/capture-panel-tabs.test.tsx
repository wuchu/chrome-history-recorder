// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureSessionSnapshot, TabsState } from '../src/bridge/types';

type Listener<T> = (value: T) => void;

const tabsListeners = new Set<Listener<TabsState>>();
const captureListeners = new Set<Listener<CaptureSessionSnapshot>>();
const snapshots = new Map<string, CaptureSessionSnapshot>();

function counters(saved: number) {
  return {
    saved,
    duplicate: 0,
    skipped: 0,
    failed: 0,
    bytesSaved: 0,
    imagesSaved: 0,
    videosSaved: 0,
    videosQueued: 0,
    videosDownloading: 0,
    videosComplete: 0,
    videosIncomplete: 0,
    videosMuxed: 0,
  };
}

function snapshot(tabId: string, saved: number): CaptureSessionSnapshot {
  return {
    tabId,
    status: 'active',
    startedAt: '2026-12-06T00:00:00.000Z',
    stoppedAt: null,
    errorReason: null,
    pageUrl: `https://example.com/${tabId}`,
    view: 'page',
    target: 'local',
    targetId: `view-${tabId}`,
    targetLabel: tabId,
    videoMode: 'off',
    gapFill: true,
    counters: counters(saved),
    events: [],
    recentItems: [],
  };
}

function tabs(activeTabId: string): TabsState {
  return {
    activeTabId,
    tabs: ['tab-a', 'tab-b'].map((id) => ({
      id,
      title: id,
      url: `https://example.com/${id}`,
      loading: false,
      canGoBack: false,
      canGoForward: false,
      error: null,
      active: id === activeTabId,
      closable: true,
      owner: 'user' as const,
      capturing: true,
    })),
  };
}

const api = {
  onTabs: (listener: Listener<TabsState>) => {
    tabsListeners.add(listener);
    return () => tabsListeners.delete(listener);
  },
  onCaptureState: (listener: Listener<CaptureSessionSnapshot>) => {
    captureListeners.add(listener);
    return () => captureListeners.delete(listener);
  },
  tabsGetState: vi.fn(async () => tabs('tab-a')),
  captureGetState: vi.fn(async (tabId?: string) => (tabId ? (snapshots.get(tabId) ?? null) : null)),
  captureStart: vi.fn(async () => ({ ok: true })),
  captureStop: vi.fn(async () => ({ ok: true })),
  captureSetVideoMode: vi.fn(async () => ({ ok: true })),
  captureSetGapFill: vi.fn(async () => ({ ok: true })),
  captureScan: vi.fn(async () => ({
    ok: true,
    result: {
      candidates: [
        {
          id: 'img-b',
          kind: 'img',
          url: 'https://example.com/tab-b/candidate.png',
          pageUrl: 'https://example.com/tab-b',
        },
      ],
      totalFound: 1,
    },
  })),
  captureSaveCandidates: vi.fn(async () => ({ ok: true, result: {} })),
};

let CapturePanel: typeof import('../src/capture/CapturePanel').CapturePanel;
let root: Root | null = null;
let host: HTMLDivElement | null = null;

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function renderPanel() {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<CapturePanel />);
  });
  await flush();
  await flush();
}

function text(): string {
  return host?.textContent ?? '';
}

function emitTabs(activeTabId: string) {
  act(() => {
    for (const listener of tabsListeners) listener(tabs(activeTabId));
  });
}

function emitCapture(value: CaptureSessionSnapshot) {
  act(() => {
    for (const listener of captureListeners) listener(value);
  });
}

beforeAll(async () => {
  (window as unknown as { desktop: unknown }).desktop = api;
  ({ CapturePanel } = await import('../src/capture/CapturePanel'));
});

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
  snapshots.clear();
  snapshots.set('tab-a', snapshot('tab-a', 1));
  snapshots.set('tab-b', snapshot('tab-b', 9));
  api.captureScan.mockClear();
  api.captureGetState.mockClear();
});

afterEach(() => {
  if (root) {
    act(() => root!.unmount());
    root = null;
  }
  host?.remove();
  host = null;
  tabsListeners.clear();
  captureListeners.clear();
  document.body.innerHTML = '';
});

describe('CapturePanel per-tab viewport', () => {
  it('renders only the active tab counters and ignores background updates', async () => {
    await renderPanel();
    expect(text()).toContain('保存 1');
    expect(text()).not.toContain('保存 9');

    emitCapture(snapshot('tab-b', 10));
    expect(text()).toContain('保存 1');
    expect(text()).not.toContain('保存 10');
  });

  it('re-targets when the active tab changes', async () => {
    await renderPanel();
    emitTabs('tab-b');
    await flush();
    expect(api.captureGetState).toHaveBeenCalledWith('tab-b');
    expect(text()).toContain('保存 9');
    expect(text()).not.toContain('保存 1');
  });

  it('keeps scan candidates scoped to their tab', async () => {
    await renderPanel();
    emitTabs('tab-b');
    await flush();

    const scan = Array.from(host!.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('抓取本页')
    );
    await act(async () => {
      scan?.click();
    });
    await flush();
    expect(text()).toContain('candidate.png');

    emitTabs('tab-a');
    await flush();
    expect(text()).not.toContain('candidate.png');
  });
});
