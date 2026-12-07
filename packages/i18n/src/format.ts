/**
 * Locale-aware formatting. Every helper takes the active locale explicitly so
 * no surface silently inherits the runtime default.
 */
import { normalizeLocale, type Locale } from './types';

/** BCP 47 tag for `Intl` APIs ('en' resolves to en-US). */
export function intlLocale(locale: Locale): string {
  return normalizeLocale(locale) === 'zh-CN' ? 'zh-CN' : 'en-US';
}

function toDate(value: string | number | Date): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateTime(value: string | number | Date, locale: Locale): string {
  const date = toDate(value);
  if (!date) return '-';
  return date.toLocaleString(intlLocale(locale));
}

export function formatDate(value: string | number | Date, locale: Locale): string {
  const date = toDate(value);
  if (!date) return '-';
  return date.toLocaleDateString(intlLocale(locale));
}

/** "3 days ago" / "3 天前"; falls back to a short date beyond a week. */
export function formatRelative(
  value: string | number | Date,
  locale: Locale,
  now: number = Date.now()
): string {
  const date = toDate(value);
  if (!date) return '-';
  const diffDays = Math.round((date.getTime() - now) / 86_400_000);
  if (Math.abs(diffDays) < 7) {
    return new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: 'auto' }).format(
      diffDays,
      'day'
    );
  }
  return new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'medium' }).format(date);
}

/** Byte size using the same 1024-based rounding the UI used before localization. */
export function formatBytes(bytes: number, locale: Locale): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const digits = value >= 10 || unitIndex === 0 ? 0 : 1;
  const formatted = new Intl.NumberFormat(intlLocale(locale), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
  return `${formatted} ${units[unitIndex]}`;
}

/** Binary units (KiB/MiB) for small document sizes, with locale-aware digits. */
export function formatBinaryBytes(bytes: number, locale: Locale): string {
  if (bytes < 1024) return `${bytes} B`;
  const formatted = new Intl.NumberFormat(intlLocale(locale), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  if (bytes < 1024 * 1024) return `${formatted.format(bytes / 1024)} KiB`;
  return `${formatted.format(bytes / 1024 / 1024)} MiB`;
}
