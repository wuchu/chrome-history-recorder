/**
 * Single Ant Design `ConfigProvider` host.
 *
 * Composes the desktop theme (from `DesktopThemeProvider`) with the resolved
 * interface locale, and keeps `<html lang>`, dayjs, and Ant Design's built-in
 * component text on the same selection. It must render inside
 * `DesktopThemeProvider`; `AppProviders` arranges that.
 */
import { useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ConfigProvider } from 'antd';
import enUS from 'antd/locale/en_US';
import zhCN from 'antd/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { isLocale, resolveLocale, SOURCE_LOCALE, type Locale } from 'i18n';
import { readLocal, writeLocal } from '../console/preferences';
import { getConfigStatus, onBackendEvent, updateConfig } from '../console/runtime';
import {
  DesktopThemeProvider,
  darkTheme,
  lightTheme,
  toAntdTheme,
  useDesktopTheme,
} from '../theme';
import { DesktopLocaleContext, localeControls, type DesktopLocaleControls } from './context';

export const LOCALE_STORAGE_KEY = 'trove.locale';

export const ANTD_LOCALES = { 'zh-CN': zhCN, en: enUS } as const;
const DAYJS_LOCALES: Record<Locale, string> = { 'zh-CN': 'zh-cn', en: 'en' };

/** Cached preference so the first paint matches the last known selection. */
function readCachedLocale(): Locale {
  const cached = readLocal(LOCALE_STORAGE_KEY);
  return isLocale(cached) ? cached : SOURCE_LOCALE;
}

export function DesktopLocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(readCachedLocale);
  const theme = useDesktopTheme();

  // Configuration is authoritative; the cache only avoids a flash on startup.
  // Host detection applies only while the profile has never persisted config.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let hostLocale: string | null = null;
      try {
        hostLocale = (await window.desktop?.appGetHostLocale?.()) ?? null;
      } catch {
        // No native host (tests, standalone dev:ui): resolve without it.
      }
      try {
        const status = await getConfigStatus();
        if (cancelled) return;
        const next = resolveLocale({
          persistedLanguage: status.hasPersistedConfig ? status.config.language : undefined,
          hasPersistedConfig: status.hasPersistedConfig,
          hostLanguages: hostLocale ? [hostLocale] : [],
        });
        setLocale(next);
        writeLocal(LOCALE_STORAGE_KEY, next);
      } catch {
        // Bridge or backend not available yet (tests, standalone dev:ui).
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') document.documentElement.lang = locale;
    dayjs.locale(DAYJS_LOCALES[locale]);
  }, [locale]);

  // Another surface (or the settings selector) may persist a new language;
  // follow the configuration file without requiring a restart or reload.
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = onBackendEvent((event) => {
        if (event.event !== 'config:updated') return;
        const stored = (event.data as { language?: unknown } | null)?.language;
        if (!isLocale(stored)) return;
        setLocale(stored);
        writeLocal(LOCALE_STORAGE_KEY, stored);
      });
    } catch {
      // Bridge unavailable (tests, standalone dev:ui).
    }
    return () => unsubscribe?.();
  }, []);

  // Mirror the interface locale into the native layer (menus, tray, dialogs).
  useEffect(() => {
    try {
      void window.desktop
        ?.appSetLanguage?.(locale)
        ?.catch((error) => console.warn('[i18n] native language sync failed', error));
    } catch {
      // Bridge unavailable (tests, standalone dev:ui).
    }
  }, [locale]);

  const changeLocale = useCallback(async (next: Locale) => {
    setLocale(next);
    writeLocal(LOCALE_STORAGE_KEY, next);
    try {
      await updateConfig({ language: next });
    } catch {
      // Keep the choice locally; the next successful load re-syncs the config.
    }
  }, []);

  const controls = useMemo<DesktopLocaleControls>(
    () => localeControls(locale, changeLocale),
    [locale, changeLocale]
  );
  const palette = theme.isDark ? darkTheme : lightTheme;

  return (
    <DesktopLocaleContext.Provider value={controls}>
      <ConfigProvider locale={ANTD_LOCALES[locale]} theme={toAntdTheme(palette, theme.isDark)}>
        {children}
      </ConfigProvider>
    </DesktopLocaleContext.Provider>
  );
}

/** Theme first, locale second: the locale provider owns the `ConfigProvider`. */
export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <DesktopThemeProvider>
      <DesktopLocaleProvider>{children}</DesktopLocaleProvider>
    </DesktopThemeProvider>
  );
}

export function useI18n(): DesktopLocaleControls {
  return useContext(DesktopLocaleContext);
}
