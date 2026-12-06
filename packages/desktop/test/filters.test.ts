import { describe, expect, it } from 'vitest';
import {
  detectTrackKind,
  evaluateVideoResponse,
  inferMimeType,
  parseContentRange,
  parseDataUrl,
  resolveMimeType,
} from '../src/capture/filters';
import { DEFAULT_CAPTURE_CONFIG } from '../src/capture/types';

describe('mime helpers', () => {
  it('infers mime types from extensions', () => {
    expect(inferMimeType('https://example.com/a.png')).toBe('image/png');
    expect(inferMimeType('https://example.com/a.mp4')).toBe('video/mp4');
    expect(inferMimeType('https://example.com/a.unknown')).toBeNull();
  });

  it('prefers a specific header over a generic one', () => {
    expect(resolveMimeType('application/octet-stream', 'video/mp4', 'https://example.com/a')).toBe(
      'video/mp4'
    );
    expect(resolveMimeType('image/webp', 'image/png', 'https://example.com/a')).toBe('image/webp');
  });

  it('detects separate MSE tracks from URL hints', () => {
    expect(
      detectTrackKind('https://v95.douyinvod.com/x/media-audio-und-mp4a/?a=1', 'video/mp4')
    ).toBe('audio');
    expect(detectTrackKind('https://v95.douyinvod.com/x/media-video-hvc1/?a=1', 'video/mp4')).toBe(
      'video'
    );
    expect(detectTrackKind('https://example.com/movie.mp4', 'video/mp4')).toBe('av');
  });
});

describe('resource parsing', () => {
  it('parses Content-Range', () => {
    expect(parseContentRange({ 'content-range': 'bytes 0-99/1000' })).toEqual({
      start: 0,
      end: 99,
      total: 1000,
    });
    expect(parseContentRange({})).toBeNull();
  });

  it('parses base64 and plain data URLs', () => {
    expect(parseDataUrl('data:text/plain;base64,aGVsbG8=')).toEqual({
      mimeType: 'text/plain',
      bytes: Buffer.from('hello'),
    });
    expect(parseDataUrl('data:text/plain,hello%20world')).toEqual({
      mimeType: 'text/plain',
      bytes: Buffer.from('hello world'),
    });
    expect(parseDataUrl('https://example.com/a.png')).toBeNull();
  });
});

describe('evaluateVideoResponse', () => {
  const config = { ...DEFAULT_CAPTURE_CONFIG, videoMode: 'buffer-only' as const };

  it('accepts a normal video response', () => {
    const result = evaluateVideoResponse({
      url: 'https://example.com/movie.mp4',
      mimeType: 'video/mp4',
      status: 200,
      headers: { 'content-length': '5000000' },
      contentLength: 5_000_000,
      config,
      seenUrls: new Set(),
    });
    expect(result.eligible).toBe(true);
    expect(result.totalSize).toBe(5_000_000);
  });

  it('rejects streaming segments and playlists', () => {
    expect(
      evaluateVideoResponse({
        url: 'https://example.com/seg.m4s',
        mimeType: 'video/mp4',
        status: 200,
        headers: {},
        contentLength: 5_000_000,
        config,
        seenUrls: new Set(),
      }).reason
    ).toBe('streaming-segment');

    expect(
      evaluateVideoResponse({
        url: 'https://example.com/manifest.m3u8',
        mimeType: 'application/vnd.apple.mpegurl',
        status: 200,
        headers: {},
        contentLength: 100,
        config,
        seenUrls: new Set(),
      }).eligible
    ).toBe(false);
  });

  it('honors the capture-videos switch and enabled MIME allowlist', () => {
    const base = {
      url: 'https://example.com/movie.mp4',
      mimeType: 'video/mp4',
      status: 200,
      headers: { 'content-length': '5000000' },
      contentLength: 5_000_000,
      seenUrls: new Set<string>(),
    };
    expect(
      evaluateVideoResponse({ ...base, config: { ...config, captureVideos: false } })
    ).toMatchObject({ eligible: false, silent: true });
    expect(
      evaluateVideoResponse({
        ...base,
        config: { ...config, enabledVideoTypes: ['video/webm'] },
      })
    ).toMatchObject({ eligible: false, reason: 'video-type-disabled' });
    expect(
      evaluateVideoResponse({
        ...base,
        config: { ...config, enabledVideoTypes: ['video/mp4'] },
      }).eligible
    ).toBe(true);
  });

  it('rejects oversized videos and seen URLs', () => {
    expect(
      evaluateVideoResponse({
        url: 'https://example.com/huge.mp4',
        mimeType: 'video/mp4',
        status: 200,
        headers: { 'content-length': String(config.maxVideoBytes + 1) },
        contentLength: config.maxVideoBytes + 1,
        config,
        seenUrls: new Set(),
      }).reason
    ).toBe('video-too-large');

    expect(
      evaluateVideoResponse({
        url: 'https://example.com/movie.mp4',
        mimeType: 'video/mp4',
        status: 200,
        headers: {},
        contentLength: 5_000_000,
        config,
        seenUrls: new Set(['https://example.com/movie.mp4']),
      }).eligible
    ).toBe(false);
  });
});
