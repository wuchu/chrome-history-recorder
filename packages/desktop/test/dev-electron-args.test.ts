import { describe, expect, it } from 'vitest';
import {
  DEV_INSPECT_PORT,
  DEV_REMOTE_DEBUGGING_PORT,
  electronDevArgs,
  uiPageReadyUrl,
  waitForDevServer,
} from '../scripts/dev-electron-args.mjs';

describe('desktop dev launcher arguments', () => {
  it('starts Electron without debug flags by default', () => {
    expect(electronDevArgs({})).toEqual(['.']);
    expect(electronDevArgs({ CAPTURE_DEV_DEBUG: '0' })).toEqual(['.']);
  });

  it('adds the main inspector and renderer remote debugging only when opted in', () => {
    expect(electronDevArgs({ CAPTURE_DEV_DEBUG: '1' })).toEqual([
      `--inspect=${DEV_INSPECT_PORT}`,
      `--remote-debugging-port=${DEV_REMOTE_DEBUGGING_PORT}`,
      '.',
    ]);
  });
});

describe('desktop dev launcher readiness', () => {
  it('probes the UI entry page rather than the server root', () => {
    expect(uiPageReadyUrl('http://127.0.0.1:5173')).toBe('http://127.0.0.1:5173/pages/index.html');
    expect(uiPageReadyUrl('http://127.0.0.1:5173/')).toBe('http://127.0.0.1:5173/pages/index.html');
  });

  it('waits until the UI dev server answers', async () => {
    let attempts = 0;
    await waitForDevServer('http://ui.test/', {
      intervalMs: 1,
      probe: async () => {
        attempts += 1;
        return attempts >= 3;
      },
    });
    expect(attempts).toBe(3);
  });

  it('fails when the UI dev server never answers', async () => {
    await expect(
      waitForDevServer('http://ui.test/', {
        timeoutMs: 10,
        intervalMs: 1,
        probe: async () => false,
      })
    ).rejects.toThrow(/not ready/);
  });
});
