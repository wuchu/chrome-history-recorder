const { app, utilityProcess } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const WORKER = process.env.PI_SPIKE_WORKER
  ? path.resolve(process.env.PI_SPIKE_WORKER)
  : path.join(__dirname, 'worker.mjs');
const AGENT_DIR = process.env.PI_SPIKE_AGENT_DIR
  ? path.resolve(process.env.PI_SPIKE_AGENT_DIR)
  : path.join(__dirname, '.tmp', `agent-${Date.now()}`);

app.whenReady().then(() => {
  fs.mkdirSync(AGENT_DIR, { recursive: true });
  console.log('[spike] agentDir:', AGENT_DIR);

  const child = utilityProcess.fork(WORKER, [], {
    serviceName: 'pi-spike',
    stdio: 'pipe',
    env: {
      ...process.env,
      PI_SPIKE_AGENT_DIR: AGENT_DIR,
      ...(process.env.PI_SPIKE_MODEL ? { PI_SPIKE_MODEL: process.env.PI_SPIKE_MODEL } : {}),
    },
  });

  child.stdout?.on('data', (chunk) => process.stdout.write(chunk));
  child.stderr?.on('data', (chunk) => process.stderr.write(chunk));

  let finished = false;
  const timeout = setTimeout(() => {
    if (finished) return;
    console.error('[spike] timeout after 300s');
    try {
      child.kill();
    } catch {
      // Ignore kill failures.
    }
    app.quit();
  }, 300_000);

  child.on('exit', (code) => {
    finished = true;
    clearTimeout(timeout);
    console.log(`[spike] worker exit code=${code}`);
    app.quit();
  });
});
