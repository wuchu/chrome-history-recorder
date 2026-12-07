/**
 * Native-layer localization (application menu, tray, context menus, dialogs).
 *
 * The renderer owns the user-facing locale; it pushes each resolved locale over
 * the `appSetLanguage` bridge so native surfaces follow the same choice. Until
 * that arrives (or when nothing was ever persisted) the host language maps to a
 * supported locale.
 *
 * Electron is required lazily: several main-process modules that call `nt` are
 * imported directly by node-only unit tests, where `electron` has no `app`.
 */
import { createRequire } from 'node:module';
import { resolveLocale, translate, type Locale, type MessageKey, type MessageParams } from 'i18n';

const requireNative = createRequire(__filename);

let override: Locale | null = null;

function hostLanguage(): string | null {
  try {
    const electron = requireNative('electron') as typeof import('electron');
    return electron.app?.getLocale?.() ?? null;
  } catch {
    return null;
  }
}

export function setNativeLocale(locale: Locale | null): void {
  override = locale;
}

export function getNativeLocale(): Locale {
  if (override) return override;
  const host = hostLanguage();
  return resolveLocale({ hostLanguages: host ? [host] : [] });
}

export function nt(key: MessageKey, params?: MessageParams): string {
  return translate(getNativeLocale(), key, params);
}
