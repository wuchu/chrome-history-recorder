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
