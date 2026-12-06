import fs from 'node:fs';
import path from 'node:path';
import { Type } from 'typebox';
import {
  DefaultResourceLoader,
  ModelRuntime,
  SessionManager,
  createAgentSession,
  defineTool,
} from '@earendil-works/pi-coding-agent';

const TOOL_TIMEOUT_MS = 120_000;
const parentPort = process.parentPort;

if (!parentPort) {
  console.error('pi agent worker must run inside an Electron utilityProcess');
  process.exit(1);
}

let runId = null;
let session = null;
let sessionManager = null;
let paused = false;
let stopped = false;
let promptInFlight = false;

const pendingToolCalls = new Map();

function post(message) {
  try {
    parentPort.postMessage(message);
  } catch {
    // The host may have exited; there is nowhere left to report.
  }
}

function sendError(error) {
  const message = error instanceof Error ? error.message : String(error);
  if (runId) post({ type: 'error', runId, message });
}

function createBridgeTool(manifest) {
  return defineTool({
    name: manifest.name,
    label: manifest.label,
    description: manifest.description,
    ...(manifest.promptSnippet ? { promptSnippet: manifest.promptSnippet } : {}),
    ...(manifest.promptGuidelines ? { promptGuidelines: manifest.promptGuidelines } : {}),
    parameters: Type.Unsafe(manifest.parameters),
    execute: async (toolCallId, params) => {
      const result = await invokeBridgeTool(toolCallId, manifest.name, params);
      return {
        content: result.content,
        details: result.details ?? {},
      };
    },
  });
}

function invokeBridgeTool(callId, toolName, args) {
  return new Promise((resolve, reject) => {
    if (paused || stopped) {
      reject(new Error('Run is not active'));
      return;
    }

    const previous = pendingToolCalls.get(callId);
    if (previous) {
      clearTimeout(previous.timeout);
      previous.reject(new Error('Tool call superseded'));
      pendingToolCalls.delete(callId);
    }

    const timeout = setTimeout(() => {
      pendingToolCalls.delete(callId);
      reject(new Error(`Tool ${toolName} timed out`));
    }, TOOL_TIMEOUT_MS);

    pendingToolCalls.set(callId, { resolve, reject, timeout });
    post({ type: 'tool-invoke', runId, callId, toolName, args });
  });
}

function rejectPendingTools(reason) {
  for (const [callId, pending] of pendingToolCalls) {
    clearTimeout(pending.timeout);
    pending.reject(new Error(reason));
    pendingToolCalls.delete(callId);
  }
}

function handlePiEvent(event) {
  if (!runId) return;

  if (event.type === 'message_update') {
    const update = event.assistantMessageEvent;
    if (update?.type === 'text_delta' && typeof update.delta === 'string') {
      post({ type: 'text-delta', runId, delta: update.delta });
    } else if (update?.type === 'thinking_delta' && typeof update.delta === 'string') {
      post({ type: 'thinking-delta', runId, delta: update.delta });
    }
    return;
  }

  if (event.type === 'tool_execution_start') {
    post({
      type: 'tool-start',
      runId,
      callId: event.toolCallId,
      toolName: event.toolName,
      args: event.args,
    });
    return;
  }

  if (event.type === 'tool_execution_end') {
    post({
      type: 'tool-end',
      runId,
      callId: event.toolCallId,
      toolName: event.toolName,
      result: event.result,
      isError: event.isError,
      ...(typeof event.durationMs === 'number' ? { durationMs: event.durationMs } : {}),
    });
  }
}

async function init(config) {
  runId = config.runId;
  paused = false;
  stopped = false;
  promptInFlight = false;

  fs.mkdirSync(config.agentDir, { recursive: true, mode: 0o700 });
  process.env.PI_CODING_AGENT_DIR = config.agentDir;

  const provider = config.provider;
  const apiKeyEnv = provider.apiKeyEnv;
  if (!process.env[apiKeyEnv]) {
    process.env[apiKeyEnv] = provider.id === 'ollama' ? 'ollama' : '';
  }

  const modelsPath = path.join(config.agentDir, 'models.json');
  const modelsConfig = {
    $schema: 'https://pi.dev/schemas/models.schema.json',
    providers: {
      [provider.id]: {
        name: provider.name ?? provider.id,
        baseUrl: provider.baseUrl,
        api: provider.api,
        apiKey: `$${apiKeyEnv}`,
        ...(provider.headers ? { headers: provider.headers } : {}),
        ...(provider.authHeader !== undefined ? { authHeader: provider.authHeader } : {}),
        ...(provider.compat ? { compat: provider.compat } : {}),
        models: provider.models,
      },
    },
  };
  fs.writeFileSync(modelsPath, JSON.stringify(modelsConfig, null, 2), { mode: 0o600 });
  fs.chmodSync(modelsPath, 0o600);

  const modelRuntime = await ModelRuntime.create({
    modelsPath,
    allowModelNetwork: false,
    refreshOnCreate: false,
  });
  const model = modelRuntime.getModel(provider.id, config.modelId);
  if (!model) {
    throw new Error(`model not found: ${provider.id}/${config.modelId}`);
  }

  const resourceLoader = new DefaultResourceLoader({
    cwd: config.agentDir,
    agentDir: config.agentDir,
    noExtensions: true,
    noSkills: true,
    noPromptTemplates: true,
    noThemes: true,
    noContextFiles: true,
    systemPrompt: config.systemPrompt,
  });
  await resourceLoader.reload();

  const sessionDir = path.join(config.agentDir, 'sessions');
  let restored = false;
  if (config.resumeSessionFile && fs.existsSync(config.resumeSessionFile)) {
    try {
      sessionManager = SessionManager.open(config.resumeSessionFile, sessionDir, config.agentDir);
      restored = true;
    } catch {
      sessionManager = SessionManager.create(config.agentDir, sessionDir);
    }
  } else {
    sessionManager = SessionManager.create(config.agentDir, sessionDir);
  }

  const customTools = (config.tools ?? []).map(createBridgeTool);
  const created = await createAgentSession({
    cwd: config.agentDir,
    agentDir: config.agentDir,
    modelRuntime,
    model,
    noTools: 'builtin',
    customTools,
    resourceLoader,
    sessionManager,
  });

  session = created.session;
  session.subscribe(handlePiEvent);

  post({
    type: 'ready',
    runId,
    sessionFile: sessionManager.getSessionFile() ?? null,
    restored,
    systemPromptPreview: String(session.systemPrompt ?? '').slice(0, 200),
  });
}

async function runPrompt(text) {
  if (!session || paused || stopped) return;
  if (promptInFlight) {
    sendError(new Error('A prompt is already running'));
    return;
  }

  promptInFlight = true;
  try {
    await session.prompt(text);
    if (!paused && !stopped) {
      post({
        type: 'agent-end',
        runId,
        text: session.getLastAssistantText() ?? '',
        sessionFile: sessionManager?.getSessionFile() ?? null,
      });
    }
  } catch (error) {
    if (!paused && !stopped) sendError(error);
  } finally {
    promptInFlight = false;
  }
}

async function controlPause() {
  paused = true;
  rejectPendingTools('Run paused');
  try {
    if (session?.isStreaming) await session.abort();
  } catch {
    // Aborting is best effort.
  }
  post({ type: 'status', runId, status: 'paused' });
  try {
    session?.dispose();
  } catch {
    // Ignore dispose failures.
  }
  session = null;
}

async function controlStop() {
  stopped = true;
  rejectPendingTools('Run stopped');
  try {
    if (session?.isStreaming) await session.abort();
  } catch {
    // Aborting is best effort.
  }
  post({ type: 'status', runId, status: 'stopped' });
  try {
    session?.dispose();
  } catch {
    // Ignore dispose failures.
  }
  session = null;
}

async function handle(message) {
  if (!message || typeof message !== 'object') return;

  switch (message.type) {
    case 'init':
      await init(message.config);
      return;
    case 'prompt':
      if (message.runId === runId) await runPrompt(message.text);
      return;
    case 'pause':
      if (message.runId === runId) await controlPause();
      return;
    case 'stop':
      if (message.runId === runId) await controlStop();
      return;
    case 'tool-result': {
      const pending = pendingToolCalls.get(message.callId);
      if (!pending) return;
      pendingToolCalls.delete(message.callId);
      clearTimeout(pending.timeout);
      if (message.ok) {
        pending.resolve(message.result ?? { content: [{ type: 'text', text: 'Tool completed.' }] });
      } else {
        pending.reject(new Error(message.error ?? 'Tool failed'));
      }
      return;
    }
    case 'shutdown':
      await controlStop();
      process.exit(0);
      return;
    default:
      return;
  }
}

parentPort.on('message', (event) => {
  const message = event && typeof event === 'object' && 'data' in event ? event.data : event;
  void handle(message).catch((error) => {
    sendError(error);
  });
});

process.on('uncaughtException', (error) => {
  sendError(error);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  sendError(reason instanceof Error ? reason : new Error(String(reason)));
  process.exit(1);
});
