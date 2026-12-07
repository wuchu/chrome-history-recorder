import { describe, expect, it } from 'vitest';
import { formatBytes, formatDate, formatDateTime, formatRelative, intlLocale } from '../src/index';

describe('intlLocale', () => {
  it('maps supported locales to BCP 47 tags', () => {
    expect(intlLocale('zh-CN')).toBe('zh-CN');
    expect(intlLocale('en')).toBe('en-US');
  });
});

describe('formatBytes', () => {
  it('keeps the pre-localization rounding', () => {
    expect(formatBytes(0, 'zh-CN')).toBe('0 B');
    expect(formatBytes(512, 'en')).toBe('512 B');
    expect(formatBytes(1536, 'en')).toBe('1.5 KB');
    expect(formatBytes(15 * 1024 * 1024, 'zh-CN')).toBe('15 MB');
  });
});

describe('date formatting', () => {
  const sample = new Date('2026-03-04T05:06:07Z');

  it('returns a locale-specific string', () => {
    const en = formatDateTime(sample, 'en');
    const zh = formatDateTime(sample, 'zh-CN');
    expect(en).not.toBe('-');
    expect(zh).not.toBe('-');
    expect(en).not.toBe(zh);
  });

  it('formats a date without a time', () => {
    expect(formatDate(sample, 'en')).not.toBe('-');
  });

  it('renders a dash for an unparsable value', () => {
    expect(formatDateTime('not-a-date', 'en')).toBe('-');
    expect(formatDate('', 'zh-CN')).toBe('-');
    expect(formatRelative('nope', 'en')).toBe('-');
  });

  it('describes recent days relatively', () => {
    const now = new Date('2026-03-10T00:00:00Z').getTime();
    expect(formatRelative(new Date('2026-03-09T00:00:00Z'), 'en', now)).toMatch(/yesterday/i);
  });
});
