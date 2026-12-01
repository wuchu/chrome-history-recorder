import { describe, expect, it } from 'vitest';
import { AgentTerminalError } from '../src/agent/errors';
import type { BrowserPolicy, NavigationCheck } from '../src/agent/policy';
import { PageFailureTracker } from '../src/agent/retry';
import {
  createBrowserTools,
  READ_ONLY_BROWSER_TOOL_NAMES,
  type BrowserPage,
  type BrowserScreenshot,
} from '../src/agent/tools/browser-tools';
import type { PiToolContext, PiToolHandler, PiToolResult } from '../src/agent/pi/protocol';

class FakePolicy implements BrowserPolicy {
  checks: string[] = [];
  paced: string[] = [];
  blocked = new Set<string>();
  blockedMedia = new Set<string>();

  assertNavigation(raw: string): NavigationCheck {
    this.checks.push(raw);
    if (this.blocked.has(raw)) throw new Error('blocked by policy');
    const url = raw.startsWith('http') ? raw : `https://${raw}/`;
    return { url, domain: new URL(url).hostname };
  }

  async pace(domain: string | null): Promise<void> {
    if (domain) this.paced.push(domain);
  }

  isMediaUrlAllowed(raw: string): boolean {
    return ![...this.blockedMedia].some((prefix) => raw.startsWith(prefix));
  }
}

class FakePage implements BrowserPage {
  url = 'https://example.com/';
  title = 'Example';
  loaded: string[] = [];
  stopped = false;
  scripts: string[] = [];
  screenshotCalls = 0;
  screenshot: BrowserScreenshot | null = {
    data: 'cG5n',
    mimeType: 'image/png',
    width: 100,
    height: 80,
  };
  selectorFound = true;
  scrollFound = true;
  observation: unknown = {
    url: 'https://example.com/page',
    title: 'Page',
    text: 'Hello media',
    images: [
      {
        src: 'https://example.com/a.jpg',
        alt: 'a',
        width: 800,
        height: 600,
        visible: true,
      },
    ],
    videos: [
      {
        src: 'https://example.com/v.mp4',
        poster: null,
        width: 1280,
        height: 720,
        duration: 12.5,
        paused: true,
      },
    ],
    links: [{ href: 'https://example.com/next', text: 'Next' }],
    network: [
      {
        url: 'https://example.com/api',
        initiatorType: 'fetch',
        durationMs: 12,
        transferSize: 100,
      },
    ],
    scroll: {
      x: 0,
      y: 100,
      width: 1000,
      height: 2000,
      viewportWidth: 1000,
      viewportHeight: 800,
    },
  };

  getUrl(): string {
    return this.url;
  }

  getTitle(): string {
    return this.title;
  }

  async loadURL(url: string): Promise<void> {
    this.loaded.push(url);
    this.url = url;
    this.title = 'Loaded';
  }

  stop(): void {
    this.stopped = true;
  }

  async executeJavaScript<T = unknown>(code: string): Promise<T> {
    this.scripts.push(code);

    if (code.includes('scrollIntoView') || code.includes('window.scrollBy')) {
      return {
        found: this.scrollFound,
        x: 0,
        y: 640,
        width: 1200,
        height: 3000,
        viewportWidth: 1000,
        viewportHeight: 800,
      } as T;
    }

    if (code.includes('Boolean(document.querySelector(')) {
      return this.selectorFound as T;
    }

    return this.observation as T;
  }

  async captureScreenshot(): Promise<BrowserScreenshot | null> {
    this.screenshotCalls += 1;
    return this.screenshot;
  }
}

class FailingPage extends FakePage {
  failuresRemaining = 0;
  failure = new Error('net::ERR_CONNECTION_REFUSED');

  async loadURL(url: string): Promise<void> {
    if (this.failuresRemaining > 0) {
      this.failuresRemaining -= 1;
      throw this.failure;
    }
    return super.loadURL(url);
  }
}

function setup(
  options: {
    page?: FakePage | null;
    policy?: BrowserPolicy;
    failureTracker?: PageFailureTracker;
    navigateAttempts?: number;
    retryBaseDelayMs?: number;
  } = {}
) {
  const page = options.page === undefined ? new FakePage() : options.page;
  const slept: number[] = [];
  const requestedTabIds: Array<string | null | undefined> = [];
  let now = 1000;

  const tools = createBrowserTools({
    getPage: (tabId) => {
      requestedTabIds.push(tabId);
      return page;
    },
    policy: options.policy,
    failureTracker: options.failureTracker,
    navigateAttempts: options.navigateAttempts,
    retryBaseDelayMs: options.retryBaseDelayMs,
    sleep: async (ms, signal) => {
      if (signal.aborted) throw new Error('Run paused or stopped');
      slept.push(ms);
      now += ms;
    },
    now: () => now,
    navigateTimeoutMs: 1000,
  });

  const context = (signal?: AbortSignal): PiToolContext => ({
    runId: 'run-1',
    toolCallId: 'call-1',
    signal: signal ?? new AbortController().signal,
  });

  const run = async (
    name: string,
    args: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<PiToolResult> => {
    const handler: PiToolHandler | undefined = tools.handlers[name];
    if (!handler) throw new Error(`missing handler ${name}`);
    return handler(args, context(signal));
  };

  return { page, tools, slept, run, requestedTabIds };
}

describe('createBrowserTools', () => {
  it('exposes only read-only browser tools', () => {
    const { tools } = setup();
    const names = tools.manifests.map((tool) => tool.name).sort();

    expect(names).toEqual([
      'browser_back',
      'browser_forward',
      'browser_reload',
      'navigate',
      'observe',
      'scroll',
      'wait',
    ]);
    expect([...READ_ONLY_BROWSER_TOOL_NAMES].sort()).toEqual(names);
    expect(tools.manifests.find((tool) => tool.name === 'navigate')?.kind).toBe('navigate');
    expect(tools.manifests.find((tool) => tool.name === 'observe')?.kind).toBe('observe');
    expect(tools.manifests.find((tool) => tool.name === 'scroll')?.kind).toBe('wait');
    expect(tools.manifests.find((tool) => tool.name === 'wait')?.kind).toBe('wait');
  });

  it('navigates http(s) URLs and rejects unsafe schemes', async () => {
    const { page, run } = setup();

    const result = await run('navigate', { url: 'example.com' });
    expect(page.loaded).toEqual(['https://example.com/']);
    expect(result.content[0]).toMatchObject({ type: 'text' });
    expect(result.content[0]?.type === 'text' ? result.content[0].text : '').toContain(
      'https://example.com/'
    );
    expect(result.details).toMatchObject({ url: 'https://example.com/', title: 'Loaded' });

    await expect(run('navigate', { url: 'javascript:alert(1)' })).rejects.toThrow(/http/);
    await expect(run('navigate', { url: 'file:///etc/passwd' })).rejects.toThrow(/http/);
    await expect(run('navigate', { url: 'https://user:pass@example.com/' })).rejects.toThrow(
      /credentials/
    );
    expect(page.loaded).toHaveLength(1);
  });

  it('scrolls with a clamped amount and scrolls selectors into view', async () => {
    const { page, run } = setup();

    const down = await run('scroll', { direction: 'down', amount: 99 });
    expect(down.details).toMatchObject({ direction: 'down', amount: 10, y: 640 });
    expect(page.scripts.at(-1)).toContain('"amount":10');

    const selector = await run('scroll', { selector: '#video' });
    expect(selector.details).toMatchObject({ selector: '#video', found: true });
    expect(page.scripts.at(-1)).toContain('"selector":"#video"');

    page.scrollFound = false;
    await expect(run('scroll', { selector: '#missing' })).rejects.toThrow(/Selector not found/);
  });

  it('waits for a duration or a selector', async () => {
    const { page, slept, run } = setup();

    const waited = await run('wait', { ms: 250 });
    expect(waited.details).toEqual({ ms: 250 });
    expect(slept).toEqual([250]);

    page.selectorFound = true;
    const found = await run('wait', { selector: '#ready', timeoutMs: 500 });
    expect(found.details).toEqual({ selector: '#ready', timeoutMs: 500 });
    expect(slept).toEqual([250]);

    page.selectorFound = false;
    await expect(run('wait', { selector: '#never', timeoutMs: 100 })).rejects.toThrow(
      /Selector not found/
    );
    expect(slept).toEqual([250, 100]);
  });

  it('stops waiting when the run is aborted', async () => {
    const { run } = setup();
    const controller = new AbortController();
    controller.abort();

    await expect(run('wait', { ms: 500 }, controller.signal)).rejects.toThrow(/paused|stopped/);
  });

  it('observes page content and includes a screenshot', async () => {
    const { page, run } = setup();

    const result = await run('observe', {});
    expect(result.content).toHaveLength(2);
    expect(result.content[0]?.type).toBe('text');
    expect(result.content[1]).toMatchObject({ type: 'image', mimeType: 'image/png' });
    expect(page.screenshotCalls).toBe(1);

    const text = result.content[0]?.type === 'text' ? result.content[0].text : '';
    expect(text).toContain('https://example.com/page');
    expect(text).toContain('Hello media');

    const observation = (result.details as { observation?: { network?: unknown[] } }).observation;
    expect(observation?.network).toHaveLength(1);
  });

  it('can omit the screenshot and network entries', async () => {
    const { page, run } = setup();

    const result = await run('observe', { includeScreenshot: false, includeNetwork: false });
    expect(result.content).toHaveLength(1);
    expect(page.screenshotCalls).toBe(0);

    const observation = (result.details as { observation?: { network?: unknown[] } }).observation;
    expect(observation?.network).toEqual([]);
  });

  it('omits the image when a screenshot is unavailable', async () => {
    const { page, run } = setup();
    page.screenshot = null;

    const result = await run('observe', {});
    expect(result.content).toHaveLength(1);
  });

  it('targets an explicit tab id when supplied', async () => {
    const { run, requestedTabIds } = setup();
    await run('observe', { tabId: 'tab-2', includeScreenshot: false, includeNetwork: false });
    expect(requestedTabIds.at(-1)).toBe('tab-2');
  });

  it('reports a missing page tab', async () => {
    const { run } = setup({ page: null });

    await expect(run('navigate', { url: 'https://example.com' })).rejects.toThrow(
      /No matching page tab/
    );
    await expect(run('observe', {})).rejects.toThrow(/No matching page tab/);
  });

  it('delegates navigation checks and pacing to the policy', async () => {
    const policy = new FakePolicy();
    policy.blocked.add('https://blocked.example/');
    const { page, run } = setup({ policy });

    await expect(run('navigate', { url: 'https://blocked.example/' })).rejects.toThrow(
      /blocked by policy/
    );
    expect(page.loaded).toEqual([]);

    await run('navigate', { url: 'example.com' });
    expect(policy.checks).toEqual(['https://blocked.example/', 'example.com']);
    expect(page.loaded).toEqual(['https://example.com/']);

    await run('scroll', {});
    await run('observe', {});
    expect(policy.paced).toEqual(['example.com', 'example.com', 'example.com']);
  });

  it('blocks scroll/observe on a disallowed current page', async () => {
    const policy = new FakePolicy();
    policy.blockedMedia.add('https://example.com/');
    const { run } = setup({ policy });

    await expect(run('scroll', {})).rejects.toThrow(/blocked by domain policy/);
    await expect(run('observe', {})).rejects.toThrow(/blocked by domain policy/);
  });

  it('retries transient navigation failures and clears the failure count', async () => {
    const page = new FailingPage();
    page.failuresRemaining = 1;
    const tracker = new PageFailureTracker({ maxFailures: 2 });
    const { run } = setup({
      page,
      failureTracker: tracker,
      navigateAttempts: 2,
      retryBaseDelayMs: 0,
    });

    await run('navigate', { url: 'example.com' });
    expect(page.loaded).toEqual(['https://example.com/']);
    expect(tracker.getPageFailures('run-1', 'https://example.com/')).toBe(0);
  });

  it('raises a terminal error after repeated page failures', async () => {
    const page = new FailingPage();
    page.failuresRemaining = Number.MAX_SAFE_INTEGER;
    const tracker = new PageFailureTracker({ maxFailures: 2 });
    const { run } = setup({
      page,
      failureTracker: tracker,
      navigateAttempts: 1,
      retryBaseDelayMs: 0,
    });

    await expect(run('navigate', { url: 'example.com' })).rejects.toThrow(/1\/2 page failures/);
    await expect(run('navigate', { url: 'example.com' })).rejects.toBeInstanceOf(
      AgentTerminalError
    );
    expect(tracker.getPageFailures('run-1', 'https://example.com/')).toBe(2);
  });
});
