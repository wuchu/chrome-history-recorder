const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { app, BaseWindow, WebContentsView } = require('electron');

const CHROMIUM = process.versions.chrome;
const CHROMIUM_MAJOR = CHROMIUM.split('.')[0];
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'identity-check-'));
app.setPath('userData', userDataDir);
app.commandLine.appendSwitch('ignore-certificate-errors');

const PAGE = `<!doctype html>
<html>
  <head><title>Identity check</title></head>
  <body style="background:#111;color:#eee">identity</body>
</html>`;

function startServer() {
  const requests = [];
  const keyPath = path.join(userDataDir, 'key.pem');
  const certPath = path.join(userDataDir, 'cert.pem');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      keyPath,
      '-out',
      certPath,
      '-days',
      '1',
      '-subj',
      '/CN=127.0.0.1',
    ],
    { stdio: 'ignore' }
  );

  const server = https.createServer(
    { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) },
    (request, response) => {
      requests.push({ url: request.url, headers: { ...request.headers } });
      if (request.url.startsWith('/hint.png')) {
        response.writeHead(204);
        response.end();
        return;
      }
      response.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'accept-ch': 'Sec-CH-UA-Full-Version-List, Sec-CH-UA-Platform-Version',
      });
      response.end(PAGE);
    }
  );

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('identity check server did not bind'));
        return;
      }
      resolve({ server, port: address.port, requests });
    });
  });
}

const PROBE = `(async () => {
  const src = (obj, prop) => {
    const descriptor = Object.getOwnPropertyDescriptor(obj, prop);
    return descriptor && descriptor.get ? Function.prototype.toString.call(descriptor.get) : null;
  };
  const highEntropy = navigator.userAgentData && navigator.userAgentData.getHighEntropyValues
    ? await navigator.userAgentData.getHighEntropyValues([
        'uaFullVersion',
        'fullVersionList',
        'platformVersion',
        'architecture',
        'bitness'
      ])
    : null;
  return {
    ua: navigator.userAgent,
    secureContext: window.isSecureContext,
    protocol: location.protocol,
    brands: navigator.userAgentData ? navigator.userAgentData.brands : null,
    highEntropy,
    getters: {
      userAgentData: src(Navigator.prototype, 'userAgentData'),
      language: src(Navigator.prototype, 'language'),
      languages: src(Navigator.prototype, 'languages'),
      vendor: src(Navigator.prototype, 'vendor')
    },
    language: navigator.language,
    languages: navigator.languages,
    vendor: navigator.vendor
  };
})()`;

function isNativeGetter(source) {
  return typeof source === 'string' && source.includes('[native code]');
}

async function probe(window, partition, label, baseUrl) {
  const view = new WebContentsView({
    webPreferences: {
      partition,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  window.contentView.addChildView(view);
  view.setBounds({ x: 0, y: 0, width: 800, height: 600 });

  try {
    const url = `${baseUrl}/?partition=${label}`;
    await view.webContents.loadURL(url);
    // Subresource requests carry the low- and high-entropy client hints; document
    // navigations in Electron do not include them.
    await view.webContents.executeJavaScript(
      `fetch('/hint.png?partition=${label}').then((response) => response.text())`,
      true
    );
    return await view.webContents.executeJavaScript(PROBE, true);
  } finally {
    try {
      window.contentView.removeChildView(view);
    } catch {
      // Not attached.
    }
    try {
      view.webContents.close();
    } catch {
      // Already destroyed.
    }
  }
}

function summarize(partition, data, request) {
  const uaChromium = (/Chrome\/([\d.]+)/.exec(data.ua) || [])[1] ?? null;
  const brands = data.brands ?? [];
  const clientUa = request?.headers?.['sec-ch-ua'] ?? '';
  const clientFull = request?.headers?.['sec-ch-ua-full-version-list'] ?? '';
  const hintMajor = (/"Chromium";v="(\d+)"/.exec(clientUa) || [])[1] ?? null;

  return {
    partition,
    ua: data.ua,
    secureContext: data.secureContext,
    protocol: data.protocol,
    uaChromium,
    brands,
    highEntropy: data.highEntropy,
    getters: data.getters,
    language: data.language,
    languages: data.languages,
    vendor: data.vendor,
    clientHints: {
      'sec-ch-ua': clientUa,
      'sec-ch-ua-full-version-list': clientFull,
    },
    checks: {
      uaHasElectron: /\bElectron\//.test(data.ua),
      uaChromiumMatches: uaChromium === CHROMIUM,
      highEntropyVersionMatches: data.highEntropy?.uaFullVersion === CHROMIUM,
      platformVersionMatches: data.highEntropy?.platformVersion === process.getSystemVersion(),
      noGoogleChromeBrand: !brands.some((brand) => brand.brand === 'Google Chrome'),
      noGoogleChromeHint:
        !clientUa.includes('Google Chrome') && !clientFull.includes('Google Chrome'),
      clientHintChromiumMatches: hintMajor === CHROMIUM_MAJOR,
      nativeGetters: Object.values(data.getters).every(isNativeGetter),
    },
  };
}

app.whenReady().then(async () => {
  const result = {
    electron: process.versions.electron,
    chromium: CHROMIUM,
    systemVersion: process.getSystemVersion(),
    ok: false,
  };
  let serverInfo;
  let window;

  try {
    serverInfo = await startServer();
    window = new BaseWindow({ width: 800, height: 600, title: 'Identity check', show: false });
    const baseUrl = `https://127.0.0.1:${serverInfo.port}`;

    const sharedData = await probe(window, 'persist:web', 'shared', baseUrl);
    const isolatedData = await probe(window, 'isolated-identity-check', 'isolated', baseUrl);

    const sharedRequest = serverInfo.requests.find(
      (r) => r.url.includes('hint.png') && r.url.includes('partition=shared')
    );
    const isolatedRequest = serverInfo.requests.find(
      (r) => r.url.includes('hint.png') && r.url.includes('partition=isolated')
    );

    result.shared = summarize('persist:web', sharedData, sharedRequest);
    result.isolated = summarize('isolated-identity-check', isolatedData, isolatedRequest);
    result.sameIdentity =
      result.shared.ua === result.isolated.ua &&
      JSON.stringify(result.shared.brands) === JSON.stringify(result.isolated.brands) &&
      result.shared.highEntropy?.uaFullVersion === result.isolated.highEntropy?.uaFullVersion;

    const checks = [
      ...Object.values(result.shared.checks),
      ...Object.values(result.isolated.checks),
      result.sameIdentity,
    ];
    result.ok = checks.every(Boolean);
  } catch (error) {
    result.error = String(error);
    result.stack = error instanceof Error ? error.stack : undefined;
  } finally {
    try {
      window?.destroy();
    } catch {
      // Ignore window cleanup failures.
    }
    serverInfo?.server.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }

  console.log(JSON.stringify(result, null, 2));
  app.exit(result.ok ? 0 : 1);
});
