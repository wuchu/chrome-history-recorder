import { describe, expect, it } from 'vitest';
import { en, enPlurals, zh, type MessageKey } from '../src/index';

const zhKeys = Object.keys(zh).sort() as MessageKey[];
const enKeys = Object.keys(en).sort() as MessageKey[];

describe('catalog parity', () => {
  it('declares the same key set in both locales', () => {
    expect(enKeys).toEqual(zhKeys);
  });

  it('has no empty source values', () => {
    for (const key of zhKeys) expect(zh[key].trim().length, key).toBeGreaterThan(0);
  });

  it('keeps English values free of Chinese characters', () => {
    for (const key of enKeys) expect(/\p{Script=Han}/u.test(en[key]), key).toBe(false);
  });

  it('only addresses existing keys from plural overrides', () => {
    for (const pluralKey of Object.keys(enPlurals)) {
      const base = pluralKey.replace(/\.(zero|one|two|few|many|other)$/, '');
      expect(zhKeys, pluralKey).toContain(base as MessageKey);
    }
  });
});
