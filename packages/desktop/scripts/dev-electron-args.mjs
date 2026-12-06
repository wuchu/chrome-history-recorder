/**
 * Electron dev launcher arguments.
 *
 * Debug instrumentation is opt-in: the daily `pnpm dev` run starts Electron with
 * no inspector or remote-debugging flags, while `pnpm dev:debug` sets
 * CAPTURE_DEV_DEBUG=1 for this module.
 */

export const DEV_INSPECT_PORT = 9229;
export const DEV_REMOTE_DEBUGGING_PORT = 9444;
export const UI_WAIT_TIMEOUT_MS = 120_000;
export const UI_WAIT_INTERVAL_MS = 300;

/** Vite serves the desktop entry from the UI package's `pages/` directory. */
export function uiPageReadyUrl(baseUrl) {
  return `${baseUrl.replace(/\/+$/, '')}/pages/index.html`;
}

/**
 * Poll the UI dev server until it answers. Keeping the readiness wait here
 * avoids nested `sh -c` quoting in the concurrently command group.
 */
export async function waitForDevServer(
  url,
  { timeoutMs = UI_WAIT_TIMEOUT_MS, intervalMs = UI_WAIT_INTERVAL_MS, probe = defaultProbe } = {}
) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await probe(url)) return;
    if (Date.now() >= deadline) {
      throw new Error(`UI dev server not ready at ${url} after ${timeoutMs}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

async function defaultProbe(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function electronDevArgs(env = process.env) {
  const args = [];
  if (env.CAPTURE_DEV_DEBUG === '1') {
    args.push(
      `--inspect=${DEV_INSPECT_PORT}`,
      `--remote-debugging-port=${DEV_REMOTE_DEBUGGING_PORT}`
    );
  }
  args.push('.');
  return args;
}
