import { describe, expect, it } from 'vitest';
import { localeFromHost, resolveLocale } from '../src/index';

describe('resolveLocale', () => {
  it('honors an explicit persisted value', () => {
    expect(resolveLocale({ persistedLanguage: 'en', hostLanguages: ['zh-CN'] })).toBe('en');
    expect(resolveLocale({ persistedLanguage: 'zh-CN', hostLanguages: ['en-US'] })).toBe('zh-CN');
  });

  it('keeps a persisted but unsupported value on the source locale', () => {
    expect(resolveLocale({ persistedLanguage: 'fr', hostLanguages: ['en-US'] })).toBe('zh-CN');
  });

  it('treats a persisted configuration without a language as Chinese', () => {
    expect(resolveLocale({ hasPersistedConfig: true, hostLanguages: ['en-US'] })).toBe('zh-CN');
  });

  it('follows the host only for a fresh profile', () => {
    expect(resolveLocale({ hasPersistedConfig: false, hostLanguages: ['zh-TW'] })).toBe('zh-CN');
    expect(resolveLocale({ hasPersistedConfig: false, hostLanguages: ['en-GB'] })).toBe('en');
    expect(resolveLocale({ hasPersistedConfig: false, hostLanguages: ['fr-FR'] })).toBe('en');
  });

  it('defaults to Chinese when no host signal exists', () => {
    expect(resolveLocale({})).toBe('zh-CN');
    expect(resolveLocale()).toBe('zh-CN');
    expect(resolveLocale({ hostLanguages: ['', ''] })).toBe('zh-CN');
  });
});

describe('localeFromHost', () => {
  it('maps every zh variant to zh-CN', () => {
    expect(localeFromHost('zh')).toBe('zh-CN');
    expect(localeFromHost('zh-Hant-TW')).toBe('zh-CN');
  });

  it('maps other languages to English', () => {
    expect(localeFromHost('en-US')).toBe('en');
    expect(localeFromHost('de-DE')).toBe('en');
  });

  it('falls back to Chinese for an empty tag', () => {
    expect(localeFromHost(null)).toBe('zh-CN');
    expect(localeFromHost('')).toBe('zh-CN');
  });
});
