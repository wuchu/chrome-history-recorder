import type { Session } from 'electron';

export const CHROME_MAJOR = '158';
export const CHROME_FULL_VERSION = '158.0.0.0';
export const USER_AGENT = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_FULL_VERSION} Safari/537.36`;
export const ACCEPT_LANGUAGES = 'zh-CN,zh;q=0.9,en;q=0.8';
export const PLATFORM_VERSION = '15.0.0';
export const ARCH = process.arch === 'arm64' ? 'arm' : 'x86';
export const SEC_CH_UA = `"Chromium";v="${CHROME_MAJOR}", "Google Chrome";v="${CHROME_MAJOR}", "Not_A Brand";v="24"`;
export const SEC_CH_UA_FULL_VERSION_LIST = `"Chromium";v="${CHROME_FULL_VERSION}", "Google Chrome";v="${CHROME_FULL_VERSION}", "Not_A Brand";v="24.0.0.0"`;

const LOW_ENTROPY_HEADERS: Record<string, string> = {
  'Sec-CH-UA': SEC_CH_UA,
  'Sec-CH-UA-Mobile': '?0',
  'Sec-CH-UA-Platform': '"macOS"',
};

const HIGH_ENTROPY_HEADERS: Record<string, string> = {
  'Sec-CH-UA-Arch': `"${ARCH}"`,
  'Sec-CH-UA-Bitness': '"64"',
  'Sec-CH-UA-Full-Version': `"${CHROME_FULL_VERSION}"`,
  'Sec-CH-UA-Full-Version-List': SEC_CH_UA_FULL_VERSION_LIST,
  'Sec-CH-UA-Model': '""',
  'Sec-CH-UA-Platform-Version': `"${PLATFORM_VERSION}"`,
  'Sec-CH-UA-WoW64': '?0',
};

export function applyBrowserIdentity(target: Session): void {
  target.setUserAgent(USER_AGENT, ACCEPT_LANGUAGES);

  target.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers: Record<string, string> = { ...details.requestHeaders };
    const byLowerName = new Map(
      Object.keys(headers).map((key) => [key.toLowerCase(), key] as const)
    );

    const setHeader = (name: string, value: string, onlyIfPresent: boolean): void => {
      const existing = byLowerName.get(name.toLowerCase());
      if (onlyIfPresent && !existing) return;
      if (existing) delete headers[existing];
      headers[name] = value;
      byLowerName.set(name.toLowerCase(), name);
    };

    setHeader('User-Agent', USER_AGENT, false);
    setHeader('Accept-Language', ACCEPT_LANGUAGES, false);

    for (const [name, value] of Object.entries(LOW_ENTROPY_HEADERS)) {
      setHeader(name, value, false);
    }
    for (const [name, value] of Object.entries(HIGH_ENTROPY_HEADERS)) {
      setHeader(name, value, true);
    }

    callback({ requestHeaders: headers });
  });
}

export function userAgentDataScript(): string {
  const brands = [
    { brand: 'Chromium', version: CHROME_MAJOR },
    { brand: 'Google Chrome', version: CHROME_MAJOR },
    { brand: 'Not_A Brand', version: '24' },
  ];
  const fullVersionList = [
    { brand: 'Chromium', version: CHROME_FULL_VERSION },
    { brand: 'Google Chrome', version: CHROME_FULL_VERSION },
    { brand: 'Not_A Brand', version: '24.0.0.0' },
  ];

  return `(() => {
    try {
      const brands = ${JSON.stringify(brands)};
      const fullVersionList = ${JSON.stringify(fullVersionList)};
      const data = {
        brands,
        mobile: false,
        platform: 'macOS',
        getHighEntropyValues: async (hints) => {
          const values = { brands, mobile: false, platform: 'macOS' };
          for (const hint of hints) {
            if (hint === 'architecture') values.architecture = '${ARCH}';
            else if (hint === 'bitness') values.bitness = '64';
            else if (hint === 'model') values.model = '';
            else if (hint === 'platformVersion') values.platformVersion = '${PLATFORM_VERSION}';
            else if (hint === 'uaFullVersion') values.uaFullVersion = '${CHROME_FULL_VERSION}';
            else if (hint === 'fullVersionList') values.fullVersionList = fullVersionList;
            else if (hint === 'wow64') values.wow64 = false;
            else if (hint === 'formFactors') values.formFactors = ['Desktop'];
          }
          return values;
        },
        toJSON: () => ({ brands, mobile: false, platform: 'macOS' })
      };
      Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => data, configurable: true });
      Object.defineProperty(Navigator.prototype, 'language', { get: () => 'zh-CN', configurable: true });
      Object.defineProperty(Navigator.prototype, 'languages', { get: () => ['zh-CN', 'zh', 'en'], configurable: true });
      Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Google Inc.', configurable: true });
    } catch (error) {
      // Identity patching is best-effort and must never break the page.
    }
  })();`;
}
