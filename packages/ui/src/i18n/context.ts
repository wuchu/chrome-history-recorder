/**
 * Locale context shared by every desktop UI document.
 *
 * The default value resolves the source catalog, so a component rendered in
 * isolation (unit test, story, preview) still renders Chinese copy instead of
 * throwing — the pre-localization behavior.
 */
import { createContext } from 'react';
import {
  formatBytes,
  formatDate,
  formatDateTime,
  formatRelative,
  SOURCE_LOCALE,
  translate,
  tPlural,
  type Locale,
  type MessageKey,
  type MessageParams,
} from 'i18n';

export interface LocaleFormat {
  dateTime(value: string | number | Date): string;
  date(value: string | number | Date): string;
  relative(value: string | number | Date, now?: number): string;
  bytes(bytes: number): string;
}

export interface DesktopLocaleControls {
  locale: Locale;
  /** Resolve a message key in the active locale. */
  t(key: MessageKey, params?: MessageParams): string;
  /** Count-aware variant; see `tPlural` in the locale package. */
  plural(key: MessageKey, count: number, params?: MessageParams): string;
  format: LocaleFormat;
  /** Persist a new preference and apply it without a reload. */
  changeLocale(next: Locale): Promise<void>;
}

export function localeControls(
  locale: Locale,
  changeLocale: DesktopLocaleControls['changeLocale']
): DesktopLocaleControls {
  return {
    locale,
    t: (key, params) => translate(locale, key, params),
    plural: (key, count, params) => tPlural(locale, key, count, params),
    format: {
      dateTime: (value) => formatDateTime(value, locale),
      date: (value) => formatDate(value, locale),
      relative: (value, now) => formatRelative(value, locale, now),
      bytes: (bytes) => formatBytes(bytes, locale),
    },
    changeLocale,
  };
}

export const DesktopLocaleContext = createContext<DesktopLocaleControls>(
  localeControls(SOURCE_LOCALE, async () => undefined)
);
