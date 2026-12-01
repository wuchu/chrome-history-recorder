import { describe, expect, it } from 'vitest';
import {
  isAllowedNavigationUrl,
  isVideoMode,
  normalizeNavigationUrl,
  sanitizeCandidates,
} from '../src/ipc/contract';

describe('normalizeNavigationUrl', () => {
  it('adds https for bare hosts', () => {
    expect(normalizeNavigationUrl('example.com')).toBe('https://example.com/');
  });

  it('keeps http and https URLs', () => {
    expect(normalizeNavigationUrl('http://example.com/path')).toBe('http://example.com/path');
    expect(normalizeNavigationUrl('https://example.com/path')).toBe('https://example.com/path');
  });

  it('supports localhost with a port', () => {
    expect(normalizeNavigationUrl('localhost:3000')).toBe('https://localhost:3000/');
  });

  it('rejects non-web schemes', () => {
    expect(normalizeNavigationUrl('file:///etc/passwd')).toBeNull();
    expect(normalizeNavigationUrl('javascript:alert(1)')).toBeNull();
  });

  it('rejects empty and malformed input', () => {
    expect(normalizeNavigationUrl('')).toBeNull();
    expect(normalizeNavigationUrl('   ')).toBeNull();
    expect(normalizeNavigationUrl('not a url')).toBeNull();
  });
});

describe('isAllowedNavigationUrl', () => {
  it('mirrors normalization', () => {
    expect(isAllowedNavigationUrl('example.com')).toBe(true);
    expect(isAllowedNavigationUrl('file:///etc/passwd')).toBe(false);
  });
});

describe('isVideoMode', () => {
  it('accepts only supported modes', () => {
    expect(isVideoMode('off')).toBe(true);
    expect(isVideoMode('re-download')).toBe(true);
    expect(isVideoMode('buffer-only')).toBe(true);
    expect(isVideoMode('auto')).toBe(false);
    expect(isVideoMode(null)).toBe(false);
  });
});

describe('sanitizeCandidates', () => {
  it('keeps well-formed candidates and drops junk', () => {
    const result = sanitizeCandidates([
      {
        id: 'img:https://example.com/a.png',
        kind: 'img',
        url: 'https://example.com/a.png',
        pageUrl: 'https://example.com/',
        width: 100,
        height: 200,
      },
      { kind: 'img', url: 42 },
      null,
    ]);

    expect(result).toEqual([
      {
        id: 'img:https://example.com/a.png',
        kind: 'img',
        url: 'https://example.com/a.png',
        pageUrl: 'https://example.com/',
        width: 100,
        height: 200,
        label: undefined,
        mimeType: undefined,
      },
    ]);
  });

  it('rejects non-arrays and empty lists', () => {
    expect(sanitizeCandidates(null)).toBeNull();
    expect(sanitizeCandidates([])).toBeNull();
  });
});
