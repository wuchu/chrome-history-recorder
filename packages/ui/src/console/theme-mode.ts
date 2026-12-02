export type ThemeMode = 'auto' | 'light' | 'dark';

export const CONSOLE_THEME_KEY = 'desktop-console-theme';

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'auto' || value === 'light' || value === 'dark';
}

export function resolveIsDark(mode: ThemeMode, systemDark: boolean): boolean {
  return mode === 'auto' ? systemDark : mode === 'dark';
}
