import { theme as antdTheme, type ThemeConfig } from 'antd';

/**
 * Product-language palette. Field names intentionally avoid the antd `color*`
 * prefix so the palette stays stable even if antd renames its tokens; the
 * mapping to antd happens in `toAntdTheme`.
 */
export interface ThemePalette {
  colorPrimary: string;
  BgBase: string;
  BgLayout: string;
  BgContainer: string;
  BgElevated: string;
  SurfaceFrame: string;
  Border: string;
  BorderSecondary: string;
  Text: string;
  TextSecondary: string;
  TextTertiary: string;
  Success: string;
  Warning: string;
  Error: string;
  Link: string;
  Info: string;
  TextLightSolid: string;
  GlassChromeTint: string;
  GlassChatTint: string;
  GlassEdge: string;
  GlassHighlight: string;
  fontSize: number;
  controlHeight: number;
  borderRadius: number;
  fontFamily: string;
}

export const SYSTEM_FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Helvetica Neue', sans-serif";

export const lightTheme: ThemePalette = {
  colorPrimary: '#34322E',
  BgBase: '#EFEFEE',
  BgLayout: '#EFEFEE',
  BgContainer: '#FFFFFF',
  BgElevated: '#FAFAF8',
  SurfaceFrame: '#E9E8E4',
  Border: '#D8D7D4',
  BorderSecondary: '#E7E6E3',
  Text: '#34322E',
  TextSecondary: '#5E5C57',
  TextTertiary: '#73726C',
  Success: '#48B96C',
  Warning: '#B45309',
  Error: '#DC2626',
  Link: '#2C84DC',
  Info: '#2C84DC',
  TextLightSolid: '#FFFFFF',
  GlassChromeTint: '#EFEFEE9C',
  GlassChatTint: '#EFEFEEB8',
  GlassEdge: '#FFFFFFB3',
  GlassHighlight: '#FFFFFF66',
  fontSize: 14,
  controlHeight: 32,
  borderRadius: 8,
  fontFamily: SYSTEM_FONT_STACK,
};

export const darkTheme: ThemePalette = {
  colorPrimary: '#F4EEE7',
  BgBase: '#1F1F1F',
  BgLayout: '#2A2A2A',
  BgContainer: '#1F1F1F',
  BgElevated: '#262626',
  SurfaceFrame: '#171717',
  Border: '#FFFFFF1A',
  BorderSecondary: '#FFFFFF0F',
  Text: '#F4EEE7',
  TextSecondary: '#C9C6BF',
  TextTertiary: '#A8A6A0',
  Success: '#48B96C',
  Warning: '#F0A35E',
  Error: '#FF6B6B',
  Link: '#E9C7AA',
  Info: '#7FB4E8',
  TextLightSolid: '#1F1F1F',
  GlassChromeTint: '#1F1F1F9C',
  GlassChatTint: '#1F1F1FB8',
  GlassEdge: '#FFFFFF24',
  GlassHighlight: '#FFFFFF1A',
  fontSize: 14,
  controlHeight: 32,
  borderRadius: 8,
  fontFamily: SYSTEM_FONT_STACK,
};

export type PaletteColorKey = Exclude<
  keyof ThemePalette,
  'fontSize' | 'controlHeight' | 'borderRadius' | 'fontFamily'
>;

/**
 * Contract between the TypeScript palette and `styles/global.css`. The
 * consistency test asserts every entry against both theme blocks.
 */
export const CSS_VAR_MAP = {
  '--surface-app': 'BgBase',
  '--surface-layout': 'BgLayout',
  '--surface-card': 'BgContainer',
  '--surface-card-soft': 'BgElevated',
  '--surface-frame': 'SurfaceFrame',
  '--border-default': 'Border',
  '--border-secondary': 'BorderSecondary',
  '--text-primary': 'Text',
  '--text-secondary': 'TextSecondary',
  '--text-tertiary': 'TextTertiary',
  '--danger': 'Error',
  '--success': 'Success',
  '--warning': 'Warning',
  '--info': 'Info',
  '--link': 'Link',
  '--primary': 'colorPrimary',
  '--text-on-primary': 'TextLightSolid',
  '--glass-chrome-tint': 'GlassChromeTint',
  '--glass-chat-tint': 'GlassChatTint',
  '--glass-edge': 'GlassEdge',
  '--glass-highlight': 'GlassHighlight',
} satisfies Record<string, PaletteColorKey>;

export type CssVarName = keyof typeof CSS_VAR_MAP;

export function toAntdTheme(palette: ThemePalette, isDark: boolean): ThemeConfig {
  return {
    algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: palette.colorPrimary,
      // The near-white dark primary needs explicit interaction states; the
      // dark algorithm alone washes hover/active out against the background.
      colorPrimaryHover: isDark ? '#FFFFFF' : '#4A4742',
      colorPrimaryActive: isDark ? '#E3DCD3' : '#262420',
      colorBgBase: palette.BgBase,
      colorBgLayout: palette.BgLayout,
      colorBgContainer: palette.BgContainer,
      colorBgElevated: palette.BgElevated,
      colorBorder: palette.Border,
      colorBorderSecondary: palette.BorderSecondary,
      colorText: palette.Text,
      colorTextSecondary: palette.TextSecondary,
      colorTextTertiary: palette.TextTertiary,
      colorSuccess: palette.Success,
      colorWarning: palette.Warning,
      colorError: palette.Error,
      colorLink: palette.Link,
      colorInfo: palette.Info,
      colorTextLightSolid: palette.TextLightSolid,
      fontSize: palette.fontSize,
      controlHeight: palette.controlHeight,
      borderRadius: palette.borderRadius,
      fontFamily: palette.fontFamily,
    },
    components: {
      Menu: {
        itemBg: 'transparent',
        subMenuItemBg: 'transparent',
        itemColor: 'var(--text-secondary)',
        itemHoverColor: 'var(--text-primary)',
        itemHoverBg: 'var(--interactive-hover)',
        itemSelectedColor: 'var(--text-primary)',
        itemSelectedBg: 'var(--selection-bg)',
        itemActiveBg: 'var(--selection-bg)',
        itemBorderRadius: palette.borderRadius,
        activeBarBorderWidth: 0,
      },
      Tooltip: {
        colorBgSpotlight: 'var(--brand-tooltip)',
        colorTextLightSolid: 'var(--text-tooltip)',
        fontSize: 12,
        borderRadius: 6,
      },
      Popover: {
        colorBgElevated: 'var(--surface-card)',
      },
    },
  };
}
