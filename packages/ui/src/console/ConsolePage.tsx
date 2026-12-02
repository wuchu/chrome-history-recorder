import type { ReactNode } from 'react';
import { ConsoleThemeProvider } from './theme';
import '../styles/console.css';

interface ConsolePageProps {
  children: ReactNode;
  className?: string;
}

/**
 * Shared shell for every ported desktop console section. Applies the console
 * theme (including Ant Design's algorithm) and the console page surface.
 */
export function ConsolePage({ children, className }: ConsolePageProps) {
  return (
    <ConsoleThemeProvider>
      <div className={className ? `console-page ${className}` : 'console-page'}>{children}</div>
    </ConsoleThemeProvider>
  );
}

interface ConsoleSectionHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
}

export function ConsoleSectionHeader({ title, description, actions }: ConsoleSectionHeaderProps) {
  return (
    <div className="console-section-header">
      <div>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div>{actions}</div> : null}
    </div>
  );
}
