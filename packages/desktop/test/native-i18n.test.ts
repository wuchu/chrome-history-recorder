import { afterEach, describe, expect, it } from 'vitest';
import { getNativeLocale, nt, setNativeLocale } from '../src/native-i18n';

describe('native-i18n', () => {
  afterEach(() => setNativeLocale(null));

  it('defaults to the source locale without an override', () => {
    setNativeLocale(null);
    expect(getNativeLocale()).toBe('zh-CN');
  });

  it('renders through the pushed locale and restores the source locale', () => {
    setNativeLocale('en');
    expect(getNativeLocale()).toBe('en');
    expect(nt('native.menu.file')).toBe('File');
    expect(nt('native.menu.view')).toBe('View');

    setNativeLocale(null);
    expect(nt('native.menu.file')).toBe('文件');
  });

  it('interpolates parameters in the active locale', () => {
    setNativeLocale('en');
    expect(nt('native.tray.showApp', { app: 'Trove' })).toContain('Trove');
  });
});
