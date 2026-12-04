import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(scriptDir, '..');
const require = createRequire(import.meta.url);
const electronBinary = require('electron');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-omnibox-'));
const port = 9449;

const result = { ok: false };
const child = spawn(
  electronBinary,
  ['.', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`],
  { cwd: desktopDir, stdio: ['ignore', 'pipe', 'pipe'] }
);
let stderr = '';
child.stderr?.on('data', (chunk) => {
  stderr += String(chunk);
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function listTargets() {
  return fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
}

async function waitForTarget(match) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const target = (await listTargets()).find(match);
      if (target) return target;
    } catch {
      // Electron is still starting.
    }
    await sleep(250);
  }
  throw new Error('target did not appear');
}

async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let seq = 0;
  const pending = new Map();
  ws.on('message', (raw) => {
    const message = JSON.parse(String(raw));
    if (!message.id) return;
    const resolve = pending.get(message.id);
    if (!resolve) return;
    pending.delete(message.id);
    resolve(message.result);
  });
  await new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
  });
  const evaluate = (expression) =>
    new Promise((resolve) => {
      const id = ++seq;
      pending.set(id, resolve);
      ws.send(
        JSON.stringify({
          id,
          method: 'Runtime.evaluate',
          params: { expression, awaitPromise: true, returnByValue: true },
        })
      );
    });
  return { ws, evaluate };
}

try {
  const shellTarget = await waitForTarget((entry) =>
    entry.url.endsWith('/renderer/ui/pages/index.html')
  );
  const shell = await connect(shellTarget);

  const loadDeadline = Date.now() + 8_000;
  while (Date.now() < loadDeadline) {
    const current = await shell.evaluate(`window.desktop.getState()`);
    if (current.result?.value?.loading === false) break;
    await sleep(200);
  }
  await sleep(1_500);

  const query = await shell.evaluate(`window.desktop.omniboxQuery({
    query: 'example.com',
    rect: { x: 120, y: 100, width: 480, height: 32 }
  })`);
  const suggestions = query.result?.value?.suggestions ?? [];
  result.suggestions = suggestions.map((item) => ({
    id: item.id,
    kind: item.kind,
    title: item.title,
  }));
  result.queryOk = query.result?.value?.ok === true && suggestions.length > 0;

  const snapshot = await shell.evaluate(`window.desktop.omniboxSnapshot()`);
  result.snapshot = snapshot.result?.value ?? null;
  const bounds = result.snapshot?.bounds;
  result.boundsBelowField =
    bounds?.x === 120 && bounds?.y === 132 && bounds?.width === 480 && bounds?.height === 44;
  result.topmost = result.snapshot?.topmost === true;

  const overlayTarget = await waitForTarget((entry) => entry.url.endsWith('/pages/omnibox.html'));
  const overlay = await connect(overlayTarget);

  let rows = { result: { value: [] } };
  const rowsDeadline = Date.now() + 4_000;
  while (Date.now() < rowsDeadline) {
    rows = await overlay.evaluate(
      `Array.from(document.querySelectorAll('.omnibox-row')).map((row) => row.textContent)`
    );
    if ((rows.result?.value ?? []).length > 0) break;
    await sleep(150);
  }
  result.rows = rows.result?.value ?? [];
  result.rowsRendered = (result.rows.length ?? 0) > 0;

  const click = await overlay.evaluate(`(() => {
    const row = document.querySelector('.omnibox-row');
    if (!row) return false;
    row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    return true;
  })()`);
  result.clicked = click.result?.value === true;
  await sleep(600);

  const state = await shell.evaluate(`window.desktop.getState()`);
  result.urlAfterAccept = state.result?.value?.url ?? null;
  result.navigated = String(result.urlAfterAccept || '').startsWith('https://example.com');

  const cleared = await overlay.evaluate(`document.querySelectorAll('.omnibox-row').length`);
  result.rowsAfterAccept = cleared.result?.value ?? null;
  result.overlayClosed = result.rowsAfterAccept === 0;

  const blocked = await shell.evaluate(`window.desktop.navigate('javascript:alert(1)')`);
  result.blockedError = blocked.result?.value?.error ?? null;
  result.blockedSchemeRejected = result.blockedError === 'blocked-scheme';

  await shell.evaluate(`window.desktop.navigate('localhost:3000')`);
  await sleep(300);
  const localhostState = await shell.evaluate(`window.desktop.getState()`);
  result.localhostUrl = localhostState.result?.value?.url ?? null;
  result.localhostUsesHttp = String(result.localhostUrl || '').startsWith('http://localhost:3000');

  result.ok =
    result.queryOk === true &&
    result.boundsBelowField === true &&
    result.topmost === true &&
    result.rowsRendered === true &&
    result.clicked === true &&
    result.navigated === true &&
    result.overlayClosed === true &&
    result.blockedSchemeRejected === true &&
    result.localhostUsesHttp === true;

  shell.ws.close();
  overlay.ws.close();
} catch (error) {
  result.error = String(error);
  result.stderr = stderr.slice(-4000);
} finally {
  child.kill('SIGTERM');
  await sleep(800);
  try {
    child.kill('SIGKILL');
  } catch {
    // Already gone.
  }
  fs.rmSync(profile, { recursive: true, force: true });
}

console.log(JSON.stringify(result, null, 2));
if (!result.ok) process.exitCode = 1;
