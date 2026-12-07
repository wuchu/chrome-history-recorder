import { describe, expect, it } from 'vitest';
import { interpolate, tPlural, translate } from '../src/index';

describe('translate', () => {
  it('resolves the active catalog', () => {
    expect(translate('zh-CN', 'nav.library')).toBe('媒体库');
    expect(translate('en', 'nav.library')).toBe('Library');
  });

  it('falls back to the source catalog for an unsupported locale', () => {
    expect(translate('fr' as never, 'nav.library')).toBe('媒体库');
  });

  it('keeps the product name identical across locales', () => {
    expect(translate('zh-CN', 'app.name')).toBe('Trove');
    expect(translate('en', 'app.name')).toBe('Trove');
  });

  it('substitutes supplied placeholders', () => {
    expect(interpolate('{count} 个文件', { count: 3 })).toBe('3 个文件');
  });

  it('leaves unsupplied placeholders literal', () => {
    expect(interpolate('{count} 个文件')).toBe('{count} 个文件');
    expect(interpolate('{a} / {b}', { a: 'x' })).toBe('x / {b}');
  });
});

describe('tPlural', () => {
  it('selects the English singular override', () => {
    expect(tPlural('en', 'count.items', 1)).toBe('1 file');
  });

  it('uses the English base form for plural counts', () => {
    expect(tPlural('en', 'count.items', 5)).toBe('5 files');
  });

  it('uses a single Chinese form regardless of count', () => {
    expect(tPlural('zh-CN', 'count.items', 1)).toBe('1 个文件');
    expect(tPlural('zh-CN', 'count.items', 5)).toBe('5 个文件');
  });
});
