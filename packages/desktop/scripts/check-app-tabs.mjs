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
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-sections-'));
const port = 9447;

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

async function waitForTarget() {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) =>
        response.json()
      );
      const target = list.find((entry) => entry.url.endsWith('/renderer/index.html'));
      if (target) return target;
    } catch {
      // Electron is still starting.
    }
    await sleep(250);
  }
  throw new Error('renderer target did not appear');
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
  const target = await waitForTarget();
  const { ws, evaluate } = await connect(target);

  const initial = await evaluate(`window.desktop.sectionGetState()`);
  result.initialSection = initial.result?.value?.activeSection ?? null;

  const library = await evaluate(`window.desktop.sectionActivate('library')`);
  await sleep(700);
  result.libraryOk = library.result?.value?.ok === true;
  result.libraryActive = (
    await evaluate(`window.desktop.sectionGetState()`)
  ).result?.value?.activeSection;
  result.bodyClassLibrary = await evaluate(
    `document.body.classList.contains('section-library')`
  ).then((value) => value.result?.value === true);

  const settings = await evaluate(`window.desktop.sectionActivate('settings')`);
  const downloads = await evaluate(`window.desktop.sectionActivate('downloads')`);
  await sleep(500);
  result.settingsOk = settings.result?.value?.ok === true;
  result.downloadsOk = downloads.result?.value?.ok === true;

  const tabs = await evaluate(`window.desktop.tabsGetState()`);
  result.pageTabsOnly = (tabs.result?.value?.tabs ?? []).every(
    (tab) => !('kind' in tab) && !('appRoute' in tab)
  );

  const panels = await evaluate(`window.desktop.appSetPanelState('capture', true)`);
  await sleep(300);
  result.panels = panels.result?.value?.panels ?? null;

  // Opening a page while a section is active should switch back to Home.
  const navigate = await evaluate(`window.desktop.navigate('https://example.com')`);
  await sleep(600);
  const afterNavigate = await evaluate(`window.desktop.sectionGetState()`);
  result.navigateSwitchesHome = afterNavigate.result?.value?.activeSection === 'home';
  const navTabs = await evaluate(`window.desktop.tabsGetState()`);
  result.navigateOk =
    navigate.result?.value?.ok === true &&
    (navTabs.result?.value?.tabs ?? []).some((tab) => tab.active);

  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) =>
    response.json()
  );
  result.targets = targets.map((entry) => entry.url);

  result.ok =
    result.initialSection === 'home' &&
    result.libraryOk === true &&
    result.libraryActive === 'library' &&
    result.bodyClassLibrary === true &&
    result.settingsOk === true &&
    result.downloadsOk === true &&
    result.pageTabsOnly === true &&
    result.panels?.captureOpen === true &&
    result.navigateSwitchesHome === true &&
    result.navigateOk === true &&
    result.targets.some((url) => url.startsWith('options://local/options.html')) &&
    result.targets.some((url) => url.endsWith('/downloads.html'));

  ws.close();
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
