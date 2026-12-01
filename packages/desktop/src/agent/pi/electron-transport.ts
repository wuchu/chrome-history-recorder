import { utilityProcess } from 'electron';
import { redactText } from '../../diagnostics/redact';
import type { PiWorkerToMain, PiWorkerTransport, PiWorkerTransportOptions } from './protocol';

/**
 * Electron implementation of the Pi worker transport. Tests inject a fake
 * transport instead, so the host itself does not import Electron.
 */
export function createElectronPiWorkerTransport(
  options: PiWorkerTransportOptions
): PiWorkerTransport {
  const child = utilityProcess.fork(options.workerPath, [], {
    serviceName: options.serviceName,
    stdio: 'pipe',
    env: { ...process.env, ...options.env } as Record<string, string>,
  });

  const messageListeners = new Set<(message: PiWorkerToMain) => void>();
  const exitListeners = new Set<(code: number | null) => void>();

  const onMessage = (message: unknown): void => {
    for (const listener of messageListeners) listener(message as PiWorkerToMain);
  };
  const onExit = (code: number): void => {
    for (const listener of exitListeners) listener(code);
  };

  child.on('message', onMessage);
  child.on('exit', onExit);
  child.stderr?.on('data', (chunk: Buffer | string) => {
    const text = redactText(String(chunk)).trim();
    if (text.length > 0) console.error(`[pi-worker] ${text}`);
  });

  return {
    send: (message) => child.postMessage(message),
    onMessage: (listener) => {
      messageListeners.add(listener);
      return () => messageListeners.delete(listener);
    },
    onExit: (listener) => {
      exitListeners.add(listener);
      return () => exitListeners.delete(listener);
    },
    kill: () => {
      child.kill();
    },
  };
}
