/**
 * Locale identifiers, message-key typing, and locale normalization.
 */
import { zh } from './locales/zh';

export const LOCALES = ['zh-CN', 'en'] as const;

export type Locale = (typeof LOCALES)[number];

/** The source-of-truth locale and the documented fallback for anything unknown. */
export const SOURCE_LOCALE: Locale = 'zh-CN';

/** Every valid message key, derived from the zh-CN catalog. */
export type MessageKey = keyof typeof zh;

export type MessageParams = Record<string, string | number>;

export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/** Locale-specific plural form, addressed as `<key>.<pluralCategory>`. */
export type PluralKey = `${MessageKey}.${PluralCategory}`;

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** Coerce an untrusted value (config, query string) to a supported locale. */
export function normalizeLocale(value: unknown): Locale {
  return isLocale(value) ? value : SOURCE_LOCALE;
}
