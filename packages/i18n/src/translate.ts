/**
 * Message resolution. Pure functions only — no React, no Electron — so the
 * renderer, the main process, and tests share the exact same behavior.
 */
import { en } from './locales/en';
import { enPlurals } from './locales/en-plurals';
import { zh } from './locales/zh';
import {
  normalizeLocale,
  SOURCE_LOCALE,
  type Locale,
  type MessageKey,
  type MessageParams,
  type PluralKey,
} from './types';

const catalogs: Record<Locale, Record<MessageKey, string>> = {
  'zh-CN': zh,
  en,
};

/** `{name}` substitution. An unsupplied placeholder stays literal. */
export function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in params ? String(params[key]) : match
  );
}

/**
 * Resolve `key` for `locale`. An unsupported locale falls back to the source
 * catalog rather than returning the key, matching the pre-localization Chinese
 * behavior for anything that has not been translated yet.
 */
export function translate(locale: Locale, key: MessageKey, params?: MessageParams): string {
  const active = normalizeLocale(locale);
  const template = catalogs[active][key] ?? catalogs[SOURCE_LOCALE][key];
  return interpolate(template, params);
}

/**
 * Count-aware variant. zh-CN has one form; English looks up an optional
 * `<key>.<category>` override and otherwise uses the base message.
 */
export function tPlural(
  locale: Locale,
  key: MessageKey,
  count: number,
  params?: MessageParams
): string {
  const active = normalizeLocale(locale);
  const category = new Intl.PluralRules(active === SOURCE_LOCALE ? 'zh-CN' : 'en-US').select(count);
  if (active !== SOURCE_LOCALE) {
    const override = enPlurals[`${key}.${category}` as PluralKey];
    if (override) return interpolate(override, { count, ...params });
  }
  return translate(active, key, { count, ...params });
}
