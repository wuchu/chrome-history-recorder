import { describe, expect, it } from 'vitest';
import { ANTD_LOCALES } from '../src/i18n/provider';

/**
 * Ant Design supplies its own copy for Empty/Modal/Popconfirm. Pinning the
 * resolved packs here catches a `ConfigProvider` change that would silently mix
 * built-in English defaults into the Chinese interface or the reverse.
 */
describe('Ant Design built-in copy follows the interface locale', () => {
  it('uses Chinese built-in text for zh-CN', () => {
    const locale = ANTD_LOCALES['zh-CN'];
    expect(locale.Empty?.description).toBe('暂无数据');
    expect(locale.Modal?.okText).toBe('确定');
    expect(locale.Modal?.cancelText).toBe('取消');
    expect(locale.Popconfirm?.okText).toBe('确定');
    expect(locale.Popconfirm?.cancelText).toBe('取消');
  });

  it('uses English built-in text for en', () => {
    const locale = ANTD_LOCALES.en;
    expect(locale.Empty?.description).toBe('No data');
    expect(locale.Modal?.okText).toBe('OK');
    expect(locale.Modal?.cancelText).toBe('Cancel');
    expect(locale.Popconfirm?.okText).toBe('OK');
    expect(locale.Popconfirm?.cancelText).toBe('Cancel');
  });
});
