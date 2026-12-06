import { homedir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'wxt';

/**
 * Build profile. `BMR_PROFILE=development` produces a bridge that dials the
 * development bridge port (18778) instead of production (18768); anything else
 * is treated as production.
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
  srcDir: 'src',
  outDir: '.wxt',
  vite: () => ({
    define: {
      __BMR_PROFILE__: JSON.stringify(BUILD_PROFILE),
    },
  }),
  manifest: {
    name: 'Media Recorder',
    description: 'Local Chrome bridge for the Capture Browser desktop app',
    version: '0.5.0',
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      96: 'icon/96.png',
      128: 'icon/128.png',
    },
    permissions: ['debugger', 'scripting'],
    host_permissions: [
      '<all_urls>', // Media responses and page fetches happen for any site the user captures.
    ],
    action: {
      default_title: 'Capture Bridge',
      default_popup: 'popup.html',
      default_icon: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        96: 'icon/96.png',
        128: 'icon/128.png',
      },
    },
    // Fixed key so the bridge host's Origin allowlist stays stable across dev
    // builds and packaged builds.
    key: DEV_PUBLIC_KEY,
  },
  // 浏览器启动配置 - CHROME_PROFILE_PATH 可指定自定义 Chrome profile（可选）
  webExt: {
    chromiumArgs: ['https://www.baidu.com'],
    // Development builds default to an isolated Chromium profile inside the
    // development data subtree; CHROME_PROFILE_PATH still overrides it.
    chromiumProfile:
      process.env.CHROME_PROFILE_PATH ||
      (BUILD_PROFILE === 'development' ? DEV_EXTENSION_PROFILE : undefined),
    keepProfileChanges: true,
  },
});
