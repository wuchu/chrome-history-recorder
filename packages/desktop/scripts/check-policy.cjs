const { app, BaseWindow, WebContentsView } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

function startTestServer() {
  const server = http.createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(
      `<html><head><title>Policy check</title></head><body><h1>Policy check</h1><p>${request.url}</p></body></html>`
    );
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('test server did not bind'));
        return;
      }
      resolve({ server, port: address.port });
    });
  });
}

app.whenReady().then(async () => {
  const result = {};
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'policy-check-'));
  let window;
  let view;
  let server;

  try {
    const { AgentPolicy } = require('../dist/agent/policy');
    const { PageFailureTracker } = require('../dist/agent/retry');
    const { createBrowserTools } = require('../dist/agent/tools/browser-tools');
    const { createWebContentsBrowserPage } = require('../dist/agent/tools/web-contents-page');

    const serverInfo = await startTestServer();
    server = serverInfo.server;
    const baseUrl = `http://127.0.0.1:${serverInfo.port}`;
    result.baseUrl = baseUrl;

    window = new BaseWindow({ width: 800, height: 600, title: 'P6.8 check' });
    view = new WebContentsView({
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    window.contentView.addChildView(view);
    view.setBounds({ x: 0, y: 0, width: 800, height: 600 });
    window.show();
    window.focus();
    await view.webContents.loadURL('about:blank');

    const policy = new AgentPolicy({
      allowedDomains: ['127.0.0.1'],
      excludedDomains: [],
      minDomainIntervalMs: 300,
    });
    const failureTracker = new PageFailureTracker({ maxFailures: 2 });
    const tools = createBrowserTools({
      getPage: () => createWebContentsBrowserPage(view.webContents),
      policy,
      failureTracker,
      navigateAttempts: 1,
      retryBaseDelayMs: 0,
    });
    const context = {
      runId: 'policy-check',
      toolCallId: 'policy-1',
      signal: new AbortController().signal,
    };
    const run = (name, args) => {
      const handler = tools.handlers[name];
      if (!handler) throw new Error(`missing handler ${name}`);
      return handler(args, context);
    };

    await run('navigate', { url: `${baseUrl}/` });
    result.allowedNavigate = view.webContents.getURL();

    try {
      await run('navigate', { url: 'https://example.com/' });
      result.blockedDomain = 'not-blocked';
    } catch (error) {
      result.blockedDomain = String(error);
    }

    try {
      await run('navigate', { url: `${baseUrl}/logout` });
      result.blockedPath = 'not-blocked';
    } catch (error) {
      result.blockedPath = String(error);
    }

    const started = Date.now();
    await run('observe', { includeScreenshot: false, includeNetwork: false });
    await run('observe', { includeScreenshot: false, includeNetwork: false });
    result.pacingElapsedMs = Date.now() - started;

    const badUrl = 'http://127.0.0.1:1/';
    try {
      await run('navigate', { url: badUrl });
      result.retryFirst = 'not-failed';
    } catch (error) {
      result.retryFirst = String(error);
    }
    try {
      await run('navigate', { url: badUrl });
      result.retrySecond = 'not-failed';
    } catch (error) {
      result.retrySecond = String(error);
      result.retryTerminalCode = error?.code ?? null;
    }

    result.ok =
      result.allowedNavigate === `${baseUrl}/` &&
      String(result.blockedDomain).includes('allowed domain') &&
      String(result.blockedPath).includes('state-changing') &&
      result.pacingElapsedMs >= 250 &&
      String(result.retryFirst).includes('1/2 page failures') &&
      result.retryTerminalCode === 'page-failure-limit';

    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    result.error = String(error);
    result.stack = error instanceof Error ? error.stack : undefined;
    console.log(JSON.stringify(result, null, 2));
  } finally {
    try {
      view?.webContents.close();
    } catch {
      // Ignore cleanup failures.
    }
    try {
      window?.destroy();
    } catch {
      // Ignore cleanup failures.
    }
    server?.close();
    fs.rmSync(dir, { recursive: true, force: true });
    app.quit();
  }
});
