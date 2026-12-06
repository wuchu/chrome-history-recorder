import { BridgeRequestError, type ChromeBridgeHost } from '../../chrome-bridge/host';
import type { OneShotSaveResult } from '../../capture/one-shot';
import type { CaptureTarget } from '../../capture/target';
import type { CaptureStatus, MediaCandidate, PageScanResult } from '../../capture/types';
import type { PiToolHandler, PiToolManifest, PiToolResult } from '../pi/protocol';

const DEFAULT_SCAN_LIMIT = 30;
const MAX_SCAN_LIMIT = 100;
const MAX_SAVE_IDS = 20;

/** Capture operations the Chrome tools need; `CaptureService` satisfies this. */
export interface ChromeCaptureBackend {
  isActive(): boolean;
  start(target: CaptureTarget, view: 'page' | 'agent'): Promise<void>;
  stop(reason?: string, status?: CaptureStatus): Promise<void>;
  scan(target: CaptureTarget): Promise<PageScanResult>;
  saveSelected(target: CaptureTarget, candidates: MediaCandidate[]): Promise<OneShotSaveResult>;
}

export interface ChromeToolOptions {
  /** The live bridge host, or null before the host starts. */
  getHost: () => ChromeBridgeHost | null;
  /** Build a capture target for a connected Chrome tab, or null when unavailable. */
  createTarget: (tabId: number) => CaptureTarget | null;
  capture: () => ChromeCaptureBackend | null;
  onCaptureStarted?: (tabId: number) => void;
  onCaptureStopped?: () => void;
}

export interface ChromeToolSet {
  manifests: PiToolManifest[];
  handlers: Record<string, PiToolHandler>;
}

const TAB_ID_SCHEMA = {
  type: 'integer',
  minimum: 0,
  description: 'Chrome tab id from chrome_tabs_list',
} as const;

export const CHROME_TOOL_MANIFESTS: PiToolManifest[] = [
  {
    name: 'chrome_tabs_list',
    label: 'List Chrome tabs',
    description:
      'List the tabs the connected Chrome instance exposes through the bridge, with id, title, URL, window, and active state.',
    kind: 'observe',
    promptSnippet: 'chrome_tabs_list: list bridged Chrome tabs',
    promptGuidelines: [
      'Call chrome_tabs_list before any chrome_* tool that needs a tab id.',
      'Requires the desktop Chrome bridge to be connected.',
    ],
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'chrome_tab_activate',
    label: 'Activate Chrome tab',
    description: 'Focus a bridged Chrome tab by id.',
    kind: 'observe',
    promptSnippet: 'chrome_tab_activate: focus a Chrome tab',
    promptGuidelines: ['Use tab ids returned by chrome_tabs_list.'],
    parameters: {
      type: 'object',
      properties: { tabId: TAB_ID_SCHEMA },
      required: ['tabId'],
      additionalProperties: false,
    },
  },
  {
    name: 'chrome_capture_start',
    label: 'Start Chrome capture',
    description:
      'Start capturing media from a bridged Chrome tab using the desktop capture pipeline. Ends any other active capture session first.',
    kind: 'capture',
    promptSnippet: 'chrome_capture_start: capture media from a Chrome tab',
    promptGuidelines: [
      'Only one capture session can run; starting a new one stops the previous session.',
      'Stop capture with chrome_capture_stop when the page no longer needs observation.',
    ],
    parameters: {
      type: 'object',
      properties: { tabId: TAB_ID_SCHEMA },
      required: ['tabId'],
      additionalProperties: false,
    },
  },
  {
    name: 'chrome_capture_stop',
    label: 'Stop Chrome capture',
    description: 'Stop the active capture session, local or bridged.',
    kind: 'wait',
    promptSnippet: 'chrome_capture_stop: stop the active capture session',
    promptGuidelines: ['Stopping when no session is active is harmless.'],
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'chrome_scan_page',
    label: 'Scan Chrome page media',
    description:
      'Scan a bridged Chrome tab for image and video candidates. Returns candidate ids, URLs, and dimensions for chrome_save_media.',
    kind: 'capture',
    promptSnippet: 'chrome_scan_page: find media in a Chrome tab',
    promptGuidelines: ['Pass ids from the most recent chrome_scan_page call to chrome_save_media.'],
    parameters: {
      type: 'object',
      properties: {
        tabId: TAB_ID_SCHEMA,
        kind: { type: 'string', enum: ['all', 'image', 'video'] },
        max: { type: 'integer', minimum: 1, maximum: MAX_SCAN_LIMIT },
      },
      required: ['tabId'],
      additionalProperties: false,
    },
  },
  {
    name: 'chrome_save_media',
    label: 'Save Chrome page media',
    description:
      'Save candidates returned by chrome_scan_page for the same Chrome tab. Does not accept arbitrary URLs.',
    kind: 'capture',
    promptSnippet: 'chrome_save_media: save scanned Chrome candidates',
    promptGuidelines: [
      'Only save ids returned by the most recent chrome_scan_page call for the same tab.',
    ],
    parameters: {
      type: 'object',
      properties: {
        tabId: TAB_ID_SCHEMA,
        ids: {
          type: 'array',
          items: { type: 'integer', minimum: 0 },
          minItems: 1,
          maxItems: MAX_SAVE_IDS,
        },
      },
      required: ['tabId', 'ids'],
      additionalProperties: false,
    },
  },
];

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function requireTabId(args: unknown): number {
  const value = asRecord(args).tabId;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error('tabId is required and must be a non-negative integer');
  }
  return value;
}

function readIds(args: unknown): number[] {
  const raw = asRecord(args).ids;
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('ids is required');
  const ids: number[] = [];
  for (const item of raw) {
    if (typeof item !== 'number' || !Number.isInteger(item) || item < 0) {
      throw new Error('ids must be non-negative integers');
    }
    if (!ids.includes(item)) ids.push(item);
  }
  if (ids.length > MAX_SAVE_IDS) throw new Error(`At most ${MAX_SAVE_IDS} ids per call`);
  return ids;
}

function disconnectedError(): Error {
  const error = new Error(
    'chrome bridge disconnected: no Chrome extension is connected to the desktop app'
  );
  error.name = 'ChromeBridgeDisconnectedError';
  return error;
}

function bridgeFailure(error: unknown): Error {
  if (error instanceof BridgeRequestError) {
    const wrapped = new Error(`chrome bridge ${error.code}: ${error.message}`);
    wrapped.name = 'ChromeBridgeError';
    return wrapped;
  }
  return error instanceof Error ? error : new Error(String(error));
}

function requireHost(options: ChromeToolOptions): ChromeBridgeHost {
  const host = options.getHost();
  if (!host || !host.hasConnection()) throw disconnectedError();
  return host;
}

function requireTarget(options: ChromeToolOptions, tabId: number): CaptureTarget {
  const target = options.createTarget(tabId);
  if (!target) throw new Error(`Chrome tab ${tabId} is not available`);
  return target;
}

function requireCapture(options: ChromeToolOptions): ChromeCaptureBackend {
  const capture = options.capture();
  if (!capture) throw new Error('capture service is unavailable');
  return capture;
}

function tabText(tab: { id: number; title: string; url: string; active: boolean }): string {
  return `${tab.id} · ${tab.title || '(untitled)'} · ${tab.url}${tab.active ? ' · active' : ''}`;
}

function candidateText(candidate: MediaCandidate, id: number): string {
  const size = candidate.width && candidate.height ? `${candidate.width}×${candidate.height} ` : '';
  return `${id} · ${candidate.kind || 'media'} · ${size}${candidate.url}`.slice(0, 240);
}

export function createChromeTools(options: ChromeToolOptions): ChromeToolSet {
  /** Latest scan per tab; chrome_save_media only accepts ids from this cache. */
  const scans = new Map<number, MediaCandidate[]>();

  const handlers: Record<string, PiToolHandler> = {
    chrome_tabs_list: async (): Promise<PiToolResult> => {
      const host = requireHost(options);
      let tabs;
      try {
        tabs = await host.listTabs(true);
      } catch (error) {
        throw bridgeFailure(error);
      }
      return {
        content: [
          {
            type: 'text',
            text: tabs.length === 0 ? 'No Chrome tabs' : tabs.map((tab) => tabText(tab)).join('\n'),
          },
        ],
        details: { tabs },
      };
    },

    chrome_tab_activate: async (args): Promise<PiToolResult> => {
      const tabId = requireTabId(args);
      const host = requireHost(options);
      try {
        await host.activateTab(tabId);
      } catch (error) {
        throw bridgeFailure(error);
      }
      return {
        content: [{ type: 'text', text: `Activated Chrome tab ${tabId}` }],
        details: { tabId },
      };
    },

    chrome_capture_start: async (args): Promise<PiToolResult> => {
      const tabId = requireTabId(args);
      requireHost(options);
      const target = requireTarget(options, tabId);
      const capture = requireCapture(options);
      try {
        await capture.start(target, 'agent');
      } catch (error) {
        throw bridgeFailure(error);
      }
      options.onCaptureStarted?.(tabId);
      return {
        content: [
          {
            type: 'text',
            text: `Started capture on Chrome tab ${tabId}: ${target.label || target.getUrl()}`,
          },
        ],
        details: { tabId, targetId: target.id, targetLabel: target.label },
      };
    },

    chrome_capture_stop: async (): Promise<PiToolResult> => {
      const capture = requireCapture(options);
      if (!capture.isActive()) {
        return {
          content: [{ type: 'text', text: 'No active capture session' }],
          details: { active: false },
        };
      }
      try {
        await capture.stop();
      } catch (error) {
        throw bridgeFailure(error);
      }
      options.onCaptureStopped?.();
      return {
        content: [{ type: 'text', text: 'Stopped capture' }],
        details: { active: false },
      };
    },

    chrome_scan_page: async (args): Promise<PiToolResult> => {
      const tabId = requireTabId(args);
      requireHost(options);
      const record = asRecord(args);
      const kind = record.kind === 'image' || record.kind === 'video' ? record.kind : 'all';
      const rawMax = record.max;
      const max =
        typeof rawMax === 'number' && Number.isInteger(rawMax)
          ? Math.min(Math.max(rawMax, 1), MAX_SCAN_LIMIT)
          : DEFAULT_SCAN_LIMIT;
      const target = requireTarget(options, tabId);
      const capture = requireCapture(options);
      let result: PageScanResult;
      try {
        result = await capture.scan(target);
      } catch (error) {
        throw bridgeFailure(error);
      }
      const filtered = result.candidates.filter(
        (candidate) => kind === 'all' || candidate.kind === kind
      );
      const listed = filtered.slice(0, max);
      scans.set(tabId, listed);
      const details = listed.map((candidate, index) => ({
        id: index,
        kind: candidate.kind,
        url: candidate.url,
        width: candidate.width ?? null,
        height: candidate.height ?? null,
        mimeType: candidate.mimeType ?? null,
      }));
      const header = `Found ${result.totalFound} candidates on Chrome tab ${tabId}; showing ${listed.length}`;
      return {
        content: [
          {
            type: 'text',
            text:
              listed.length === 0
                ? header
                : [
                    header,
                    ...listed.map((candidate, index) => candidateText(candidate, index)),
                  ].join('\n'),
          },
        ],
        details: {
          tabId,
          totalFound: result.totalFound,
          candidates: details,
        },
      };
    },

    chrome_save_media: async (args): Promise<PiToolResult> => {
      const tabId = requireTabId(args);
      const ids = readIds(args);
      requireHost(options);
      const scanned = scans.get(tabId);
      if (!scanned || scanned.length === 0) {
        throw new Error('chrome_scan_page must run before chrome_save_media for this tab');
      }
      const picked: MediaCandidate[] = [];
      for (const id of ids) {
        const candidate = scanned[id];
        if (!candidate) throw new Error(`Candidate id ${id} is not part of the latest scan`);
        picked.push(candidate);
      }
      const target = requireTarget(options, tabId);
      const capture = requireCapture(options);
      let result: OneShotSaveResult;
      try {
        result = await capture.saveSelected(target, picked);
      } catch (error) {
        throw bridgeFailure(error);
      }
      return {
        content: [
          {
            type: 'text',
            text: `Saved ${result.saved}, duplicate ${result.duplicate}, skipped ${result.skipped}, failed ${result.failed}`,
          },
        ],
        details: { tabId, ...result },
      };
    },
  };

  return { manifests: CHROME_TOOL_MANIFESTS, handlers };
}
