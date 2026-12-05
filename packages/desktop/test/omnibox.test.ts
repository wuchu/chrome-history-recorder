import { describe, expect, it } from 'vitest';
import {
  friendlyUrl,
  hostOf,
  isValidSearchTemplate,
  resolveOmniboxInput,
} from '../src/browser/omnibox';

function queryOf(target: ReturnType<typeof resolveOmniboxInput>): string | null {
  if (target.kind !== 'search') return null;
  return new URL(target.url).searchParams.get('q');
}

describe('resolveOmniboxInput', () => {
  it('searches phrases with Google by default', () => {
    const target = resolveOmniboxInput('天气 北京');
    expect(target.kind).toBe('search');
    expect(queryOf(target)).toBe('天气 北京');
    if (target.kind === 'search') {
      expect(target.disposition).toBe('current');
      expect(target.url.startsWith('https://www.google.com/search?q=')).toBe(true);
    }
  });

  it('keeps explicit http and https URLs', () => {
    expect(resolveOmniboxInput('https://example.com/path')).toEqual({
      kind: 'url',
      url: 'https://example.com/path',
      disposition: 'current',
    });
    expect(resolveOmniboxInput('http://example.com/')).toEqual({
      kind: 'url',
      url: 'http://example.com/',
      disposition: 'current',
    });
  });

  it('adds https to bare hostnames', () => {
    const target = resolveOmniboxInput('example.com/path');
    expect(target).toEqual({
      kind: 'url',
      url: 'https://example.com/path',
      disposition: 'current',
    });
  });

  it('uses http for localhost and IP addresses', () => {
    expect(resolveOmniboxInput('localhost:3000')).toMatchObject({
      kind: 'url',
      url: 'http://localhost:3000/',
    });
    expect(resolveOmniboxInput('127.0.0.1:8080/api')).toMatchObject({
      kind: 'url',
      url: 'http://127.0.0.1:8080/api',
    });
    expect(resolveOmniboxInput('[::1]:3000')).toMatchObject({
      kind: 'url',
      url: 'http://[::1]:3000/',
    });
  });

  it('treats about:blank as the start page target', () => {
    expect(resolveOmniboxInput('about:blank')).toEqual({
      kind: 'start',
      disposition: 'current',
    });
    expect(resolveOmniboxInput('  ABOUT:BLANK/  ')).toEqual({
      kind: 'start',
      disposition: 'current',
    });
    expect(resolveOmniboxInput('about:blank', { newTab: true })).toEqual({
      kind: 'start',
      disposition: 'newTab',
    });
  });

  it('rejects blocked and unsupported schemes', () => {
    for (const value of [
      'javascript:alert(1)',
      'data:text/html,hello',
      'file:///etc/passwd',
      'vbscript:msgbox(1)',
      'ftp://example.com/file',
      'mailto:someone@example.com',
      'about:config',
    ]) {
      expect(resolveOmniboxInput(value)).toEqual({ kind: 'invalid', reason: 'blocked-scheme' });
    }
  });

  it('rejects empty input', () => {
    expect(resolveOmniboxInput('')).toEqual({ kind: 'invalid', reason: 'empty' });
    expect(resolveOmniboxInput('   ')).toEqual({ kind: 'invalid', reason: 'empty' });
  });

  it('forces URL mode for Cmd/Ctrl+Enter', () => {
    expect(resolveOmniboxInput('example', { forceUrl: true })).toEqual({
      kind: 'url',
      url: 'https://example.com/',
      disposition: 'current',
    });
    expect(resolveOmniboxInput('example/docs', { forceUrl: true })).toMatchObject({
      kind: 'url',
      url: 'https://example.com/docs',
    });
  });

  it('opens results in a new tab when requested', () => {
    expect(resolveOmniboxInput('example.com', { newTab: true })).toMatchObject({
      kind: 'url',
      disposition: 'newTab',
    });
    expect(resolveOmniboxInput('weather', { newTab: true })).toMatchObject({
      kind: 'search',
      disposition: 'newTab',
    });
  });

  it('uses a valid custom search template', () => {
    const target = resolveOmniboxInput('hello world', {
      searchTemplate: 'https://search.example.com/?q={query}',
    });
    expect(target.kind).toBe('search');
    if (target.kind === 'search') {
      expect(target.url).toBe('https://search.example.com/?q=hello%20world');
    }
  });

  it('falls back to Google for invalid templates', () => {
    const target = resolveOmniboxInput('hello', { searchTemplate: 'http://insecure/?q={query}' });
    expect(target.kind).toBe('search');
    if (target.kind === 'search') {
      expect(target.url.startsWith('https://www.google.com/search?q=')).toBe(true);
    }
  });
});

describe('search template validation', () => {
  it('accepts only https templates containing the query placeholder', () => {
    expect(isValidSearchTemplate('https://example.com/?q={query}')).toBe(true);
    expect(isValidSearchTemplate('http://example.com/?q={query}')).toBe(false);
    expect(isValidSearchTemplate('https://example.com/?q=')).toBe(false);
    expect(isValidSearchTemplate('https://example.com/?q={query} x')).toBe(false);
  });
});

describe('URL display helpers', () => {
  it('strips schemes, www, and root slashes', () => {
    expect(friendlyUrl('https://www.example.com/')).toBe('example.com');
    expect(friendlyUrl('https://example.com/path/')).toBe('example.com/path');
    expect(friendlyUrl('http://example.com/a?b=1#c')).toBe('example.com/a?b=1#c');
  });

  it('extracts hosts with ports', () => {
    expect(hostOf('https://www.example.com:8443/path')).toBe('example.com:8443');
    expect(hostOf('not a url')).toBe('');
  });
});
