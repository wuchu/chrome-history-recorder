/**
 * English-only plural overrides.
 *
 * `en` stays a strict `Record<MessageKey, string>`; a plural form that has no
 * zh-CN counterpart lives here as `<key>.<Intl category>` and is selected by
 * `tPlural()`. zh-CN uses a single form and never needs an entry.
 */
import type { PluralKey } from '../types';

export const enPlurals: Partial<Record<PluralKey, string>> = {
  'count.items.one': '{count} file',
};
