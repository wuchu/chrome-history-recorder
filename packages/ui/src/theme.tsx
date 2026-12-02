import type { ReactNode } from 'react';
import { ConfigProvider, theme } from 'antd';

export const DESKTOP_THEME = {
  algorithm: theme.darkAlgorithm,
  token: {
    colorPrimary: '#4f8cff',
    colorBgBase: '#111111',
    colorBgContainer: '#181818',
    colorBgElevated: '#1c1c1c',
    colorBorder: '#2a2a2a',
    colorText: '#e8e8e8',
    colorTextSecondary: '#9aa0a6',
    colorError: '#ff7b72',
    borderRadius: 6,
    fontFamily:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', sans-serif",
  },
} as const;

export function DesktopTheme({ children }: { children: ReactNode }) {
  return <ConfigProvider theme={DESKTOP_THEME}>{children}</ConfigProvider>;
}
