import { describe, expect, it } from 'vitest';
import { CaptureSessionStore } from '../src/capture/session-store';

describe('CaptureSessionStore', () => {
  it('starts, records saves, and stops', () => {
    const snapshots: unknown[] = [];
    const store = new CaptureSessionStore((snapshot) => snapshots.push(snapshot));

    store.start({ pageUrl: 'https://example.com/', view: 'page' });
    store.setVideoMode('buffer-only');
    store.record({
      kind: 'image-saved',
      hash: 'a',
      size: 100,
      mimeType: 'image/png',
      sourceUrl: 'https://example.com/a.png',
    });
    store.record({
      kind: 'video-muxed',
      hash: 'b',
      size: 1000,
      mimeType: 'video/mp4',
      sourceUrl: 'https://example.com/b.mp4',
    });
    store.record({ kind: 'image-duplicate', hash: 'a', size: 100, mimeType: 'image/png' });
    store.record({ kind: 'video-skipped', url: 'https://example.com/c.mp4', reason: 'x' });
    store.stop();

    const snapshot = store.snapshot();
    expect(snapshot.status).toBe('stopped');
    expect(snapshot.videoMode).toBe('buffer-only');
    expect(snapshot.counters.saved).toBe(2);
    expect(snapshot.counters.bytesSaved).toBe(1100);
    expect(snapshot.counters.imagesSaved).toBe(1);
    expect(snapshot.counters.videosSaved).toBe(1);
    expect(snapshot.counters.videosMuxed).toBe(1);
    expect(snapshot.counters.duplicate).toBe(1);
    expect(snapshot.counters.skipped).toBe(1);
    expect(snapshot.recentItems).toHaveLength(3);
    expect(snapshots.length).toBeGreaterThan(1);
  });

  it('records target identity and the error reason for failed sessions', () => {
    const store = new CaptureSessionStore();
    store.start({
      pageUrl: 'https://example.com/watch',
      view: 'page',
      target: 'chrome',
      targetId: 'c3:t7',
      targetLabel: 'Chrome · Example',
    });
    const active = store.snapshot();
    expect(active).toMatchObject({
      status: 'active',
      target: 'chrome',
      targetId: 'c3:t7',
      targetLabel: 'Chrome · Example',
      errorReason: null,
    });

    store.stop('bridge-disconnected', 'error');
    const failed = store.snapshot();
    expect(failed.status).toBe('error');
    expect(failed.errorReason).toBe('bridge-disconnected');
    expect(failed.events.some((event) => event.kind === 'session-error')).toBe(true);
  });

  it('does not count unpaired tracks as complete videos', () => {
    const store = new CaptureSessionStore();
    store.start({ pageUrl: 'https://example.com/', view: 'page' });
    store.record({
      kind: 'video-saved',
      hash: 'v',
      size: 10,
      mimeType: 'video/mp4',
      trackKind: 'video',
      unpaired: true,
    });

    const snapshot = store.snapshot();
    expect(snapshot.counters.videosSaved).toBe(1);
    expect(snapshot.counters.videosComplete).toBe(0);
  });

  it('redacts signed source URLs in the event feed and recent items', () => {
    const store = new CaptureSessionStore();
    store.start({ pageUrl: 'https://example.com/', view: 'page' });
    store.record({
      kind: 'image-saved',
      hash: 'r',
      size: 10,
      mimeType: 'image/png',
      sourceUrl: 'https://example.com/a.png?token=secret&l=123',
    });

    const snapshot = store.snapshot();
    expect(snapshot.recentItems[0].sourceUrl).toBe('https://example.com/a.png?[redacted]');
    const event = snapshot.events.find((item) => item.kind === 'image-saved');
    expect(event?.sourceUrl).toBe('https://example.com/a.png?[redacted]');
  });
});
