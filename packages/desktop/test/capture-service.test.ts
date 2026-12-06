import { describe, expect, it, vi } from 'vitest';
import { CaptureService } from '../src/capture/capture-service';
import type { CaptureSink } from '../src/capture/types';
import type { CaptureTarget } from '../src/capture/target';

function fakeTarget(url: string): CaptureTarget {
  return {
    kind: 'chrome',
    id: 'c1:t1',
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

function service(sink: CaptureSink = { save: vi.fn() }): CaptureService {
  return new CaptureService({
    sink,
    muxer: { mux: async () => Buffer.alloc(0) },
  });
}

describe('CaptureService video mode precedence', () => {
  it('derives the mode from the page host when no session override exists', async () => {
    const capture = service();
    capture.setVideoModeDefaults('off', { 'example.com': 'buffer-only' });
    await capture.start(fakeTarget('https://example.com/watch'), 'page');
    expect(capture.getSnapshot().videoMode).toBe('buffer-only');
    await capture.stop();
  });

  it('keeps an explicit panel choice over the host default for that session', async () => {
    const capture = service();
    capture.setVideoModeDefaults('off', { 'example.com': 'buffer-only' });
    capture.setVideoMode('re-download');
    await capture.start(fakeTarget('https://example.com/watch'), 'page');
    expect(capture.getSnapshot().videoMode).toBe('re-download');
    await capture.stop();
  });

  it('re-derives host defaults after the explicit session ends', async () => {
    const capture = service();
    capture.setVideoModeDefaults('off', { 'example.com': 'buffer-only' });
    capture.setVideoMode('re-download');
    await capture.start(fakeTarget('https://example.com/watch'), 'page');
    await capture.stop();
    await capture.start(fakeTarget('https://example.com/watch'), 'page');
    expect(capture.getSnapshot().videoMode).toBe('buffer-only');
    await capture.stop();
  });
});
