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
import { ConfigProvider, theme as antdTheme } from 'antd';
import { readLocal, writeLocal } from './preferences';
import { CONSOLE_THEME_KEY, isThemeMode, resolveIsDark, type ThemeMode } from './theme-mode';

export { CONSOLE_THEME_KEY, isThemeMode, resolveIsDark, type ThemeMode };

const CHANNEL_NAME = 'desktop-console-theme';

export interface ConsoleThemeControls {
  mode: ThemeMode;
  isDark: boolean;
  systemDark: boolean;
  changeTheme: (mode: ThemeMode) => void;
}

const ConsoleThemeContext = createContext<ConsoleThemeControls | null>(null);

function useConsoleThemeState(): ConsoleThemeControls {
  const [mode, setMode] = useState<ThemeMode>(() => {
    const saved = readLocal(CONSOLE_THEME_KEY);
    return isThemeMode(saved) ? saved : 'auto';
  });
  const [systemDark, setSystemDark] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches === true
  );
  const channelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent) => {
      if (isThemeMode(event.data)) setMode(event.data);
    };
    channelRef.current = channel;
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, []);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === CONSOLE_THEME_KEY && isThemeMode(event.newValue)) {
        setMode(event.newValue);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const isDark = resolveIsDark(mode, systemDark);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  }, [isDark]);

  const changeTheme = useCallback((next: ThemeMode) => {
    setMode(next);
    writeLocal(CONSOLE_THEME_KEY, next);
    try {
      channelRef.current?.postMessage(next);
    } catch {
      // Cross-section propagation is a convenience; storage remains the source.
    }
  }, []);

  return useMemo(
    () => ({ mode, isDark, systemDark, changeTheme }),
    [changeTheme, isDark, mode, systemDark]
  );
}

export function ConsoleThemeProvider({ children }: { children: ReactNode }) {
  const controls = useConsoleThemeState();
  return (
    <ConsoleThemeContext.Provider value={controls}>
      <ConfigProvider
        theme={{
          algorithm: controls.isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
          token: {
            colorPrimary: '#1677ff',
            borderRadius: 10,
          },
        }}
      >
        {children}
      </ConfigProvider>
    </ConsoleThemeContext.Provider>
  );
}

export function useConsoleTheme(): ConsoleThemeControls {
  const context = useContext(ConsoleThemeContext);
  if (!context) {
    throw new Error('useConsoleTheme must be used inside ConsoleThemeProvider');
  }
  return context;
}
