import { describe, expect, it } from 'vitest';
import { parseBrowserSession, serializeBrowserSession } from '../src/browser/session-store';

describe('browser session store', () => {
  it('serializes http(s) pages and clamps the active index', () => {
    expect(
      serializeBrowserSession(
        ['https://example.com/a', 'file:///tmp/x', 'http://localhost:8080/b'],
        5
      )
    ).toEqual({
      version: 2,
      pages: ['https://example.com/a', 'http://localhost:8080/b'],
      activePageIndex: 1,
    });
  });

  it('parses valid state and drops unsafe pages', () => {
    expect(
      parseBrowserSession({
        version: 1,
        pages: ['https://a.test/', 'javascript:alert(1)', 'https://b.test/'],
        activePageIndex: 9,
      })
    ).toEqual({
      version: 2,
      pages: ['https://a.test/', 'https://b.test/'],
      activePageIndex: 1,
    });
  });

  it('rejects malformed or empty state', () => {
    expect(parseBrowserSession(null)).toBeNull();
    expect(parseBrowserSession({ version: 3, pages: ['https://a.test/'] })).toBeNull();
    expect(parseBrowserSession({ version: 1, pages: [] })).toBeNull();
    expect(parseBrowserSession({ version: 1, pages: ['file:///x'] })).toBeNull();
  });

  it('caps restored pages at 20', () => {
    const pages = Array.from({ length: 30 }, (_, index) => `https://example.com/${index}`);
    expect(serializeBrowserSession(pages, 0).pages).toHaveLength(20);
  });
});
