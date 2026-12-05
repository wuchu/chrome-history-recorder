import { homedir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'wxt';

/**
 * Build profile. `BMR_PROFILE=development` produces a build that talks to the
 * development backend (9765/9766) and namespaces its storage; anything else is
 * treated as production.
 */
const RAW_PROFILE = process.env.BMR_PROFILE?.trim();
const BUILD_PROFILE =
  RAW_PROFILE === 'development' || RAW_PROFILE === 'test' ? RAW_PROFILE : 'production';

/** Development Chromium profile lives inside the development data subtree. */
const DATA_HOME = process.env.BMR_HOME?.trim() || join(homedir(), '.capture-browser');
const DEV_EXTENSION_PROFILE = join(DATA_HOME, 'development', 'extension-profile');

// Fixed public key for consistent Extension ID in development
// This ensures the Extension ID stays the same across reloads
const DEV_PUBLIC_KEY = `MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAulHkiBAKBwVAleVP/QKNbEtcuwFqhUtcY5fxhIdhPjk9f4Ty9vXAiobSjNsJeJzRtUEkgZYxHUfBRfjSXTMzD+RC6OJ5EiaB2FNlDCHvKrWDjFBORVVhFyMyv1lZ4Q5riIdPCCwJ8JVVpkYz/t/adfEZv2WfEF41x/7DRIjAtBAavcLK3Vg2nfIi0CuzgxyQXHJVWbFJsq1WlIfQGcDN9TzEyPWgbtcmL2QO9kEe4dEunqtIOp81REeoCyZVOzjShLz8zka2QsDnwxHvJz8rdKcC4P+XAL1Jr9zx6EgVwHTFwAbSZU8qGHdBuvt2PseS/V2+bhTC/D04lhP0sxhyEQIDAQAB`;

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  srcDir: 'src',
  outDir: '.wxt',
  vite: () => ({
    define: {
      __BMR_PROFILE__: JSON.stringify(BUILD_PROFILE),
    },
  }),
  manifest: {
    name: 'Media Recorder',
    description: 'Capture images and videos from web pages using a Chrome Side Panel',
    version: '0.4.0',
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      96: 'icon/96.png',
      128: 'icon/128.png',
    },
    permissions: [
      'activeTab',
      'storage',
      'downloads',
      'declarativeNetRequest',
      'sidePanel',
      'debugger',
      'offscreen',
      'contextMenus',
      'scripting',
    ],
    host_permissions: [
      '<all_urls>', // 允许访问所有域名，用于拦截所有网站的媒体
      'http://localhost/*', // 允许访问本地 Ollama/VFS 服务
      'http://127.0.0.1/*', // 允许访问本地 Ollama 服务
    ],
    action: {
      default_title: 'Media Recorder',
      default_icon: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        96: 'icon/96.png',
        128: 'icon/128.png',
      },
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
    // Fixed key for development - ensures consistent Extension ID
    // Remove this for production builds
    ...(process.env.NODE_ENV !== 'production' && { key: DEV_PUBLIC_KEY }),
  },
  // 浏览器启动配置 - 根据环境变量控制
  // NO_BROWSER=1 时禁用自动启动
  // CHROME_PROFILE_PATH 可指定自定义 Chrome profile（可选）
  webExt: process.env.NO_BROWSER
    ? {
        disabled: true,
      }
    : {
        chromiumArgs: ['https://www.baidu.com'],
        // Development builds default to an isolated Chromium profile inside the
        // development data subtree; CHROME_PROFILE_PATH still overrides it.
        chromiumProfile:
          process.env.CHROME_PROFILE_PATH ||
          (BUILD_PROFILE === 'development' ? DEV_EXTENSION_PROFILE : undefined),
        keepProfileChanges: true,
      },
});
