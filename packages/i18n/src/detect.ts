/**
 * Locale resolution.
 *
 * Order: an explicit supported value wins; otherwise a persisted value (even an
 * unsupported one) resolves to the source locale so an existing install never
 * changes language; host detection applies only when nothing was ever
 * persisted. `navigator.language` is deliberately not an input — jsdom reports
 * `en-US`, and tests rely on the zh-CN default.
 */
import { isLocale, normalizeLocale, SOURCE_LOCALE, type Locale } from './types';

export interface LocaleResolutionInput {
  /** The `language` value read from persisted app configuration, if any. */
  persistedLanguage?: unknown;
  /** Whether a configuration file exists and was loaded. */
  hasPersistedConfig?: boolean;
  /** Host language tags, most preferred first (for example `app.getLocale()`). */
  hostLanguages?: readonly string[] | null;
}

/** Map a BCP 47 tag to a supported locale: any `zh*` is zh-CN, everything else en. */
export function localeFromHost(tag: string | null | undefined): Locale {
  if (!tag) return SOURCE_LOCALE;
  return tag.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
}

export function resolveLocale(input: LocaleResolutionInput = {}): Locale {
  if (isLocale(input.persistedLanguage)) return input.persistedLanguage;
  if (input.persistedLanguage || input.hasPersistedConfig) return SOURCE_LOCALE;

  const host = input.hostLanguages?.find((tag) => typeof tag === 'string' && tag.length > 0);
  return host ? localeFromHost(host) : normalizeLocale(undefined);
}
