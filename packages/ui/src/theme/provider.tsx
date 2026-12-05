import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ConfigProvider } from 'antd';
import { readLocal, writeLocal } from '../console/preferences';
import { normalizeThemeMode, resolveIsDark, THEME_STORAGE_KEY, type ThemeMode } from './mode';
import { darkTheme, lightTheme, toAntdTheme } from './tokens';

const CHANNEL_NAME = THEME_STORAGE_KEY;

export interface DesktopThemeControls {
  mode: ThemeMode;
  /** Concrete theme after resolving `system`. */
  resolved: 'light' | 'dark';
  isDark: boolean;
  systemDark: boolean;
  changeTheme: (mode: ThemeMode) => void;
  /** Alias for `changeTheme` used by task/spec wording. */
  setMode: (mode: ThemeMode) => void;
}

const DesktopThemeContext = createContext<DesktopThemeControls | null>(null);

function systemPrefersDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches === true
  );
}

function readInitialMode(): ThemeMode {
  return normalizeThemeMode(readLocal(THEME_STORAGE_KEY)) ?? 'system';
}

function useDesktopThemeState(): DesktopThemeControls {
  const [mode, setMode] = useState<ThemeMode>(readInitialMode);
  const [systemDark, setSystemDark] = useState(systemPrefersDark);
  const channelRef = useRef<BroadcastChannel | null>(null);

  // Follow the OS while in system mode.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  // Rewrite the legacy `auto` value so the next launches read `system`.
  useEffect(() => {
    if (readLocal(THEME_STORAGE_KEY) === 'auto') writeLocal(THEME_STORAGE_KEY, 'system');
  }, []);

  // Sync across renderer windows: storage is the primary channel, a
  // BroadcastChannel covers the file:// cases where storage events lag.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const next = normalizeThemeMode(event.newValue);
      if (next) setMode(next);
    };
    window.addEventListener('storage', handleStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent) => {
        const next = normalizeThemeMode(event.data);
        if (next) setMode(next);
      };
      channelRef.current = channel;
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      channel?.close();
      channelRef.current = null;
    };
  }, []);

  const isDark = resolveIsDark(mode, systemDark);
  const resolved: 'light' | 'dark' = isDark ? 'dark' : 'light';

  // Expose the resolved theme to CSS and keep the Electron host chrome in step.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
    try {
      window.desktop?.setTheme?.({ mode, resolved });
    } catch {
      // The bridge is optional for isolated document previews.
    }
  }, [mode, resolved]);

  const changeTheme = useCallback((next: ThemeMode) => {
    setMode(next);
    writeLocal(THEME_STORAGE_KEY, next);
    try {
      channelRef.current?.postMessage(next);
    } catch {
      // Cross-window propagation is a convenience; storage remains the source.
    }
  }, []);

  return useMemo(
    () => ({ mode, resolved, isDark, systemDark, changeTheme, setMode: changeTheme }),
    [changeTheme, isDark, mode, resolved, systemDark]
  );
}

export function DesktopThemeProvider({ children }: { children: ReactNode }) {
  const controls = useDesktopThemeState();
  const palette = controls.isDark ? darkTheme : lightTheme;
  return (
    <DesktopThemeContext.Provider value={controls}>
      <ConfigProvider theme={toAntdTheme(palette, controls.isDark)}>{children}</ConfigProvider>
    </DesktopThemeContext.Provider>
  );
}

export function useDesktopTheme(): DesktopThemeControls {
  const context = useContext(DesktopThemeContext);
  if (!context) {
    throw new Error('useDesktopTheme must be used inside DesktopThemeProvider');
  }
  return context;
}
