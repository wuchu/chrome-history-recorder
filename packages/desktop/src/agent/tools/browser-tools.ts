import { normalizeNavigationUrl } from '../../ipc/contract';
import {
  AgentTerminalError,
  errorMessage,
  isAbortError,
  isTransientNavigationError,
} from '../errors';
import { domainFromUrl, type BrowserPolicy, type NavigationCheck } from '../policy';
import { PageFailureTracker, retryWithBackoff } from '../retry';
import type { PiToolContent, PiToolHandler, PiToolManifest, PiToolResult } from '../pi/protocol';

const NAVIGATE_TIMEOUT_MS = 30_000;
const MAX_URL_LENGTH = 2048;
const MAX_SELECTOR_LENGTH = 500;
const WAIT_POLL_MS = 250;

export interface BrowserScreenshot {
  data: string;
  mimeType: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
}

export interface BrowserPage {
  getUrl(): string;
  getTitle(): string;
  loadURL(url: string): Promise<void>;
  goBack(): void;
  goForward(): void;
  reload(): void;
  stop(): void;
  executeJavaScript<T = unknown>(code: string): Promise<T>;
  captureScreenshot(): Promise<BrowserScreenshot | null>;
}

export interface BrowserToolOptions {
  getPage: (tabId?: string | null) => BrowserPage | null;
  policy?: BrowserPolicy;
  failureTracker?: PageFailureTracker;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  now?: () => number;
  navigateTimeoutMs?: number;
  navigateAttempts?: number;
  retryBaseDelayMs?: number;
}

export interface BrowserToolSet {
  manifests: PiToolManifest[];
  handlers: Record<string, PiToolHandler>;
}

type ScrollDirection = 'up' | 'down' | 'top' | 'bottom';

interface ScrollState {
  x: number;
  y: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
}

interface ScrollResult extends ScrollState {
  found?: boolean;
  error?: string;
}

interface PageImage {
  src: string;
  alt: string | null;
  width: number;
  height: number;
  visible: boolean;
}

interface PageVideo {
  src: string | null;
  poster: string | null;
  width: number;
  height: number;
  duration: number | null;
  paused: boolean;
}

interface PageLink {
  href: string;
  text: string;
}

interface PageNetworkEntry {
  url: string;
  initiatorType: string;
  durationMs: number;
  transferSize: number;
}

interface PageObservation {
  url: string;
  title: string;
  text: string;
  images: PageImage[];
  videos: PageVideo[];
  links: PageLink[];
  network: PageNetworkEntry[];
  scroll: ScrollState;
}

const TAB_ID_PARAMETER = {
  type: 'string',
  description: 'Optional page tab ID; defaults to the active tab',
} as const;

export const BROWSER_TOOL_MANIFESTS: PiToolManifest[] = [
  {
    name: 'navigate',
    label: 'Navigate',
    description:
      'Open an http(s) URL in the resolved page tab. Only read-only browsing is allowed; javascript:, file:, and data: URLs are rejected.',
    kind: 'navigate',
    promptSnippet: 'navigate: open an http(s) page in a page tab',
    promptGuidelines: [
      'Use navigate only with http(s) URLs. Do not attempt to submit forms or change site state.',
    ],
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'http(s) URL to open' },
        tabId: TAB_ID_PARAMETER,
      },
      required: ['url'],
      additionalProperties: false,
    },
  },
  {
    name: 'scroll',
    label: 'Scroll',
    description:
      'Scroll the resolved page tab up, down, to the top or bottom, or bring a selector into view.',
    kind: 'wait',
    promptSnippet: 'scroll: scroll the page or bring a selector into view',
    promptGuidelines: [
      'Use scroll to reveal more candidates; it does not click or submit anything.',
    ],
    parameters: {
      type: 'object',
      properties: {
        direction: { type: 'string', enum: ['up', 'down', 'top', 'bottom'] },
        amount: { type: 'integer', minimum: 1, maximum: 10 },
        selector: { type: 'string', description: 'Optional CSS selector to scroll into view' },
        tabId: TAB_ID_PARAMETER,
      },
      additionalProperties: false,
    },
  },
  {
    name: 'wait',
    label: 'Wait',
    description: 'Wait for a duration or until a CSS selector appears.',
    kind: 'wait',
    promptSnippet: 'wait: wait for time or a selector',
    promptGuidelines: [
      'Use wait after navigation or scrolling when the page needs time to render.',
    ],
    parameters: {
      type: 'object',
      properties: {
        ms: { type: 'integer', minimum: 0, maximum: 30000 },
        selector: { type: 'string', description: 'Optional CSS selector to wait for' },
        timeoutMs: { type: 'integer', minimum: 1, maximum: 60000 },
        tabId: TAB_ID_PARAMETER,
      },
      additionalProperties: false,
    },
  },
  {
    name: 'observe',
    label: 'Observe page',
    description:
      'Read the resolved page tab URL, title, visible text, images, videos, links, network resource entries, scroll state, and an optional screenshot.',
    kind: 'observe',
    promptSnippet: 'observe: read page text, media, network entries, and a screenshot',
    promptGuidelines: [
      'Call observe before deciding what to save. Use the screenshot for vision decisions.',
    ],
    parameters: {
      type: 'object',
      properties: {
        includeScreenshot: { type: 'boolean' },
        includeNetwork: { type: 'boolean' },
        maxTextChars: { type: 'integer', minimum: 500, maximum: 20000 },
        maxCandidates: { type: 'integer', minimum: 1, maximum: 50 },
        tabId: TAB_ID_PARAMETER,
      },
      additionalProperties: false,
    },
  },
  {
    name: 'browser_back',
    label: 'Back',
    description: 'Navigate the resolved page tab back in its history.',
    kind: 'navigate',
    promptSnippet: 'browser_back: go back in the resolved tab',
    promptGuidelines: ['Use browser_back instead of clicking site controls.'],
    parameters: {
      type: 'object',
      properties: { tabId: TAB_ID_PARAMETER },
      additionalProperties: false,
    },
  },
  {
    name: 'browser_forward',
    label: 'Forward',
    description: 'Navigate the resolved page tab forward in its history.',
    kind: 'navigate',
    promptSnippet: 'browser_forward: go forward in the resolved tab',
    promptGuidelines: ['Use browser_forward instead of clicking site controls.'],
    parameters: {
      type: 'object',
      properties: { tabId: TAB_ID_PARAMETER },
      additionalProperties: false,
    },
  },
  {
    name: 'browser_reload',
    label: 'Reload',
    description: 'Reload the resolved page tab.',
    kind: 'navigate',
    promptSnippet: 'browser_reload: reload the resolved tab',
    promptGuidelines: ['Use browser_reload when a page is stale or incomplete.'],
    parameters: {
      type: 'object',
      properties: { tabId: TAB_ID_PARAMETER },
      additionalProperties: false,
    },
  },
];

export const READ_ONLY_BROWSER_TOOL_NAMES = new Set(
  BROWSER_TOOL_MANIFESTS.map((tool) => tool.name)
);

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          item !== null && typeof item === 'object' && !Array.isArray(item)
      )
    : [];
}

function optionalString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function requireString(record: Record<string, unknown>, key: string, label: string): string {
  const value = optionalString(record, key);
  if (!value) throw new Error(`${label} is required`);
  return value;
}

function optionalBoolean(record: Record<string, unknown>, key: string, fallback: boolean): boolean {
  return typeof record[key] === 'boolean' ? record[key] : fallback;
}

function optionalInteger(
  record: Record<string, unknown>,
  key: string,
  fallback: number,
  min: number,
  max: number
): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function numberValue(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function stringValue(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function clampText(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new Error('Run paused or stopped');
}

function abortError(): Error {
  return new Error('Run paused or stopped');
}

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function requirePage(
  getPage: (tabId?: string | null) => BrowserPage | null,
  tabId?: string | null
): BrowserPage {
  const page = getPage(tabId);
  if (!page) throw new Error('No matching page tab is available');
  return page;
}

async function navigateWithLimits(
  page: BrowserPage,
  url: string,
  timeoutMs: number,
  signal: AbortSignal
): Promise<void> {
  throwIfAborted(signal);

  let timer: NodeJS.Timeout | null = null;
  let removeAbort = (): void => undefined;

  const abortPromise = new Promise<never>((_resolve, reject) => {
    const onAbort = (): void => {
      page.stop();
      reject(abortError());
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    removeAbort = () => signal.removeEventListener('abort', onAbort);
  });

  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      page.stop();
      reject(new Error(`Navigation timed out after ${timeoutMs} ms`));
    }, timeoutMs);
  });

  try {
    await Promise.race([page.loadURL(url), abortPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
    removeAbort();
  }
}

function scrollScript(params: {
  direction: ScrollDirection;
  amount: number;
  selector: string | null;
}): string {
  return `(() => {
    const params = ${JSON.stringify(params)};
    const state = () => ({
      x: Math.round(window.scrollX),
      y: Math.round(window.scrollY),
      width: document.documentElement ? document.documentElement.scrollWidth : 0,
      height: document.documentElement ? document.documentElement.scrollHeight : 0,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });
    if (params.selector) {
      try {
        const element = document.querySelector(params.selector);
        if (!element) return { found: false, ...state() };
        element.scrollIntoView({ block: 'center' });
        return { found: true, ...state() };
      } catch (error) {
        return { error: String(error), ...state() };
      }
    }
    if (params.direction === 'top') {
      window.scrollTo(0, 0);
    } else if (params.direction === 'bottom') {
      window.scrollTo(0, document.documentElement.scrollHeight);
    } else {
      const sign = params.direction === 'up' ? -1 : 1;
      window.scrollBy(0, sign * params.amount * window.innerHeight);
    }
    return { found: true, ...state() };
  })()`;
}

function selectorScript(selector: string): string {
  return `(() => {
    try { return Boolean(document.querySelector(${JSON.stringify(selector)})); }
    catch { return false; }
  })()`;
}

function observeScript(params: {
  includeNetwork: boolean;
  maxTextChars: number;
  maxCandidates: number;
}): string {
  return `(() => {
    const params = ${JSON.stringify(params)};
    const resolve = (raw, httpOnly) => {
      if (!raw) return '';
      const value = String(raw);
      if (value.startsWith('data:')) return 'data:[omitted]';
      try {
        const url = new URL(value, document.baseURI || location.href);
        if (httpOnly && url.protocol !== 'http:' && url.protocol !== 'https:') return '';
        return url.href;
      } catch {
        return '';
      }
    };
    const text = ((document.body && document.body.innerText) || '')
      .replace(/\\s+/g, ' ')
      .trim()
      .slice(0, params.maxTextChars);
    const images = Array.from(document.images)
      .slice(0, params.maxCandidates)
      .map((image) => ({
        src: resolve(image.currentSrc || image.src, false),
        alt: image.alt || null,
        width: image.naturalWidth || image.width || 0,
        height: image.naturalHeight || image.height || 0,
        visible: Boolean(image.offsetWidth || image.offsetHeight || image.getClientRects().length),
      }))
      .filter((image) => image.src);
    const videos = Array.from(document.querySelectorAll('video'))
      .slice(0, params.maxCandidates)
      .map((video) => ({
        src: resolve(video.currentSrc || video.src, false) || null,
        poster: resolve(video.poster, false) || null,
        width: video.videoWidth || video.clientWidth || 0,
        height: video.videoHeight || video.clientHeight || 0,
        duration: Number.isFinite(video.duration) ? Math.round(video.duration * 1000) / 1000 : null,
        paused: video.paused,
      }))
      .filter((video) => video.src || video.poster);
    const links = Array.from(document.querySelectorAll('a[href]'))
      .slice(0, params.maxCandidates * 2)
      .map((link) => ({
        href: resolve(link.href, true),
        text: (link.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 120),
      }))
      .filter((link) => link.href);
    const network = params.includeNetwork
      ? performance.getEntriesByType('resource')
          .filter((entry) => /^https?:/i.test(entry.name))
          .slice(-params.maxCandidates * 2)
          .map((entry) => ({
            url: entry.name,
            initiatorType: entry.initiatorType || '',
            durationMs: Math.round(entry.duration),
            transferSize: entry.transferSize || 0,
          }))
      : [];
    return {
      url: location.href,
      title: document.title,
      text,
      images,
      videos,
      links,
      network,
      scroll: {
        x: Math.round(window.scrollX),
        y: Math.round(window.scrollY),
        width: document.documentElement ? document.documentElement.scrollWidth : 0,
        height: document.documentElement ? document.documentElement.scrollHeight : 0,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      },
    };
  })()`;
}

function normalizeScroll(raw: unknown): ScrollState {
  const record = asRecord(raw);
  return {
    x: numberValue(record, 'x'),
    y: numberValue(record, 'y'),
    width: numberValue(record, 'width'),
    height: numberValue(record, 'height'),
    viewportWidth: numberValue(record, 'viewportWidth'),
    viewportHeight: numberValue(record, 'viewportHeight'),
  };
}

function normalizeObservation(
  raw: unknown,
  limits: { includeNetwork: boolean; maxTextChars: number; maxCandidates: number }
): PageObservation {
  const record = asRecord(raw);
  const max = limits.maxCandidates;

  const images: PageImage[] = records(record.images)
    .slice(0, max)
    .map((item) => ({
      src: stringValue(item, 'src') ?? '',
      alt: stringValue(item, 'alt'),
      width: numberValue(item, 'width'),
      height: numberValue(item, 'height'),
      visible: item.visible === true,
    }))
    .filter((image) => image.src.length > 0);

  const videos: PageVideo[] = records(record.videos)
    .slice(0, max)
    .map((item) => ({
      src: stringValue(item, 'src'),
      poster: stringValue(item, 'poster'),
      width: numberValue(item, 'width'),
      height: numberValue(item, 'height'),
      duration:
        typeof item.duration === 'number' && Number.isFinite(item.duration) ? item.duration : null,
      paused: item.paused === true,
    }))
    .filter((video) => video.src !== null || video.poster !== null);

  const links: PageLink[] = records(record.links)
    .slice(0, max * 2)
    .map((item) => ({
      href: stringValue(item, 'href') ?? '',
      text: stringValue(item, 'text') ?? '',
    }))
    .filter((link) => link.href.length > 0);

  const network: PageNetworkEntry[] = limits.includeNetwork
    ? records(record.network)
        .slice(0, max * 2)
        .map((item) => ({
          url: stringValue(item, 'url') ?? '',
          initiatorType: stringValue(item, 'initiatorType') ?? '',
          durationMs: numberValue(item, 'durationMs'),
          transferSize: numberValue(item, 'transferSize'),
        }))
        .filter((entry) => entry.url.length > 0)
    : [];

  return {
    url: stringValue(record, 'url') ?? '',
    title: stringValue(record, 'title') ?? '',
    text: clampText(stringValue(record, 'text') ?? '', limits.maxTextChars),
    images,
    videos,
    links,
    network,
    scroll: normalizeScroll(record.scroll),
  };
}

function buildObservationText(
  observation: PageObservation,
  screenshot: BrowserScreenshot | null
): string {
  const header = `Observed page${screenshot ? ' with screenshot' : ''}:\n`;
  return `${header}${JSON.stringify(observation, null, 2)}`;
}

function isScrollDirection(value: string): value is ScrollDirection {
  return value === 'up' || value === 'down' || value === 'top' || value === 'bottom';
}

function checkNavigation(raw: string, policy: BrowserPolicy | undefined): NavigationCheck {
  if (policy) return policy.assertNavigation(raw);

  const normalized = normalizeNavigationUrl(raw);
  if (!normalized) throw new Error('Only http(s) URLs can be opened');
  const parsed = new URL(normalized);
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed');
  }
  return { url: normalized, domain: domainFromUrl(normalized) ?? '' };
}

function assertPageAllowed(policy: BrowserPolicy | undefined, url: string): void {
  if (!policy?.isMediaUrlAllowed) return;
  if (!policy.isMediaUrlAllowed(url)) {
    throw new Error('Current page is blocked by domain policy');
  }
}

/**
 * Builds the read-only browser tools. The handler set intentionally contains no
 * click, type, submit, or arbitrary-JS tool.
 */
export function createBrowserTools(options: BrowserToolOptions): BrowserToolSet {
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;
  const navigateTimeoutMs = options.navigateTimeoutMs ?? NAVIGATE_TIMEOUT_MS;

  const handlers: Record<string, PiToolHandler> = {
    navigate: async (args, context): Promise<PiToolResult> => {
      const record = asRecord(args);
      const raw = requireString(record, 'url', 'url');
      if (raw.length > MAX_URL_LENGTH) throw new Error('url is too long');

      const checked = checkNavigation(raw, options.policy);
      const page = requirePage(options.getPage, optionalString(record, 'tabId'));
      await options.policy?.pace(checked.domain, context.signal);

      const attempts = Math.min(4, Math.max(1, options.navigateAttempts ?? 2));
      const retrySleep = options.sleep
        ? (ms: number, signal?: AbortSignal) =>
            options.sleep!(ms, signal ?? new AbortController().signal)
        : undefined;
      try {
        await retryWithBackoff(
          () => navigateWithLimits(page, checked.url, navigateTimeoutMs, context.signal),
          {
            attempts,
            baseDelayMs: options.retryBaseDelayMs ?? 300,
            signal: context.signal,
            isRetryable: isTransientNavigationError,
            ...(retrySleep ? { sleep: retrySleep } : {}),
          }
        );
        options.failureTracker?.clearPageFailures(context.runId, checked.url);
      } catch (error) {
        if (error instanceof AgentTerminalError || isAbortError(error) || context.signal.aborted) {
          throw error;
        }
        const tracker = options.failureTracker;
        if (tracker) {
          const count = tracker.recordPageFailure(context.runId, checked.url);
          if (count >= tracker.maxFailures) {
            throw new AgentTerminalError(
              'page-failure-limit',
              `Page ${checked.url} failed ${count} times; stopping the run`
            );
          }
          throw new Error(
            `Navigation failed (${count}/${tracker.maxFailures} page failures): ${errorMessage(error)}`
          );
        }
        throw error;
      }
      throwIfAborted(context.signal);

      const url = page.getUrl();
      const title = page.getTitle();
      return {
        content: [
          {
            type: 'text',
            text: `Navigated to ${url}${title ? `\nTitle: ${title}` : ''}`,
          },
        ],
        details: { url, title },
      };
    },

    scroll: async (args, context): Promise<PiToolResult> => {
      const record = asRecord(args);
      const direction = optionalString(record, 'direction') ?? 'down';
      if (!isScrollDirection(direction)) {
        throw new Error('direction must be up, down, top, or bottom');
      }
      const amount = optionalInteger(record, 'amount', 1, 1, 10);
      const selector = optionalString(record, 'selector');
      if (selector && selector.length > MAX_SELECTOR_LENGTH) {
        throw new Error('selector is too long');
      }

      const page = requirePage(options.getPage, optionalString(record, 'tabId'));
      assertPageAllowed(options.policy, page.getUrl());
      await options.policy?.pace(domainFromUrl(page.getUrl()), context.signal);
      throwIfAborted(context.signal);
      const result = await page.executeJavaScript<ScrollResult>(
        scrollScript({ direction, amount, selector })
      );
      throwIfAborted(context.signal);

      if (result?.error) throw new Error(String(result.error));
      if (selector && result?.found === false) {
        throw new Error(`Selector not found: ${selector}`);
      }

      const text = selector
        ? `Scrolled to ${selector}; y=${Math.round(result.y)}`
        : `Scrolled ${direction}; y=${Math.round(result.y)}`;
      return {
        content: [{ type: 'text', text }],
        details: { direction, amount, selector, ...result },
      };
    },

    wait: async (args, context): Promise<PiToolResult> => {
      const record = asRecord(args);
      const ms = optionalInteger(record, 'ms', 1000, 0, 30_000);
      const selector = optionalString(record, 'selector');
      const timeoutMs = optionalInteger(record, 'timeoutMs', 10_000, 1, 60_000);

      if (!selector) {
        await sleep(ms, context.signal);
        throwIfAborted(context.signal);
        return {
          content: [{ type: 'text', text: `Waited ${ms} ms` }],
          details: { ms },
        };
      }

      if (selector.length > MAX_SELECTOR_LENGTH) throw new Error('selector is too long');
      const page = requirePage(options.getPage, optionalString(record, 'tabId'));
      assertPageAllowed(options.policy, page.getUrl());
      const deadline = now() + timeoutMs;
      let found = false;

      do {
        throwIfAborted(context.signal);
        found = await page.executeJavaScript<boolean>(selectorScript(selector));
        throwIfAborted(context.signal);
        if (found) break;

        const remaining = deadline - now();
        if (remaining <= 0) break;
        await sleep(Math.min(WAIT_POLL_MS, remaining), context.signal);
      } while (now() < deadline);

      if (!found) throw new Error(`Selector not found within ${timeoutMs} ms`);
      return {
        content: [{ type: 'text', text: `Selector found: ${selector}` }],
        details: { selector, timeoutMs },
      };
    },

    observe: async (args, context): Promise<PiToolResult> => {
      const record = asRecord(args);
      const includeScreenshot = optionalBoolean(record, 'includeScreenshot', true);
      const includeNetwork = optionalBoolean(record, 'includeNetwork', true);
      const maxTextChars = optionalInteger(record, 'maxTextChars', 6000, 500, 20_000);
      const maxCandidates = optionalInteger(record, 'maxCandidates', 20, 1, 50);
      if (process.env.PI_DEBUG_SCREENSHOT === '1') {
        console.error('[observe] start', {
          includeScreenshot,
          includeNetwork,
          maxTextChars,
          maxCandidates,
        });
      }

      const page = requirePage(options.getPage, optionalString(record, 'tabId'));
      assertPageAllowed(options.policy, page.getUrl());
      await options.policy?.pace(domainFromUrl(page.getUrl()), context.signal);
      throwIfAborted(context.signal);

      const raw = await page.executeJavaScript<unknown>(
        observeScript({ includeNetwork, maxTextChars, maxCandidates })
      );
      throwIfAborted(context.signal);

      const observation = normalizeObservation(raw, {
        includeNetwork,
        maxTextChars,
        maxCandidates,
      });

      const screenshot = includeScreenshot
        ? await page.captureScreenshot().catch(() => null)
        : null;
      throwIfAborted(context.signal);
      if (process.env.PI_DEBUG_SCREENSHOT === '1') {
        console.error(
          '[observe] screenshot',
          screenshot ? { bytes: screenshot.data.length } : null
        );
      }

      const content: PiToolContent[] = [
        {
          type: 'text',
          text: clampText(buildObservationText(observation, screenshot), maxTextChars + 200),
        },
      ];
      if (screenshot) {
        content.push({
          type: 'image',
          data: screenshot.data,
          mimeType: screenshot.mimeType,
        });
      }

      return {
        content,
        details: {
          observation,
          includeScreenshot,
          includeNetwork,
          screenshot: screenshot
            ? { width: screenshot.width, height: screenshot.height, mimeType: screenshot.mimeType }
            : null,
        },
      };
    },

    browser_back: async (args, context): Promise<PiToolResult> => {
      const record = asRecord(args);
      const page = requirePage(options.getPage, optionalString(record, 'tabId'));
      assertPageAllowed(options.policy, page.getUrl());
      await options.policy?.pace(domainFromUrl(page.getUrl()), context.signal);
      throwIfAborted(context.signal);
      page.goBack();
      return { content: [{ type: 'text', text: 'Went back in page history' }] };
    },

    browser_forward: async (args, context): Promise<PiToolResult> => {
      const record = asRecord(args);
      const page = requirePage(options.getPage, optionalString(record, 'tabId'));
      assertPageAllowed(options.policy, page.getUrl());
      await options.policy?.pace(domainFromUrl(page.getUrl()), context.signal);
      throwIfAborted(context.signal);
      page.goForward();
      return { content: [{ type: 'text', text: 'Went forward in page history' }] };
    },

    browser_reload: async (args, context): Promise<PiToolResult> => {
      const record = asRecord(args);
      const page = requirePage(options.getPage, optionalString(record, 'tabId'));
      assertPageAllowed(options.policy, page.getUrl());
      await options.policy?.pace(domainFromUrl(page.getUrl()), context.signal);
      throwIfAborted(context.signal);
      page.reload();
      return { content: [{ type: 'text', text: 'Reloaded page' }] };
    },
  };

  return { manifests: BROWSER_TOOL_MANIFESTS, handlers };
}
