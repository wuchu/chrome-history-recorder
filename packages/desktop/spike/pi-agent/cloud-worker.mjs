import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DefaultResourceLoader,
  ModelRuntime,
  SessionManager,
  createAgentSession,
} from '@earendil-works/pi-coding-agent';
import { deleteSecret, getSecret, keychainAvailable, setSecret } from './keychain.mjs';
import { startMockCloud } from './mock-cloud.mjs';

const SERVICE = process.env.PI_SPIKE_CLOUD_SERVICE || 'com.capturebrowser.pi.spike.cloud';
const ACCOUNT = process.env.PI_SPIKE_CLOUD_ACCOUNT || 'cloudprobe';
const EXTERNAL_BASE_URL = (process.env.PI_SPIKE_CLOUD_BASE_URL || '').trim();
const EXTERNAL_MODEL = (process.env.PI_SPIKE_CLOUD_MODEL || '').trim();
const PROVIDER = 'cloudprobe';
const KEY_ENV = 'PI_CLOUD_API_KEY';
const AGENT_DIR =
  process.env.PI_SPIKE_AGENT_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'pi-cloud-'));
const CAPTURE_PROMPT =
  'You are a read-only browser media capture agent. Reply briefly and never request secrets.';

fs.mkdirSync(AGENT_DIR, { recursive: true });
process.env.PI_CODING_AGENT_DIR = AGENT_DIR;

const startedAt = Date.now();
const log = (step, data = {}) => {
  console.log(JSON.stringify({ step, ms: Date.now() - startedAt, ...data }));
};

let key = '';
let keyCreated = false;
let mock = null;

function requireConsent() {
  if (process.env.PI_SPIKE_CLOUD_CONSENT === '1') {
    log('cloud-consent', {
      granted: true,
      provider: PROVIDER,
      destination: EXTERNAL_BASE_URL ? 'external' : 'local-mock',
      scope: 'prompt text only; no cookies, credentials, media, or page content',
    });
    return;
  }

  log('cloud-consent-required', {
    granted: false,
    provider: PROVIDER,
    keychainRead: false,
    reason: 'Cloud providers receive prompt data outside this device.',
    action: 'Set PI_SPIKE_CLOUD_CONSENT=1 only after reviewing the destination and scope.',
  });
  process.exit(5);
}

function loadKey() {
  if (!keychainAvailable()) {
    log('keychain-unavailable', { platform: process.platform });
    process.exit(6);
  }

  key = getSecret({ service: SERVICE, account: ACCOUNT }) ?? '';
  if (key) {
    log('keychain-read', { service: SERVICE, account: ACCOUNT, keyLength: key.length });
    return;
  }

  if (EXTERNAL_BASE_URL) {
    log('keychain-missing', {
      service: SERVICE,
      account: ACCOUNT,
      hint: 'Seed the real provider key before running the external probe.',
    });
    process.exit(6);
  }

  key = crypto.randomBytes(24).toString('base64url');
  setSecret({ service: SERVICE, account: ACCOUNT, secret: key });
  keyCreated = true;
  const readBack = getSecret({ service: SERVICE, account: ACCOUNT });
  if (readBack !== key) {
    throw new Error('Keychain read-back did not match the written secret');
  }
  log('keychain-write', {
    service: SERVICE,
    account: ACCOUNT,
    keyLength: key.length,
    readBack: true,
    purpose: 'mock-cloud probe; deleted on exit',
  });
}

function writeModelsConfig({ baseUrl, modelId }) {
  const modelsPath = path.join(AGENT_DIR, 'models.json');
  const config = {
    $schema: 'https://pi.dev/schemas/models.schema.json',
    providers: {
      [PROVIDER]: {
        name: 'Cloud probe',
        baseUrl,
        api: 'openai-completions',
        apiKey: `$${KEY_ENV}`,
        models: [
          {
            id: modelId,
            name: modelId,
            input: ['text'],
            contextWindow: 32768,
            maxTokens: 1024,
          },
        ],
      },
    },
  };

  fs.writeFileSync(modelsPath, JSON.stringify(config, null, 2), { mode: 0o600 });
  fs.chmodSync(modelsPath, 0o600);
  const text = fs.readFileSync(modelsPath, 'utf8');
  return { modelsPath, secretInModels: text.includes(key) };
}

function writeConsentRecord() {
  const consentPath = path.join(AGENT_DIR, 'cloud-consent.json');
  const record = {
    provider: PROVIDER,
    grantedAt: new Date().toISOString(),
    destination: EXTERNAL_BASE_URL ? 'external' : 'local-mock',
    scope: 'prompt text only; no cookies, credentials, media, or page content',
    keySource: 'macOS Keychain',
    keyReference: `$${KEY_ENV}`,
  };
  fs.writeFileSync(consentPath, JSON.stringify(record, null, 2), { mode: 0o600 });
  return consentPath;
}

async function run() {
  loadKey();
  process.env[KEY_ENV] = key;

  let baseUrl;
  let modelId;
  if (EXTERNAL_BASE_URL) {
    if (!EXTERNAL_MODEL) {
      log('cloud-model-missing', {
        hint: 'Set PI_SPIKE_CLOUD_MODEL to the provider model id.',
      });
      return 6;
    }
    baseUrl = EXTERNAL_BASE_URL;
    modelId = EXTERNAL_MODEL;
    log('cloud-endpoint', { external: true, model: modelId });
  } else {
    mock = await startMockCloud(key);
    baseUrl = mock.baseUrl;
    modelId = 'cloud-probe';
    log('mock-cloud', { external: false, port: mock.port, auth: 'Bearer from Keychain' });
  }

  const { modelsPath, secretInModels } = writeModelsConfig({ baseUrl, modelId });
  const consentPath = writeConsentRecord();
  log('models-config', {
    path: modelsPath,
    keyReference: `$${KEY_ENV}`,
    secretInModels,
  });
  log('consent-record', { path: consentPath });

  const modelRuntime = await ModelRuntime.create({
    modelsPath,
    allowModelNetwork: false,
    refreshOnCreate: false,
  });
  const model = modelRuntime.getModel(PROVIDER, modelId);
  if (!model) {
    log('model-missing', {
      available: modelRuntime.getModels(PROVIDER).map((item) => item.id),
    });
    return 2;
  }

  const resourceLoader = new DefaultResourceLoader({
    cwd: AGENT_DIR,
    agentDir: AGENT_DIR,
    noExtensions: true,
    noSkills: true,
    noPromptTemplates: true,
    noThemes: true,
    noContextFiles: true,
    systemPrompt: CAPTURE_PROMPT,
  });
  await resourceLoader.reload();

  const sessionManager = SessionManager.create(AGENT_DIR, path.join(AGENT_DIR, 'sessions'));
  const created = await createAgentSession({
    cwd: AGENT_DIR,
    agentDir: AGENT_DIR,
    modelRuntime,
    model,
    noTools: 'builtin',
    resourceLoader,
    sessionManager,
  });
  const session = created.session;

  log('session-created', {
    model: session.model?.id ?? null,
    systemPromptPreview: String(session.systemPrompt ?? '').slice(0, 120),
  });

  const unsubscribe = session.subscribe((event) => {
    if (event.type === 'message_update' && event.assistantMessageEvent?.type === 'text_delta') {
      process.stdout.write(event.assistantMessageEvent.delta);
    }
  });

  const timeout = setTimeout(() => {
    console.error('CLOUD_SPIKE_TIMEOUT');
    process.exit(4);
  }, 120_000);

  try {
    await session.prompt('Reply with exactly: cloud-ok');
  } finally {
    clearTimeout(timeout);
    unsubscribe();
  }
  console.log();

  const text = String(session.getLastAssistantText() ?? '').trim();
  const authPath = path.join(AGENT_DIR, 'auth.json');
  const sessionFile = sessionManager.getSessionFile();
  const checks = {
    models: fs.readFileSync(modelsPath, 'utf8').includes(key),
    auth: fs.existsSync(authPath) ? fs.readFileSync(authPath, 'utf8').includes(key) : false,
    session:
      sessionFile && fs.existsSync(sessionFile)
        ? fs.readFileSync(sessionFile, 'utf8').includes(key)
        : false,
    consent: fs.readFileSync(consentPath, 'utf8').includes(key),
  };
  const secretsOnDisk = Object.values(checks).some(Boolean);
  const requestOk =
    !mock || (mock.stats.requests === 1 && mock.stats.authOk && !mock.stats.bodyHasKey);
  const ok = /cloud-ok/i.test(text) && !secretsOnDisk && requestOk;

  log('cloud-result', {
    text,
    ok,
    secretsOnDisk: checks,
    request: mock
      ? {
          external: false,
          path: mock.stats.path,
          model: mock.stats.model,
          stream: mock.stats.stream,
          requests: mock.stats.requests,
          authOk: mock.stats.authOk,
          bodyHasKey: mock.stats.bodyHasKey,
        }
      : { external: true },
  });

  session.dispose();
  return ok ? 0 : 7;
}

requireConsent();

let exitCode = 1;
try {
  exitCode = await run();
} catch (error) {
  const message = String(error);
  log('error', { error: key ? message.split(key).join('[redacted]') : message });
  exitCode = 1;
} finally {
  if (mock) {
    await new Promise((resolve) => mock.server.close(resolve));
  }
  if (keyCreated) {
    try {
      deleteSecret({ service: SERVICE, account: ACCOUNT });
      log('keychain-cleanup', { deleted: true });
    } catch (error) {
      log('keychain-cleanup', { deleted: false, error: String(error) });
    }
  }
}

process.exit(exitCode);
