import { describe, expect, it, vi } from 'vitest';
import { CaptureManager } from '../src/capture/capture-manager';
import type { CaptureSink } from '../src/capture/types';
import type { CaptureTarget } from '../src/capture/target';

function fakeTarget(url: string, id = 't1'): CaptureTarget {
  return {
    kind: 'local',
    id,
    label: 'Example',
    channel: {
      attach: async () => undefined,
      detach: async () => undefined,
      sendCommand: async () => undefined,
      onMessage: () => () => undefined,
      onDetach: () => () => undefined,
      readBody: async () => ({ bytes: Buffer.alloc(0), via: 'test' }),
    },
    fetcher: {
      getUrl: () => url,
      getTitle: () => 'Example',
      executeJavaScript: async () => undefined,
      fetch: async () => {
        throw new Error('unused');
      },
      fetchBytes: async () => Buffer.alloc(0),
      fetchRange: async () => ({ status: 206, bytes: Buffer.alloc(0) }),
    },
    getUrl: () => url,
    getTitle: () => 'Example',
  };
}

function manager(sink: CaptureSink = { save: vi.fn() }): CaptureManager {
  return new CaptureManager({
    sink,
    muxer: { mux: async () => Buffer.alloc(0) },
  });
}

describe('CaptureManager video mode precedence', () => {
  it('derives the mode from the page host when no session override exists', async () => {
    const capture = manager();
    capture.setVideoModeDefaults('off', { 'example.com': 'buffer-only' });
    await capture.start('tab-a', fakeTarget('https://example.com/watch'), 'page');
    expect(capture.getSnapshot('tab-a')?.videoMode).toBe('buffer-only');
    await capture.stop('tab-a');
  });

  it('keeps an explicit panel choice over the host default for that session', async () => {
    const capture = manager();
    capture.setVideoModeDefaults('off', { 'example.com': 'buffer-only' });
    capture.setVideoMode('tab-a', 're-download');
    await capture.start('tab-a', fakeTarget('https://example.com/watch'), 'page');
    expect(capture.getSnapshot('tab-a')?.videoMode).toBe('re-download');
    await capture.stop('tab-a');
  });

  it('re-derives host defaults after the explicit session ends', async () => {
    const capture = manager();
    capture.setVideoModeDefaults('off', { 'example.com': 'buffer-only' });
    capture.setVideoMode('tab-a', 're-download');
    await capture.start('tab-a', fakeTarget('https://example.com/watch'), 'page');
    await capture.stop('tab-a');
    await capture.start('tab-a', fakeTarget('https://example.com/watch'), 'page');
    expect(capture.getSnapshot('tab-a')?.videoMode).toBe('buffer-only');
    await capture.stop('tab-a');
  });

  it('keeps per-tab overrides isolated across concurrent sessions', async () => {
    const capture = manager();
    capture.setVideoModeDefaults('off', { 'example.com': 'buffer-only' });
    capture.setVideoMode('tab-a', 're-download');
    await capture.start('tab-a', fakeTarget('https://example.com/watch', 'view-a'), 'page');
    await capture.start('tab-b', fakeTarget('https://example.com/watch', 'view-b'), 'page');
    expect(capture.getSnapshot('tab-a')?.videoMode).toBe('re-download');
    expect(capture.getSnapshot('tab-b')?.videoMode).toBe('buffer-only');
    await capture.stopAll();
  });
});

describe('CaptureManager shared configuration', () => {
  it('applies the gap-fill default to active tabs without an override', async () => {
    const capture = manager();
    await capture.start('tab-a', fakeTarget('https://example.com/a', 'view-a'), 'page');
    await capture.start('tab-b', fakeTarget('https://example.com/b', 'view-b'), 'page');
    capture.setGapFillDefault(false);
    expect(capture.getSnapshot('tab-a')?.gapFill).toBe(false);
    expect(capture.getSnapshot('tab-b')?.gapFill).toBe(false);
    await capture.stopAll();
  });

  it('keeps a per-tab gap-fill override when the default changes', async () => {
    const capture = manager();
    capture.setGapFill('tab-a', true);
    await capture.start('tab-a', fakeTarget('https://example.com/a', 'view-a'), 'page');
    await capture.start('tab-b', fakeTarget('https://example.com/b', 'view-b'), 'page');
    capture.setGapFillDefault(false);
    expect(capture.getSnapshot('tab-a')?.gapFill).toBe(true);
    expect(capture.getSnapshot('tab-b')?.gapFill).toBe(false);
    await capture.stopAll();
  });

  it('applies changed global video defaults to active tabs without an override', async () => {
    const capture = manager();
    await capture.start('tab-a', fakeTarget('https://example.com/a', 'view-a'), 'page');
    capture.setVideoModeDefaults('buffer-only', {});
    expect(capture.getSnapshot('tab-a')?.videoMode).toBe('buffer-only');
    await capture.stopAll();
  });
});

describe('CaptureManager per-tab sessions', () => {
  it('runs sessions concurrently and stops only the requested tab', async () => {
    const capture = manager();
    await capture.start('tab-a', fakeTarget('https://example.com/a', 'view-a'), 'page');
    await capture.start('tab-b', fakeTarget('https://example.com/b', 'view-b'), 'page');

    expect(capture.isCapturing('tab-a')).toBe(true);
    expect(capture.isCapturing('tab-b')).toBe(true);
    expect(capture.capturingTabIds().sort()).toEqual(['tab-a', 'tab-b']);

    await capture.stop('tab-a');
    expect(capture.isCapturing('tab-a')).toBe(false);
    expect(capture.isCapturing('tab-b')).toBe(true);
    expect(capture.getSnapshot('tab-a')?.status).toBe('stopped');
    expect(capture.getSnapshot('tab-b')?.status).toBe('active');
    await capture.stopAll();
  });

  it('is idempotent for a tab that is already capturing', async () => {
    const capture = manager();
    const target = fakeTarget('https://example.com/watch', 'view-a');
    await capture.start('tab-a', target, 'page');
    const before = capture.getSnapshot('tab-a');
    await capture.start('tab-a', target, 'page');
    const after = capture.getSnapshot('tab-a');
    expect(after?.startedAt).toBe(before?.startedAt);
    await capture.stopAll();
  });

  it('discards a tab runner and its snapshot on dispose', async () => {
    const capture = manager();
    await capture.start('tab-a', fakeTarget('https://example.com/a', 'view-a'), 'page');
    await capture.dispose('tab-a');
    expect(capture.getSnapshot('tab-a')).toBeNull();
    expect(capture.capturingTabIds()).toEqual([]);
  });

  it('attributes state callbacks to their owning tab', async () => {
    const snapshots: string[] = [];
    const capture = new CaptureManager({
      sink: { save: vi.fn() },
      muxer: { mux: async () => Buffer.alloc(0) },
      onState: (snapshot) => snapshots.push(`${snapshot.tabId}:${snapshot.status}`),
    });
    await capture.start('tab-a', fakeTarget('https://example.com/a', 'view-a'), 'page');
    await capture.start('tab-b', fakeTarget('https://example.com/b', 'view-b'), 'page');
    expect(snapshots).toContain('tab-a:active');
    expect(snapshots).toContain('tab-b:active');
    await capture.stopAll();
  });
});
