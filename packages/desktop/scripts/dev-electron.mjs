#!/usr/bin/env node

import { spawn } from 'node:child_process';
import electronPath from 'electron';
import { electronDevArgs, uiPageReadyUrl, waitForDevServer } from './dev-electron-args.mjs';

const uiDevServer = process.env.CAPTURE_UI_DEV_SERVER;
if (uiDevServer) {
  const readyUrl = uiPageReadyUrl(uiDevServer);
  console.log(`Waiting for UI dev server at ${readyUrl} ...`);
  try {
    await waitForDevServer(readyUrl);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

const child = spawn(electronPath, electronDevArgs(), {
  stdio: 'inherit',
  env: process.env,
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
