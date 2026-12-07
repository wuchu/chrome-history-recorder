/**
 * Keeps a page document's `<title>` on the active interface locale.
 *
 * Each HTML entry ships one committed default title; the runtime value comes
 * from the catalog so section windows and tab labels follow the interface
 * language without reloading.
 */
import { useEffect } from 'react';
import type { MessageKey } from 'i18n';
import { useI18n } from './provider';

export function DocumentTitle({ titleKey }: { titleKey: MessageKey }) {
  const { t } = useI18n();
  useEffect(() => {
    if (typeof document !== 'undefined') document.title = t(titleKey);
  }, [t, titleKey]);
  return null;
}
