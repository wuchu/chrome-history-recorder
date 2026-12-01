import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { Type } from 'typebox';
import {
  DefaultResourceLoader,
  ModelRuntime,
  SessionManager,
  createAgentSession,
  defineTool,
} from '@earendil-works/pi-coding-agent';

const DEFAULT_MODEL = 'fredrezones55/Gemma-4-Uncensored-HauhauCS-Aggressive:e4b';
const modelId = process.env.PI_SPIKE_MODEL || DEFAULT_MODEL;
const agentDir =
  process.env.PI_SPIKE_AGENT_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'pi-spike-'));

fs.mkdirSync(agentDir, { recursive: true });
process.env.PI_CODING_AGENT_DIR = agentDir;

const modelsPath = path.join(agentDir, 'models.json');
fs.writeFileSync(
  modelsPath,
  JSON.stringify(
    {
      $schema: 'https://pi.dev/schemas/models.schema.json',
      providers: {
        ollama: {
          baseUrl: 'http://localhost:11434/v1',
          api: 'openai-completions',
          apiKey: 'ollama',
          compat: {
            supportsDeveloperRole: false,
            supportsReasoningEffort: false,
          },
          models: [
            {
              id: modelId,
              name: modelId,
              input: ['text', 'image'],
              contextWindow: 131072,
              maxTokens: 8192,
            },
          ],
        },
      },
    },
    null,
    2
  )
);

const CAPTURE_PROMPT = [
  'You are a read-only browser media capture agent running inside a desktop app.',
  'Use only the tools provided to you.',
  'Never run shell commands, read or write files, or perform state-changing web actions',
  '(for example: like, follow, comment, purchase, publish, delete, log out).',
  'When the user asks you to call a tool, call it exactly once and report the result.',
].join(' ');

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

function makeRedPng(width, height) {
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
      raw[offset + 1] = 20;
      raw[offset + 2] = 20;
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

const RED_PNG = makeRedPng(32, 32);

const startedAt = Date.now();
const log = (step, data = {}) => {
  console.log(JSON.stringify({ step, ms: Date.now() - startedAt, ...data }));
};

log('start', { agentDir, modelId });

let session;

try {
  const modelRuntime = await ModelRuntime.create({
    modelsPath,
    allowModelNetwork: false,
    refreshOnCreate: false,
  });
  log('runtime', {
    providers: modelRuntime.getProviders().map((provider) => provider.id),
    models: modelRuntime.getModels('ollama').map((model) => model.id),
  });

  const model = modelRuntime.getModel('ollama', modelId);
  if (!model) {
    log('model-missing', {
      available: modelRuntime.getModels('ollama').map((item) => item.id),
    });
    process.exit(2);
  }

  const echoTool = defineTool({
    name: 'echo_probe',
    label: 'Echo probe',
    description:
      'Echoes a string back. The spike uses this to prove that custom tools are registered and executable.',
    promptSnippet: 'echo_probe: echo a string back',
    parameters: Type.Object({
      text: Type.String({ description: 'Text to echo back' }),
    }),
    execute: async (_toolCallId, params) => {
      log('tool-execute', { name: 'echo_probe', text: params.text });
      return {
        content: [{ type: 'text', text: `echo: ${params.text}` }],
        details: { echoed: params.text },
      };
    },
  });

  const visionTool = defineTool({
    name: 'vision_probe',
    label: 'Vision probe',
    description:
      'Returns a test image. Use this to check whether image content in tool results reaches the model.',
    promptSnippet: 'vision_probe: return a test image',
    parameters: Type.Object({}),
    execute: async () => {
      log('tool-execute', { name: 'vision_probe', bytes: RED_PNG.length });
      return {
        content: [
          { type: 'text', text: 'A test image is attached.' },
          { type: 'image', data: RED_PNG.toString('base64'), mimeType: 'image/png' },
        ],
        details: { color: 'red', bytes: RED_PNG.length },
      };
    },
  });

  const resourceLoader = new DefaultResourceLoader({
    cwd: agentDir,
    agentDir,
    noExtensions: true,
    noSkills: true,
    noPromptTemplates: true,
    noThemes: true,
    noContextFiles: true,
    systemPrompt: CAPTURE_PROMPT,
  });
  await resourceLoader.reload();

  const sessionDir = path.join(agentDir, 'sessions');
  const sessionManager = SessionManager.create(agentDir, sessionDir);
  const created = await createAgentSession({
    cwd: agentDir,
    agentDir,
    modelRuntime,
    model,
    noTools: 'builtin',
    customTools: [echoTool, visionTool],
    resourceLoader,
    sessionManager,
  });
  session = created.session;

  log('session-created', {
    model: session.model?.id ?? null,
    entryCount: sessionManager.getEntryCount(),
    systemPromptPreview: String(session.systemPrompt ?? '').slice(0, 260),
  });

  const unsubscribe = session.subscribe((event) => {
    if (event.type === 'message_update' && event.assistantMessageEvent?.type === 'text_delta') {
      process.stdout.write(event.assistantMessageEvent.delta);
      return;
    }

    if (event.type === 'tool_execution_start') {
      log('tool-start', { name: event.toolName, args: event.args });
      return;
    }

    if (event.type === 'tool_execution_end') {
      log('tool-end', {
        name: event.toolName,
        isError: event.isError,
        durationMs: event.durationMs,
      });
      return;
    }

    if (event.type === 'agent_end' || event.type === 'agent_settled') {
      log(event.type);
    }
  });

  const timeout = setTimeout(() => {
    console.error('SPIKE_TIMEOUT');
    process.exit(3);
  }, 240_000);

  try {
    await session.prompt(
      'Call the echo_probe tool exactly once with text "hello from pi". ' +
        'Do not use any other tool. After the tool returns, reply with exactly the tool result.'
    );
  } finally {
    clearTimeout(timeout);
    unsubscribe();
  }

  console.log();
  log('echo-final', { text: session.getLastAssistantText() });

  const visionTimeout = setTimeout(() => {
    console.error('VISION_SPIKE_TIMEOUT');
    process.exit(4);
  }, 180_000);

  try {
    await session.prompt(
      'Call vision_probe exactly once. Then answer with the dominant color of the image it returns, in one word.'
    );
  } finally {
    clearTimeout(visionTimeout);
  }

  console.log();
  const memory = process.memoryUsage();
  log('final', {
    text: session.getLastAssistantText(),
    entryCount: sessionManager.getEntryCount(),
    sessionFile: sessionManager.getSessionFile() ?? null,
    rssMb: Math.round(memory.rss / 1024 / 1024),
    heapUsedMb: Math.round(memory.heapUsed / 1024 / 1024),
  });

  session.dispose();
  session = null;

  const reopened = await SessionManager.list(agentDir, sessionDir);
  log('reopen', { sessions: reopened.length });
  process.exit(0);
} catch (error) {
  log('error', {
    error: String(error),
    stack: error instanceof Error ? error.stack : undefined,
  });
  try {
    session?.dispose();
  } catch {
    // Ignore dispose failures.
  }
  process.exit(1);
}
