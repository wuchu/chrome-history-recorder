export type ThemeMode = 'system' | 'light' | 'dark';

/** Shared across every desktop renderer window (same `persist:ui` partition). */
export const THEME_STORAGE_KEY = 'desktop-console-theme';

/** Legacy export kept so older console imports keep resolving. */
export const CONSOLE_THEME_KEY = THEME_STORAGE_KEY;

/**
 * Normalizes a stored value. `auto` was the pre-unification name for
 * "follow the system theme"; unknown values are ignored.
 */
export function normalizeThemeMode(value: unknown): ThemeMode | null {
  if (value === 'system' || value === 'auto') return 'system';
  if (value === 'light' || value === 'dark') return value;
  return null;
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function resolveIsDark(mode: ThemeMode, systemDark: boolean): boolean {
  return mode === 'system' ? systemDark : mode === 'dark';
}
