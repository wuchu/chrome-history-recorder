import { describe, expect, it, vi } from 'vitest';
import type { ChromeBridgeHost } from '../src/chrome-bridge/host';
import {
  CHROME_TOOL_MANIFESTS,
  createChromeTools,
  type ChromeCaptureBackend,
} from '../src/agent/tools/chrome-tools';
import type { CaptureTarget } from '../src/capture/target';
import type { MediaCandidate, PageScanResult } from '../src/capture/types';
import type { PiToolContext } from '../src/agent/pi/protocol';

const context: PiToolContext = {
  runId: 'run-1',
  toolCallId: 'call-1',
  signal: new AbortController().signal,
};

function fakeHost(overrides: Partial<ChromeBridgeHost> = {}): ChromeBridgeHost {
  return {
    hasConnection: () => true,
    listTabs: async () => [
      { id: 7, title: 'Example', url: 'https://example.com/', windowId: 1, active: true },
    ],
    activateTab: async () => undefined,
    ...overrides,
  } as unknown as ChromeBridgeHost;
}

function fakeTarget(tabId: number): CaptureTarget {
  return {
    kind: 'chrome',
    id: `c1:t${tabId}`,
    label: `Example (tab ${tabId})`,
    channel: {} as CaptureTarget['channel'],
    fetcher: {} as CaptureTarget['fetcher'],
    getUrl: () => 'https://example.com/',
    getTitle: () => 'Example',
  };
}

function fakeCapture(overrides: Partial<ChromeCaptureBackend> = {}): ChromeCaptureBackend {
  return {
    isActive: () => false,
    start: async () => undefined,
    stop: async () => undefined,
    scan: async () => ({
      candidates: [],
      totalFound: 0,
      skippedSmall: 0,
      skippedSvg: 0,
      skippedIframes: 0,
      capped: 0,
    }),
    saveSelected: async () => ({ saved: 0, duplicate: 0, failed: 0, skipped: 0 }),
    ...overrides,
  };
}

function candidate(id: string, kind: 'image' | 'video', url: string): MediaCandidate {
  return { id, kind, url, pageUrl: 'https://example.com/' };
}

function setup(
  options: {
    host?: ChromeBridgeHost | null;
    capture?: ChromeCaptureBackend | null;
  } = {}
) {
  const onCaptureStarted = vi.fn();
  const onCaptureStopped = vi.fn();
  const host = options.host === undefined ? fakeHost() : options.host;
  const capture = options.capture === undefined ? fakeCapture() : options.capture;
  const tools = createChromeTools({
    getHost: () => host,
    createTarget: (tabId) => fakeTarget(tabId),
    capture: () => capture,
    onCaptureStarted,
    onCaptureStopped,
  });
  return { tools, onCaptureStarted, onCaptureStopped };
}

describe('chrome bridge agent tools', () => {
  it('registers exactly the six bridge tools and no low-level primitives', () => {
    expect(CHROME_TOOL_MANIFESTS.map((tool) => tool.name)).toEqual([
      'chrome_tabs_list',
      'chrome_tab_activate',
      'chrome_capture_start',
      'chrome_capture_stop',
      'chrome_scan_page',
      'chrome_save_media',
    ]);
    const names = new Set(CHROME_TOOL_MANIFESTS.map((tool) => tool.name));
    for (const internal of ['cdp.send', 'page.eval', 'body.open']) {
      expect(names.has(internal)).toBe(false);
    }
  });

  it('fails with a disconnected error when no extension is connected', async () => {
    const { tools } = setup({ host: null });
    await expect(tools.handlers.chrome_tabs_list({}, context)).rejects.toThrow(/disconnected/);
    await expect(tools.handlers.chrome_capture_start({ tabId: 7 }, context)).rejects.toThrow(
      /disconnected/
    );
    const noConnection = fakeHost({ hasConnection: () => false });
    const second = setup({ host: noConnection });
    await expect(second.tools.handlers.chrome_scan_page({ tabId: 7 }, context)).rejects.toThrow(
      /disconnected/
    );
  });

  it('lists and activates Chrome tabs', async () => {
    const activateTab = vi.fn(async () => undefined);
    const { tools } = setup({ host: fakeHost({ activateTab }) });

    const listed = await tools.handlers.chrome_tabs_list({}, context);
    expect(listed.content[0]).toMatchObject({
      type: 'text',
      text: '7 · Example · https://example.com/ · active',
    });

    await tools.handlers.chrome_tab_activate({ tabId: 7 }, context);
    expect(activateTab).toHaveBeenCalledWith(7);
  });

  it('starts capture through the shared single-session backend', async () => {
    const start = vi.fn(async () => undefined);
    const { tools, onCaptureStarted } = setup({ capture: fakeCapture({ start }) });
    const result = await tools.handlers.chrome_capture_start({ tabId: 7 }, context);
    expect(start).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1:t7' }), 'agent');
    expect(onCaptureStarted).toHaveBeenCalledWith(7);
    expect(String(result.content[0]?.type === 'text' && result.content[0].text)).toContain(
      'Started capture'
    );
  });

  it('reports a harmless stop when no session is active', async () => {
    const stop = vi.fn(async () => undefined);
    const { tools, onCaptureStopped } = setup({
      capture: fakeCapture({ isActive: () => false, stop }),
    });
    const result = await tools.handlers.chrome_capture_stop({}, context);
    expect(stop).not.toHaveBeenCalled();
    expect(onCaptureStopped).not.toHaveBeenCalled();
    expect(result.details).toEqual({ active: false });
  });

  it('stops an active session', async () => {
    const stop = vi.fn(async () => undefined);
    const { tools, onCaptureStopped } = setup({
      capture: fakeCapture({ isActive: () => true, stop }),
    });
    await tools.handlers.chrome_capture_stop({}, context);
    expect(stop).toHaveBeenCalled();
    expect(onCaptureStopped).toHaveBeenCalled();
  });

  it('scans, filters, caps, and saves only cached candidate ids', async () => {
    const scanResult: PageScanResult = {
      candidates: [
        candidate('a', 'image', 'https://example.com/a.png'),
        candidate('b', 'video', 'https://example.com/b.mp4'),
        candidate('c', 'image', 'https://example.com/c.png'),
      ],
      totalFound: 3,
      skippedSmall: 0,
      skippedSvg: 0,
      skippedIframes: 0,
      capped: 0,
    };
    const saveSelected = vi.fn(async (target: CaptureTarget, picked: MediaCandidate[]) => {
      void target;
      return { saved: picked.length, duplicate: 0, failed: 0, skipped: 0 };
    });
    const { tools } = setup({
      capture: fakeCapture({ scan: async () => scanResult, saveSelected }),
    });

    const scanned = await tools.handlers.chrome_scan_page(
      { tabId: 7, kind: 'image', max: 1 },
      context
    );
    expect(scanned.details).toMatchObject({
      tabId: 7,
      totalFound: 3,
      candidates: [{ id: 0, url: 'https://example.com/a.png' }],
    });

    await tools.handlers.chrome_save_media({ tabId: 7, ids: [0] }, context);
    expect(saveSelected).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1:t7' }), [
      expect.objectContaining({ url: 'https://example.com/a.png' }),
    ]);
    await expect(tools.handlers.chrome_save_media({ tabId: 7, ids: [5] }, context)).rejects.toThrow(
      /not part of the latest scan/
    );
  });

  it('requires a scan before saving and rejects arbitrary ids', async () => {
    const { tools } = setup();
    await expect(tools.handlers.chrome_save_media({ tabId: 7, ids: [0] }, context)).rejects.toThrow(
      /chrome_scan_page must run/
    );
    await expect(
      tools.handlers.chrome_save_media({ tabId: 7, ids: ['https://evil.test/x'] }, context)
    ).rejects.toThrow(/non-negative integers/);
  });
});
