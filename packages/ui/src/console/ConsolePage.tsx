import type { ReactNode } from 'react';
import { DesktopThemeProvider } from '../theme';
import '../styles/console.css';

interface ConsolePageProps {
  children: ReactNode;
  className?: string;
}

/**
 * Shared shell for every ported desktop console section. Applies the desktop
 * theme (including Ant Design's algorithm) and the console page surface.
 */
export function ConsolePage({ children, className }: ConsolePageProps) {
  return (
    <DesktopThemeProvider>
      <div className={className ? `console-page ${className}` : 'console-page'}>{children}</div>
    </DesktopThemeProvider>
  );
}
