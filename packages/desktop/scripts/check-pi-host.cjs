const { app, BaseWindow, WebContentsView } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const WORKER = path.join(__dirname, '..', 'pi-worker', 'agent-worker.mjs');
const MODEL =
  process.env.PI_AGENT_MODEL || 'fredrezones55/Gemma-4-Uncensored-HauhauCS-Aggressive:e4b';
const MODE = process.env.PI_HOST_CHECK_MODE || 'simple';

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let index = 0; index < buffer.length; index += 1) {
    crc ^= buffer[index];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function makeSolidPng(width, height) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const offset = row + 1 + x * 4;
      raw[offset] = 220;
      raw[offset + 1] = 60;
      raw[offset + 2] = 40;
      raw[offset + 3] = 255;
    }
  }

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const TEST_PNG = makeSolidPng(320, 240);

function startTestServer() {
  const html = `<!doctype html>
<html>
  <head><title>P6.4 Browser Tools</title></head>
  <body>
    <h1>P6.4 Browser Tools</h1>
    <p>This page contains a cat image and a video element.</p>
    <img src="/cat.png" alt="cat" width="320" height="240">
    <video src="/clip.mp4" poster="/cat.png" width="320" height="180" controls></video>
    <a href="/next">Next page</a>
  </body>
</html>`;

  const server = http.createServer((request, response) => {
    if (request.url === '/cat.png') {
      response.writeHead(200, { 'content-type': 'image/png' });
      response.end(TEST_PNG);
      return;
    }
    if (request.url === '/clip.mp4') {
      response.writeHead(404, { 'content-type': 'text/plain' });
      response.end('not found');
      return;
    }
    if (request.url === '/next') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<html><head><title>Next</title></head><body>Next page</body></html>');
      return;
    }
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pi-host-check-'));
  const result = { model: MODEL, mode: MODE, agentDir: dir };
  let store;
  let manager;
  let host;
  let browserWindow = null;
  let browserView = null;
  let server = null;
  let mediaTools = null;
  let captureDir = null;
  let saveCandidateFn = null;
  const savedCounts = [];

  try {
    const Database = require('better-sqlite3-electron');
    const { AgentRunStore } = require('../dist/agent/run-store');
    const { AgentRunManager } = require('../dist/agent/run-manager');
    const { PiAgentHost } = require('../dist/agent/pi/host');
    const { createElectronPiWorkerTransport } = require('../dist/agent/pi/electron-transport');
    const { CAPTURE_AGENT_SYSTEM_PROMPT } = require('../dist/agent/pi/prompt');
    const { DEFAULT_PI_TOOLS } = require('../dist/agent/pi/tools');
    const { createBrowserTools } = require('../dist/agent/tools/browser-tools');
    const { createWebContentsBrowserPage } = require('../dist/agent/tools/web-contents-page');
    const { createMediaTools } = require('../dist/agent/tools/media-tools');
    const { createWebContentsMediaPage } = require('../dist/agent/tools/web-contents-media-page');
    const { RuleBasedAgentDriver } = require('../dist/agent/rule-driver');
    const { FallbackAgentDriver } = require('../dist/agent/fallback-driver');
    const { saveCandidates } = require('../dist/capture/one-shot');
    const { FileCaptureSink } = require('../dist/capture/sink');

    store = new AgentRunStore({
      databasePath: path.join(dir, 'agent-runs.db'),
      Database,
    });

    const events = [];
    manager = new AgentRunManager({
      store,
      onEvent: (event) => events.push(event.type),
    });

    let tools = DEFAULT_PI_TOOLS;
    let toolHandlers;
    let goal =
      'Call the report_step tool exactly once with title "P6.3 host probe" and kind "observe". ' +
      'After the tool result, reply with exactly: done.';

    if (MODE === 'browser' || MODE === 'media' || MODE === 'fallback') {
      const serverInfo = await startTestServer();
      server = serverInfo.server;
      result.testUrl = `http://127.0.0.1:${serverInfo.port}/`;

      browserWindow = new BaseWindow({ width: 900, height: 700, title: 'P6.4 check' });
      browserView = new WebContentsView({
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      browserWindow.contentView.addChildView(browserView);
      browserView.setBounds({ x: 0, y: 0, width: 900, height: 700 });
      browserWindow.show();
      browserWindow.focus();
      await browserView.webContents.loadURL('about:blank');

      const browserTools = createBrowserTools({
        getPage: () => createWebContentsBrowserPage(browserView.webContents),
      });
      let manifests = [...DEFAULT_PI_TOOLS, ...browserTools.manifests];
      let handlers = { ...browserTools.handlers };

      if (MODE === 'media' || MODE === 'fallback') {
        captureDir = path.join(dir, 'captures');
        const sink = new FileCaptureSink(captureDir);
        saveCandidateFn = (candidates) =>
          saveCandidates(browserView.webContents, candidates, sink, {
            maxBytes: 10_000_000,
          });
      }

      if (MODE === 'media') {
        const fakeLibrary = {
          request: async () => ({
            success: true,
            data: {
              items: [
                {
                  hash: 'lib-hash',
                  mime_type: 'image/png',
                  size: 123,
                  source_url: `${result.testUrl}cat.png`,
                  source_domain: '127.0.0.1',
                  captured_at: new Date().toISOString(),
                  ai_filename: 'cat.png',
                  tags: '["cat"]',
                  category: 'image',
                  confidence: 0.8,
                  is_starred: 0,
                  user_notes: null,
                },
              ],
              total: 1,
              hasMore: false,
            },
          }),
          thumbnailUrl: (hash) => `http://127.0.0.1:1/thumb/${hash}`,
          fileUrl: (hash) => `http://127.0.0.1:1/file/${hash}`,
        };

        mediaTools = createMediaTools({
          getPage: () => createWebContentsMediaPage(browserView.webContents),
          saveCandidates: saveCandidateFn,
          library: () => fakeLibrary,
          onSaved: (runId, counts) => savedCounts.push({ runId, counts }),
          maxThumbnailDimension: 256,
        });
        manifests = [...manifests, ...mediaTools.manifests];
        handlers = { ...handlers, ...mediaTools.handlers };
        goal =
          `Navigate to ${result.testUrl} with the navigate tool, then call ` +
          'list_candidates with thumbnails true. Save the image candidate whose URL ' +
          'contains cat.png with save_candidates. Reply with a short summary.';
      }

      if (MODE === 'fallback') {
        const ruleDriver = new RuleBasedAgentDriver({
          manager,
          getPage: () => createWebContentsMediaPage(browserView.webContents),
          saveCandidates: saveCandidateFn,
          navigate: async (url) => {
            await browserView.webContents.loadURL(url);
          },
          maxCandidates: 5,
        });
        const primary = {
          start: async () => {
            throw new Error('model unavailable');
          },
          pause: async () => undefined,
          resume: async () => undefined,
          stop: async () => undefined,
          takeover: async () => undefined,
        };
        manager.setDriver(
          new FallbackAgentDriver({
            primary,
            fallback: ruleDriver,
            onFallback: (error) => {
              result.fallbackReason = String(error);
            },
          })
        );
        goal = 'Save the cat image on this page.';
      }

      tools = manifests;
      toolHandlers = handlers;
      if (MODE === 'browser') {
        goal =
          `Navigate to ${result.testUrl} with the navigate tool, then call observe ` +
          'with includeScreenshot true. Reply with a short summary of the page and its media.';
      }
    }

    const texts = [];
    if (MODE !== 'fallback') {
      host = new PiAgentHost({
        manager,
        createTransport: createElectronPiWorkerTransport,
        workerPath: WORKER,
        agentDir: dir,
        provider: {
          id: 'ollama',
          name: 'Ollama',
          baseUrl: 'http://localhost:11434/v1',
          api: 'openai-completions',
          apiKeyEnv: 'PI_OLLAMA_API_KEY',
          compat: {
            supportsDeveloperRole: false,
            supportsReasoningEffort: false,
          },
          models: [
            {
              id: MODEL,
              name: MODEL,
              input: ['text', 'image'],
              contextWindow: 131072,
              maxTokens: 8192,
            },
          ],
        },
        modelId: MODEL,
        systemPrompt: CAPTURE_AGENT_SYSTEM_PROMPT,
        tools,
        ...(toolHandlers ? { toolHandlers } : {}),
        onText: (event) => texts.push(event.delta),
        onError: (error, context) => {
          result.errors = [...(result.errors ?? []), `${context}: ${String(error)}`];
        },
        readyTimeoutMs: 30_000,
        statusTimeoutMs: 15_000,
        toolTimeoutMs: 60_000,
      });
      manager.setDriver(host);
    }

    const run = await manager.start({
      goal,
      ...(MODE === 'fallback' ? { targetUrl: result.testUrl } : {}),
      limits: { maxSteps: 10, maxDurationMs: 180_000 },
    });

    result.runId = run.id;
    result.sessionFile = run.piSessionFile;

    if (MODE === 'resume') {
      await new Promise((resolve) => setTimeout(resolve, 500));
      const paused = await manager.pause(run.id);
      result.paused = {
        status: paused.status,
        activeMs: paused.activeMs,
        sessionFile: paused.piSessionFile,
      };
      const resumed = await manager.resume(run.id);
      result.resumed = {
        status: resumed.status,
        activeMs: resumed.activeMs,
        sessionFile: resumed.piSessionFile,
      };
    }

    const deadline = Date.now() + 150_000;
    while (Date.now() < deadline) {
      const current = manager.getRun(run.id);
      if (
        current &&
        ['completed', 'failed', 'stopped', 'paused', 'waiting_for_user', 'interrupted'].includes(
          current.status
        )
      ) {
        result.run = current;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }

    result.steps = manager.listSteps(run.id).map((step) => ({
      seq: step.seq,
      kind: step.kind,
      status: step.status,
      title: step.title,
      url: step.url,
      decision: step.decision,
      reason: step.reason,
      payloadPreview: step.payload ? JSON.stringify(step.payload).slice(0, 2000) : null,
    }));
    result.events = events;
    const observeStep = manager
      .listSteps(run.id)
      .find(
        (step) =>
          step.kind === 'observe' &&
          typeof step.payload === 'object' &&
          step.payload !== null &&
          JSON.stringify(step.payload).includes('"tool":"observe"')
      );
    result.observeDetails =
      observeStep && typeof observeStep.payload === 'object' && observeStep.payload !== null
        ? (observeStep.payload.details ?? null)
        : null;
    result.observeSummary = result.observeDetails
      ? {
          includeScreenshot: result.observeDetails.includeScreenshot,
          includeNetwork: result.observeDetails.includeNetwork,
          screenshot: result.observeDetails.screenshot,
          imageCount: result.observeDetails.observation?.images?.length ?? null,
          videoCount: result.observeDetails.observation?.videos?.length ?? null,
          durationMs:
            observeStep && typeof observeStep.payload === 'object' && observeStep.payload !== null
              ? (observeStep.payload.durationMs ?? null)
              : null,
        }
      : null;
    result.textPreview = texts.join('').slice(-500);

    if (MODE === 'media' && mediaTools && browserView) {
      const context = {
        runId: 'scripted-media',
        toolCallId: 'scripted-1',
        signal: new AbortController().signal,
      };
      const listed = await mediaTools.handlers.list_candidates(
        { max: 10, thumbnails: true, maxThumbnails: 2 },
        context
      );
      const candidates = listed.details?.candidates ?? [];
      result.scriptedCandidates = candidates.map((candidate) => ({
        id: candidate.id,
        kind: candidate.kind,
        url: candidate.url,
        posterUrl: candidate.posterUrl ?? null,
      }));
      result.scriptedThumbnails = listed.content.filter((item) => item.type === 'image').length;

      const cat =
        candidates.find(
          (candidate) => candidate.kind !== 'video' && String(candidate.url).includes('cat.png')
        ) ?? candidates.find((candidate) => String(candidate.posterUrl ?? '').includes('cat.png'));
      if (cat) {
        const saved = await mediaTools.handlers.save_candidates({ ids: [cat.id] }, context);
        result.scriptedSave = saved.details;
      }

      const searched = await mediaTools.handlers.search_library({ query: 'cat' }, context);
      result.scriptedSearch = {
        total: searched.details?.total ?? null,
        itemCount: searched.details?.items?.length ?? null,
      };
      result.savedCounts = savedCounts;
      result.savedFiles =
        captureDir && fs.existsSync(captureDir) ? fs.readdirSync(captureDir).length : 0;
    }

    if (MODE === 'fallback') {
      result.fallbackSavedFiles =
        captureDir && fs.existsSync(captureDir) ? fs.readdirSync(captureDir).length : 0;
      result.fallbackRun = manager.getRun(run.id);
    }

    result.sessionFileAfter = manager.getRun(run.id)?.piSessionFile ?? null;
    result.memory = process.memoryUsage();
    if (MODE === 'browser' && browserView && !browserView.webContents.isDestroyed()) {
      const page = createWebContentsBrowserPage(browserView.webContents);
      const shot = await page.captureScreenshot();
      result.adapterScreenshot = shot
        ? {
            mimeType: shot.mimeType,
            width: shot.width,
            height: shot.height,
            base64Length: shot.data.length,
          }
        : null;
      const image = await browserView.webContents.capturePage();
      result.capturePageAfterRun = {
        empty: image.isEmpty(),
        size: image.getSize(),
      };

      browserWindow.hide();
      const hiddenShot = await createWebContentsBrowserPage(
        browserView.webContents
      ).captureScreenshot();
      result.hiddenScreenshot = hiddenShot
        ? {
            mimeType: hiddenShot.mimeType,
            width: hiddenShot.width,
            height: hiddenShot.height,
            base64Length: hiddenShot.data.length,
          }
        : null;
    }
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    result.error = String(error);
    result.stack = error instanceof Error ? error.stack : undefined;
    console.log(JSON.stringify(result, null, 2));
  } finally {
    host?.dispose();
    manager?.dispose();
    store?.close();
    server?.close();
    try {
      browserView?.webContents.close();
    } catch {
      // Ignore view cleanup failures.
    }
    try {
      browserWindow?.destroy();
    } catch {
      // Ignore window cleanup failures.
    }
    fs.rmSync(dir, { recursive: true, force: true });
    app.quit();
  }
});
