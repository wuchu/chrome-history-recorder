import { describe, expect, it } from 'vitest';
import { hostMatchesSuffix, resolveVideoCaptureMode } from '../src/capture/video-mode';

describe('resolveVideoCaptureMode', () => {
  it('falls back to the default mode when nothing matches', () => {
    expect(resolveVideoCaptureMode('https://example.com/watch', 'off', undefined)).toBe('off');
    expect(
      resolveVideoCaptureMode('not a url', 're-download', { 'example.com': 'buffer-only' })
    ).toBe('re-download');
  });

  it('matches suffix hosts and prefers the most specific override', () => {
    const byHost = {
      'example.com': 'buffer-only' as const,
      'v.example.com': 're-download' as const,
      'other.test': 'buffer-only' as const,
    };
    expect(resolveVideoCaptureMode('https://example.com/a', 'off', byHost)).toBe('buffer-only');
    expect(resolveVideoCaptureMode('https://cdn.example.com/a', 'off', byHost)).toBe('buffer-only');
    expect(resolveVideoCaptureMode('https://v.example.com/a', 'off', byHost)).toBe('re-download');
    expect(resolveVideoCaptureMode('https://sub.v.example.com/a', 'off', byHost)).toBe(
      're-download'
    );
    expect(resolveVideoCaptureMode('https://example.com.evil.test/a', 'off', byHost)).toBe('off');
  });

  it('ignores invalid override values', () => {
    const byHost = { 'example.com': 'off' as never };
    expect(resolveVideoCaptureMode('https://example.com/a', 'buffer-only', byHost)).toBe(
      'buffer-only'
    );
  });

  it('normalizes wildcard suffixes', () => {
    expect(hostMatchesSuffix('v.example.com', '*.example.com')).toBe(true);
    expect(hostMatchesSuffix('example.com', 'example.com')).toBe(true);
    expect(hostMatchesSuffix('badexample.com', 'example.com')).toBe(false);
  });
});
