import { describe, expect, it } from 'vitest';
import { elideUrl } from '../src/shell/url-display';

describe('elideUrl', () => {
  it('drops the scheme, www, and trailing slash', () => {
    expect(elideUrl('https://www.example.com/')).toBe('example.com');
    expect(elideUrl('https://example.com/path/')).toBe('example.com/path');
  });

  it('keeps the path, query, hash, and port', () => {
    expect(elideUrl('http://localhost:3000/docs?q=1#top')).toBe('localhost:3000/docs?q=1#top');
  });

  it('leaves non-web and malformed values untouched', () => {
    expect(elideUrl('file:///tmp/page.html')).toBe('file:///tmp/page.html');
    expect(elideUrl('not a url')).toBe('not a url');
    expect(elideUrl('')).toBe('');
  });
});
