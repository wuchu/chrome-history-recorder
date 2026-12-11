import type { ReactNode } from 'react';
import type { MessageKey } from 'i18n';
import { AppProviders, DocumentTitle } from '../i18n';
import { BackendCrashBanner } from './BackendCrashBanner';
import '../styles/console.css';

interface ConsolePageProps {
  children: ReactNode;
  className?: string;
  /** Catalog key for this page document's title, when it has one. */
  titleKey?: MessageKey;
}

/**
 * Shared shell for every ported desktop console section. Applies the desktop
 * theme, the interface locale, and the console page surface.
 */
export function ConsolePage({ children, className, titleKey }: ConsolePageProps) {
  return (
    <AppProviders>
      {titleKey ? <DocumentTitle titleKey={titleKey} /> : null}
      <div className={className ? `console-page ${className}` : 'console-page'}>
        <BackendCrashBanner />
        {children}
      </div>
    </AppProviders>
  );
}
