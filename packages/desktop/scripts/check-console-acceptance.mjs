/**
 * CDP acceptance check for the ported desktop console.
 *
 * Launches an isolated Electron instance (temporary workspace + alternate
 * backend ports), uploads fixtures, and drives the real UI through CDP to
 * verify the tags, tasks, settings, theme, and media library flows.
 *
 * Usage: pnpm --filter desktop check:console-acceptance
 */
import { execFileSync, spawn } from 'node:child_process';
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
const ffmpeg = require('ffmpeg-static');

const DEBUG_PORT = 9453;
const WS_PORT = 28765;
const HTTP_PORT = 28766;

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-console-accept-'));
const workspace = path.join(root, 'workspace');
const archiveDir = path.join(root, 'archive');
const profile = path.join(root, 'profile');
fs.mkdirSync(workspace, { recursive: true });
fs.mkdirSync(archiveDir, { recursive: true });
fs.mkdirSync(profile, { recursive: true });

const checks = {};
const steps = [];
const result = { ok: false, checks, steps };

function record(name, ok, detail) {
  checks[name] = detail === undefined ? ok : { ok, detail };
  steps.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : `: ${detail}`}`);
  if (!ok) throw new Error(`check failed: ${name}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(fn, { timeout = 10_000, interval = 200, label = 'condition' } = {}) {
  const start = Date.now();
  let lastError;
  while (Date.now() - start < timeout) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(interval);
  }
  throw new Error(
    `Timed out waiting for ${label}${lastError ? `: ${lastError.message ?? lastError}` : ''}`
  );
}

async function getTargets() {
  return fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`).then((response) => response.json());
}

async function waitForTarget(predicate, label) {
  return waitFor(
    async () => {
      const targets = await getTargets();
      return targets.find((target) => predicate(target.url, target));
    },
    { timeout: 20_000, label }
  );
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
    resolve(message);
  });

  await new Promise((resolve, reject) => {
    ws.on('open', resolve);
    ws.on('error', reject);
  });

  const evaluate = (expression) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, (message) => {
        if (message.error) {
          reject(new Error(message.error.message));
          return;
        }
        const details = message.result?.exceptionDetails;
        if (details) {
          reject(
            new Error(details.exception?.description ?? details.text ?? 'page evaluation failed')
          );
          return;
        }
        resolve(message.result?.result?.value);
      });
      ws.send(
        JSON.stringify({
          id,
          method: 'Runtime.evaluate',
          params: { expression, awaitPromise: true, returnByValue: true },
        })
      );
    });

  return { ws, evaluate, close: () => ws.close() };
}

async function clickText(page, selector, text) {
  return page.evaluate(
    `(() => {
      const norm = (value) => (value || '').replaceAll(' ', '').trim();
      const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find((entry) =>
        norm(entry.textContent).includes(norm(${JSON.stringify(text)}))
      );
      if (!element) return false;
      element.click();
      return true;
    })()`
  );
}

async function mouseClick(page, selector) {
  return page.evaluate(
    `(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (!element) return false;
      for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
        element.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
      }
      element.click();
      return true;
    })()`
  );
}

async function clickAttr(page, selector, attribute, value, contains = false) {
  return page.evaluate(
    `(() => {
      const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find((entry) => {
        const actual = entry.getAttribute(${JSON.stringify(attribute)}) || '';
        return ${contains ? 'actual.includes(' : 'actual === '}${JSON.stringify(value)}${contains ? ')' : ''};
      });
      if (!element) return false;
      element.click();
      return true;
    })()`
  );
}

async function setInput(page, selector, value) {
  return page.evaluate(
    `(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (!element) return false;
      const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(prototype, 'value').set;
      setter.call(element, ${JSON.stringify(value)});
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      element.blur();
      return true;
    })()`
  );
}

async function textOf(page) {
  return page.evaluate('document.body.innerText');
}

async function backend(shell, method, params = {}) {
  const response = await shell.evaluate(
    `window.desktop.backendRequest(${JSON.stringify(method)}, ${JSON.stringify(params)})`
  );
  if (!response || !response.ok || !response.result) {
    throw new Error(`backend ${method} unavailable: ${response?.error ?? 'no result'}`);
  }
  if (response.result.success === false) {
    throw new Error(`backend ${method} failed: ${response.result.error ?? 'unknown'}`);
  }
  return response.result.data;
}

async function activate(shell, section, pageFile) {
  await shell.evaluate(`window.desktop.sectionActivate(${JSON.stringify(section)})`);
  const target = await waitForTarget(
    (url) => url.endsWith(`/pages/${pageFile}`),
    `${section} section target`
  );
  const page = await connect(target);
  await waitFor(async () => (await textOf(page)).length > 0, { label: `${section} text` });
  return page;
}

function makeFixtures() {
  const pngPath = path.join(root, 'fixture.png');
  execFileSync(ffmpeg, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=red:s=64x64:d=1',
    '-frames:v',
    '1',
    '-update',
    '1',
    pngPath,
  ]);

  const mp4Path = path.join(root, 'fixture.mp4');
  execFileSync(ffmpeg, [
    '-y',
    '-f',
    'lavfi',
    '-i',
    'color=c=black:s=64x64:d=1',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    mp4Path,
  ]);
  return {
    png: fs.readFileSync(pngPath),
    mp4: fs.readFileSync(mp4Path),
  };
}

async function upload(bytes, mimeType, sourceUrl) {
  const response = await fetch(`http://127.0.0.1:${HTTP_PORT}/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': mimeType,
      'X-Source-Url': sourceUrl,
    },
    body: bytes,
  });
  if (!response.ok) {
    throw new Error(`upload failed: ${response.status} ${await response.text()}`);
  }
  return response.json();
}

function findTag(tags, name) {
  return tags.find((tag) => tag.name === name || tag.label === name);
}

async function main() {
  const fixtures = makeFixtures();

  const child = spawn(
    electronBinary,
    ['.', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`],
    {
      cwd: desktopDir,
      env: {
        ...process.env,
        VFS_WORKSPACE: workspace,
        CAPTURE_BACKEND_WS_PORT: String(WS_PORT),
        CAPTURE_BACKEND_HTTP_PORT: String(HTTP_PORT),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  let stderr = '';
  child.stderr?.on('data', (chunk) => {
    stderr += String(chunk);
  });
  result.pid = child.pid;

  try {
    const shellTarget = await waitForTarget(
      (url) => url.endsWith('/renderer/ui/pages/index.html'),
      'shell target'
    );
    const shell = await connect(shellTarget);

    await waitFor(
      async () => {
        try {
          const health = await fetch(`http://127.0.0.1:${HTTP_PORT}/health`).then((response) =>
            response.json()
          );
          return health?.status === 'ok';
        } catch {
          return false;
        }
      },
      { timeout: 20_000, label: 'isolated backend health' }
    );
    record('isolatedBackend', true, `workspace=${workspace}`);

    const pngResult = await upload(fixtures.png, 'image/png', 'https://example.com/accept.png');
    const mp4Result = await upload(fixtures.mp4, 'video/mp4', 'https://example.com/accept.mp4');
    record('fixturesUploaded', Boolean(pngResult.hash && mp4Result.hash), {
      png: pngResult.hash,
      mp4: mp4Result.hash,
    });

    await backend(shell, 'applyClassification', {
      hash: pngResult.hash,
      tags: ['accept-test-a', 'accept-test-b'],
      confidence: 0.9,
      modelUsed: 'acceptance',
    });

    // ── Library ────────────────────────────────────────────────────────────
    const library = await activate(shell, 'library', 'library.html');
    await waitFor(async () => (await textOf(library)).includes('VFS 已连接'), {
      label: 'library connected',
    });
    await clickText(library, 'button', '刷新');
    await waitFor(async () => (await textOf(library)).includes('共 2 个'), {
      label: 'library fixture count',
    });
    const thumbOk = await waitFor(
      async () =>
        library.evaluate(
          `[...document.querySelectorAll('img')].some((img) => img.complete && img.naturalWidth > 0)`
        ),
      { timeout: 15_000, label: 'library thumbnail' }
    ).catch(() => false);
    record('libraryThumbnails', thumbOk === true);

    await setInput(library, 'input[aria-label="搜索媒体"]', 'tag:accept-test-a');
    await sleep(800);
    await waitFor(async () => (await textOf(library)).includes('找到 1 项'), {
      label: 'tag search filter',
    });
    record('librarySearchTagFilter', true);

    await clickAttr(library, '[aria-label="打开媒体"]', 'aria-label', '打开媒体');
    await waitFor(async () => (await textOf(library)).includes('文件信息'), {
      label: 'media detail',
    });
    const imageOk = await library.evaluate(
      `[...document.querySelectorAll('img')].some((img) => img.naturalWidth > 0)`
    );
    record('libraryImageDetail', imageOk === true);
    const downloadButton = await library.evaluate(
      `Boolean(document.querySelector('[title="下载原图"]'))`
    );
    record('libraryDownloadButton', downloadButton === true);
    await clickAttr(library, '[title="关闭"]', 'title', '关闭');

    // Export the single filtered item and intercept the browser anchor click.
    await clickText(library, 'button', '选择');
    await waitFor(async () => (await textOf(library)).includes('全选当前'), {
      label: 'selection mode',
    });
    await clickText(library, 'button', '全选当前');
    await library.evaluate(
      `(() => {
        window.__consoleExportClicks = 0;
        const prototype = HTMLAnchorElement.prototype;
        if (!prototype.__acceptancePatched) {
          const original = prototype.click;
          prototype.click = function (...args) {
            window.__consoleExportClicks += 1;
            return original.apply(this, args);
          };
          prototype.__acceptancePatched = true;
        }
      })()`
    );
    await clickText(library, 'button', '导出');
    await waitFor(async () => (await library.evaluate('window.__consoleExportClicks || 0')) > 0, {
      timeout: 15_000,
      label: 'export anchor click',
    });
    record('libraryExport', true);
    await clickText(library, 'button', '退出选择');

    // Requeue classification from the detail view.
    await clickAttr(library, '[aria-label="打开媒体"]', 'aria-label', '打开媒体');
    await waitFor(async () => (await textOf(library)).includes('文件信息'), {
      label: 'detail for requeue',
    });
    await clickAttr(library, '[aria-label="更多操作"]', 'aria-label', '更多操作');
    await waitFor(async () => (await textOf(library)).includes('重新分类'), {
      label: 'detail more menu',
    });
    await clickText(library, '.ant-dropdown-menu-item', '重新分类');
    await sleep(800);
    const pngTasks = await backend(shell, 'getTasksByHash', { hash: pngResult.hash });
    record(
      'libraryRequeue',
      Array.isArray(pngTasks) && pngTasks.some((task) => task.task_type === 'classify'),
      Array.isArray(pngTasks) ? pngTasks.length : 0
    );
    await clickAttr(library, '[title="关闭"]', 'title', '关闭');

    // Move to trash, verify, restore all, then purge.
    await clickAttr(library, '[aria-label="打开媒体"]', 'aria-label', '打开媒体');
    await waitFor(async () => (await textOf(library)).includes('文件信息'), {
      label: 'detail for trash',
    });
    await clickAttr(library, '[title="删除"]', 'title', '删除');
    await sleep(400);
    await clickText(library, '.ant-modal button', '移入回收站');
    await sleep(800);
    const trashed = await backend(shell, 'listFiles', {
      status: 'trashed',
      limit: 50,
    });
    record(
      'libraryTrash',
      Array.isArray(trashed?.items) && trashed.items.some((item) => item.hash === pngResult.hash)
    );

    await clickText(library, '.ant-segmented-item', '回收站');
    await waitFor(async () => (await textOf(library)).includes('恢复全部'), {
      label: 'trash view',
    });
    await clickText(library, 'button', '恢复全部');
    await sleep(400);
    await clickText(library, '.ant-modal button', '恢复全部');
    await sleep(1000);
    const restored = await backend(shell, 'listFiles', { status: 'active', limit: 50 });
    record(
      'libraryRestore',
      Array.isArray(restored?.items) && restored.items.some((item) => item.hash === pngResult.hash)
    );

    await clickText(library, '.ant-segmented-item', '媒体库');
    await setInput(library, 'input[aria-label="搜索媒体"]', 'type:video');
    await sleep(800);
    await waitFor(async () => (await textOf(library)).includes('找到 1 项'), {
      label: 'video filter',
    });
    await clickAttr(library, '[aria-label="打开媒体"]', 'aria-label', '打开媒体');
    await waitFor(
      async () => (await library.evaluate(`Boolean(document.querySelector('video'))`)) === true,
      { label: 'video element' }
    );
    const videoReady = await waitFor(
      async () => {
        const readyState = await library.evaluate(
          `document.querySelector('video')?.readyState ?? 0`
        );
        return readyState >= 1 ? readyState : 0;
      },
      { timeout: 15_000, label: 'video metadata' }
    );
    record('libraryVideoPlayback', videoReady >= 1, `readyState=${videoReady}`);
    await clickAttr(library, '[title="关闭"]', 'title', '关闭');

    // Purge the PNG fixture through the trash UI.
    await setInput(library, 'input[aria-label="搜索媒体"]', 'tag:accept-test-a');
    await sleep(800);
    await waitFor(async () => (await textOf(library)).includes('找到 1 项'), {
      label: 'purge filter',
    });
    await clickAttr(library, '[aria-label="打开媒体"]', 'aria-label', '打开媒体');
    await waitFor(async () => (await textOf(library)).includes('文件信息'), {
      label: 'detail for purge',
    });
    await clickAttr(library, '[title="删除"]', 'title', '删除');
    await sleep(400);
    await clickText(library, '.ant-modal button', '移入回收站');
    await sleep(800);
    await clickText(library, '.ant-segmented-item', '回收站');
    await waitFor(async () => (await textOf(library)).includes('清空回收站'), {
      label: 'trash view for purge',
    });
    await clickText(library, 'button', '清空回收站');
    await sleep(400);
    await clickText(library, '.ant-modal button', '清空回收站');
    await sleep(1000);
    const purged = await backend(shell, 'listFiles', { status: 'all', limit: 50 });
    record(
      'libraryPurge',
      Array.isArray(purged?.items) && !purged.items.some((item) => item.hash === pngResult.hash)
    );
    library.close();

    // Re-upload an image so the AI queue has an eligible media item after the
    // purge flow (the content hash is identical; the purged file is recreated).
    const taskFixture = await upload(
      fixtures.png,
      'image/png',
      'https://example.com/accept-task.png'
    );
    record('taskFixtureUploaded', Boolean(taskFixture.hash), taskFixture.hash);

    // ── Tags ───────────────────────────────────────────────────────────────
    const tags = await activate(shell, 'tags', 'tags.html');
    await waitFor(
      async () => (await tags.evaluate(`document.querySelectorAll('.ant-tag').length`)) > 0,
      { label: 'tag chips' }
    );
    const tagCount = await tags.evaluate(`document.querySelectorAll('.ant-tag').length`);
    record('tagsRendered', tagCount > 0, tagCount);

    // Pin accept-test-a.
    await clickAttr(tags, '.ant-tag', 'title', 'accept-test-a', true);
    await sleep(300);
    await clickText(tags, '.ant-dropdown-menu-item', '置顶');
    await sleep(600);
    let tagRecords = await backend(shell, 'listTags', { limit: 500 });
    const tagA = findTag(tagRecords, 'accept-test-a');
    record('tagsPin', tagA?.is_pinned === 1, tagA?.is_pinned);

    // Rename accept-test-a.
    await clickAttr(tags, '.ant-tag', 'title', 'accept-test-a', true);
    await sleep(300);
    await clickText(tags, '.ant-dropdown-menu-item', '重命名');
    await waitFor(
      async () =>
        (await tags.evaluate(`Boolean(document.querySelector('.ant-modal input'))`)) === true,
      { label: 'rename modal' }
    );
    await setInput(tags, '.ant-modal input', 'accept-test-a-renamed');
    await clickText(tags, '.ant-modal-footer button', '保存');
    await sleep(900);
    tagRecords = await backend(shell, 'listTags', { limit: 500 });
    record(
      'tagsRename',
      tagRecords.some((tag) => tag.name === 'accept-test-a-renamed') &&
        !tagRecords.some((tag) => tag.name === 'accept-test-a')
    );

    // Merge the renamed tag into accept-test-b.
    await clickAttr(tags, '.ant-tag', 'title', 'accept-test-a-renamed', true);
    await sleep(400);
    await clickText(tags, '.ant-dropdown-menu-item', '合并到');
    await waitFor(
      async () =>
        (await tags.evaluate(`Boolean(document.querySelector('.ant-modal .ant-select'))`)) === true,
      { label: 'merge modal' }
    );
    await mouseClick(tags, '.ant-modal .ant-select');
    await sleep(400);
    await clickText(tags, '.ant-select-item-option', 'accept-test-b');
    await sleep(400);
    await clickText(tags, '.ant-modal-footer button', '合并');
    await sleep(1000);
    tagRecords = await backend(shell, 'listTags', { limit: 500 });
    const tagB = findTag(tagRecords, 'accept-test-b');
    record('tagsMerge', !findTag(tagRecords, 'accept-test-a-renamed') && Boolean(tagB));

    // Delete accept-test-b via the tag close icon.
    await tags.evaluate(
      `(() => {
        const chip = [...document.querySelectorAll('.ant-tag')].find((entry) =>
          (entry.getAttribute('title') || '').includes('accept-test-b')
        );
        const close = chip?.querySelector('.ant-tag-close-icon');
        close?.click();
      })()`
    );
    await sleep(400);
    await clickText(tags, '.ant-modal button', '删除');
    await sleep(800);
    tagRecords = await backend(shell, 'listTags', { limit: 500 });
    record('tagsDelete', !findTag(tagRecords, 'accept-test-b'));
    tags.close();

    // ── Tasks ──────────────────────────────────────────────────────────────
    const tasks = await activate(shell, 'tasks', 'tasks.html');
    await waitFor(async () => (await textOf(tasks)).includes('队列进度'), {
      label: 'task console',
    });

    const schedulerBefore = await backend(shell, 'getSchedulerStatus');
    const beforeState = schedulerBefore?.byType?.classify?.state;
    await clickAttr(tasks, '[aria-label="AI 分类运行开关"]', 'aria-label', 'AI 分类运行开关');
    await sleep(800);
    const schedulerToggled = await backend(shell, 'getSchedulerStatus');
    const toggledState = schedulerToggled?.byType?.classify?.state;
    record('tasksSchedulerToggle', toggledState !== beforeState, `${beforeState}->${toggledState}`);
    if (toggledState !== beforeState) {
      await clickAttr(tasks, '[aria-label="AI 分类运行开关"]', 'aria-label', 'AI 分类运行开关');
      await sleep(600);
    }

    const classifyCardClick = (text) =>
      tasks.evaluate(
        `(() => {
          const norm = (value) => (value || '').replaceAll(' ', '').trim();
          const card = [...document.querySelectorAll('.ant-card')].find((entry) =>
            norm(entry.textContent).includes('AI分类') && norm(entry.textContent).includes('队列进度')
          );
          if (!card) return false;
          const button = [...card.querySelectorAll('button')].find((entry) =>
            norm(entry.textContent).includes(norm(${JSON.stringify(text)}))
          );
          if (!button) return false;
          button.click();
          return true;
        })()`
      );

    await classifyCardClick('更多');
    await sleep(300);
    await clickText(tasks, '.ant-dropdown-menu-item', '清空本类队列');
    await sleep(400);
    await clickText(tasks, '.ant-modal button', '清空');
    await sleep(800);
    const clearedQueue = await backend(shell, 'getQueueStatus');
    record(
      'tasksClearQueue',
      (clearedQueue?.byType?.classify?.total ?? 0) === 0,
      clearedQueue?.byType?.classify?.total
    );

    await classifyCardClick('更多');
    await sleep(300);
    await clickText(tasks, '.ant-dropdown-menu-item', '全量重扫');
    await sleep(400);
    await clickText(tasks, '.ant-modal button', '重扫');
    await sleep(1200);
    const rescannedQueue = await backend(shell, 'getQueueStatus');
    record(
      'tasksRescanQueue',
      (rescannedQueue?.byType?.classify?.total ?? 0) > 0,
      rescannedQueue?.byType?.classify?.total
    );

    const retryButton = await tasks.evaluate(
      `[...document.querySelectorAll('button')].some((button) => (button.textContent || '').replaceAll(' ', '').trim().includes('重试失败任务'))`
    );
    record('tasksRetryButton', retryButton === true);

    // Archive configuration and run.
    await setInput(tasks, 'input[aria-label="归档目标目录"]', archiveDir);
    await tasks.evaluate(
      `(() => {
        const card = [...document.querySelectorAll('.ant-card')].find((entry) =>
          (entry.textContent || '').includes('媒体归档')
        );
        const norm = (value) => (value || '').replaceAll(' ', '').trim();
        const button = [...(card?.querySelectorAll('button') ?? [])].find((entry) =>
          norm(entry.textContent) === '保存'
        );
        button?.click();
      })()`
    );
    await sleep(800);
    let archiveStatus = await backend(shell, 'getMediaArchiveStatus');
    record(
      'tasksArchiveTarget',
      archiveStatus?.targetPath === archiveDir,
      archiveStatus?.targetPath
    );

    await tasks.evaluate(
      `(() => {
        const item = [...document.querySelectorAll('.ant-form-item')].find((entry) =>
          (entry.textContent || '').includes('启用归档')
        );
        item?.querySelector('.ant-switch')?.click();
      })()`
    );
    await sleep(1000);
    archiveStatus = await backend(shell, 'getMediaArchiveStatus');
    record('tasksArchiveEnable', archiveStatus?.enabled === true, archiveStatus?.enabled);

    await clickText(tasks, 'button', '立即归档');
    await sleep(1500);
    archiveStatus = await backend(shell, 'getMediaArchiveStatus');
    record(
      'tasksArchiveRun',
      Boolean(archiveStatus?.lastRunAt) || archiveStatus?.running === true,
      archiveStatus?.lastRunAt ?? archiveStatus?.running
    );

    await tasks.evaluate(
      `(() => {
        const item = [...document.querySelectorAll('.ant-form-item')].find((entry) =>
          (entry.textContent || '').includes('启用归档')
        );
        item?.querySelector('.ant-switch')?.click();
      })()`
    );
    await sleep(800);
    archiveStatus = await backend(shell, 'getMediaArchiveStatus');
    record('tasksArchiveDisable', archiveStatus?.enabled === false, archiveStatus?.enabled);
    tasks.close();

    // ── Settings, theme, and desktop controls ──────────────────────────────
    const settings = await activate(shell, 'settings', 'desktop-settings.html');
    await waitFor(async () => (await textOf(settings)).includes('Ollama 设置'), {
      label: 'settings cards',
    });

    const configBefore = await backend(shell, 'getConfig');
    await settings.evaluate(
      `(() => {
        const item = [...document.querySelectorAll('.ant-form-item')].find((entry) =>
          (entry.textContent || '').includes('启用视频捕获')
        );
        item?.querySelector('.ant-switch')?.click();
      })()`
    );
    await sleep(800);
    const configToggled = await backend(shell, 'getConfig');
    record(
      'settingsVideoCaptureSave',
      configToggled?.captureVideos === !configBefore.captureVideos,
      `${configBefore.captureVideos}->${configToggled?.captureVideos}`
    );
    await settings.evaluate(
      `(() => {
        const item = [...document.querySelectorAll('.ant-form-item')].find((entry) =>
          (entry.textContent || '').includes('启用视频捕获')
        );
        item?.querySelector('.ant-switch')?.click();
      })()`
    );
    await sleep(700);

    // Theme: select 暗色 through the real control.
    await settings.evaluate(
      `(() => {
        const card = [...document.querySelectorAll('.ant-card')].find((entry) =>
          (entry.textContent || '').includes('外观')
        );
        const element = card?.querySelector('.ant-select');
        if (!element) return false;
        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
          element.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
        }
        element.click();
        return true;
      })()`
    );
    await sleep(400);
    await clickText(settings, '.ant-select-item-option', '主题：暗色');
    await sleep(600);
    const settingsTheme = await settings.evaluate(
      `({ theme: document.documentElement.dataset.theme, saved: localStorage.getItem('desktop-console-theme') })`
    );
    record(
      'settingsThemeSave',
      settingsTheme?.theme === 'dark' && settingsTheme?.saved === 'dark',
      settingsTheme
    );

    const tagsForTheme = await activate(shell, 'tags', 'tags.html');
    await sleep(500);
    const tagsTheme = await tagsForTheme.evaluate(`document.documentElement.dataset.theme`);
    record('themeCrossSection', tagsTheme === 'dark', tagsTheme);
    tagsForTheme.close();

    const settingsAgain = await activate(shell, 'settings', 'desktop-settings.html');
    await sleep(500);
    const desktopControls = await settingsAgain.evaluate(`({
      shared: [...document.querySelectorAll('button')].some((b) => (b.textContent || '').includes('共享登录')),
      isolated: [...document.querySelectorAll('button')].some((b) => (b.textContent || '').includes('独立会话')),
      restart: [...document.querySelectorAll('button')].some((b) => (b.textContent || '').includes('重启后端')),
      sessionPartition: (document.body.innerText || '').includes('persist:web'),
    })`);
    record(
      'settingsDesktopControls',
      desktopControls?.shared === true &&
        desktopControls?.isolated === true &&
        desktopControls?.restart === true &&
        desktopControls?.sessionPartition === true,
      desktopControls
    );

    // Backend restart is last because it recreates the backend process.
    await clickText(settingsAgain, 'button', '重启后端');
    await waitFor(
      async () => {
        const state = await shell.evaluate('window.desktop.backendGetState()');
        return state?.status === 'running';
      },
      { timeout: 20_000, label: 'backend restart' }
    );
    record('settingsBackendRestart', true);

    // No section target may load the extension Options build.
    const targets = await getTargets();
    const sectionUrls = targets
      .map((target) => target.url)
      .filter((url) => /\/pages\/(library|tags|tasks|downloads|desktop-settings)\.html$/.test(url));
    record(
      'noExtensionOptionsTargets',
      sectionUrls.every((url) => url.startsWith('file://')) &&
        targets.every((target) => !target.url.startsWith('options://')),
      sectionUrls
    );
    result.targets = targets.map((target) => target.url);

    settingsAgain.close();
    shell.close();
    result.ok = Object.values(checks).every((entry) =>
      entry && typeof entry === 'object' ? entry.ok !== false : entry === true
    );
  } finally {
    child.kill('SIGTERM');
    await sleep(900);
    try {
      child.kill('SIGKILL');
    } catch {
      // Already gone.
    }
    fs.rmSync(root, { recursive: true, force: true });
  }

  if (!result.ok) {
    result.stderr = stderr.slice(-4000);
  }
}

main()
  .catch((error) => {
    result.ok = false;
    result.error = String(error);
    result.stderr = result.stderr ?? '';
  })
  .finally(() => {
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 1;
  });
