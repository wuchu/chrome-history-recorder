const { app, BaseWindow, WebContentsView } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

function startTestServer() {
  const pages = {
    '/login': `<!doctype html>
<html>
  <head><title>Sign in</title></head>
  <body>
    <h1>Sign in</h1>
    <form action="/login" method="post">
      <label>Account <input name="account"></label>
      <label>Password <input type="password" name="password"></label>
      <button type="submit">Sign in</button>
    </form>
  </body>
</html>`,
    '/verify': `<!doctype html>
<html>
  <head><title>Security check</title></head>
  <body>
    <h1>Security check</h1>
    <div class="captcha">Verify you are human</div>
  </body>
</html>`,
  };

  const server = http.createServer((request, response) => {
    const html = pages[request.url] ?? '<html><body>Home</body></html>';
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(html);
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
  const result = { target: 'login+verify' };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signin-check-'));
  let store;
  let manager;
  let window;
  let view;
  let server;
  let monitor;

  try {
    const Database = require('better-sqlite3-electron');
    const { AgentRunStore } = require('../dist/agent/run-store');
    const { AgentRunManager } = require('../dist/agent/run-manager');
    const { SignInMonitor } = require('../dist/agent/sign-in');
    const { createWebContentsSignInPage } = require('../dist/agent/tools/web-contents-signin-page');

    const serverInfo = await startTestServer();
    server = serverInfo.server;
    const baseUrl = `http://127.0.0.1:${serverInfo.port}`;
    result.baseUrl = baseUrl;

    window = new BaseWindow({ width: 800, height: 600, title: 'P6.7 check' });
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

    let nextId = 0;
    store = new AgentRunStore({
      databasePath: path.join(dir, 'agent-runs.db'),
      Database,
      idFactory: () => `signin-run-${++nextId}`,
    });
    manager = new AgentRunManager({ store });
    manager.setDriver({
      start: async () => undefined,
      pause: async () => undefined,
      resume: async () => undefined,
      stop: async () => undefined,
      takeover: async () => undefined,
    });

    const detections = [];
    monitor = new SignInMonitor({
      getPage: () => createWebContentsSignInPage(view.webContents),
      getActiveRun: () => manager.getActiveRun(),
      onTakeover: async (run, detection) => {
        detections.push(detection);
        await manager.requestTakeover(
          run.id,
          detection.kind === 'verification' ? 'verification-required' : 'sign-in-required'
        );
      },
      onError: (error, context) => {
        result.errors = [...(result.errors ?? []), `${context}: ${String(error)}`];
      },
    });

    const signInRun = await manager.start({ goal: 'sign-in detection' });
    await view.webContents.loadURL(`${baseUrl}/login`);
    await monitor.checkNow();
    const afterSignIn = manager.getRun(signInRun.id);
    result.signIn = {
      detection: detections[0] ?? null,
      status: afterSignIn?.status ?? null,
      statusReason: afterSignIn?.statusReason ?? null,
    };
    await manager.stop(signInRun.id);

    const verifyRun = await manager.start({ goal: 'verification detection' });
    await view.webContents.loadURL(`${baseUrl}/verify`);
    await monitor.checkNow();
    const afterVerify = manager.getRun(verifyRun.id);
    result.verify = {
      detection: detections[1] ?? null,
      status: afterVerify?.status ?? null,
      statusReason: afterVerify?.statusReason ?? null,
    };

    result.ok =
      result.signIn.status === 'waiting_for_user' &&
      result.signIn.statusReason === 'sign-in-required' &&
      result.signIn.detection?.kind === 'sign-in' &&
      result.verify.status === 'waiting_for_user' &&
      result.verify.statusReason === 'verification-required' &&
      result.verify.detection?.kind === 'verification';

    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    result.error = String(error);
    result.stack = error instanceof Error ? error.stack : undefined;
    console.log(JSON.stringify(result, null, 2));
  } finally {
    monitor?.dispose();
    manager?.dispose();
    store?.close();
    try {
      view?.webContents.close();
    } catch {
      // Ignore view cleanup failures.
    }
    try {
      window?.destroy();
    } catch {
      // Ignore window cleanup failures.
    }
    server?.close();
    fs.rmSync(dir, { recursive: true, force: true });
    app.quit();
  }
});
