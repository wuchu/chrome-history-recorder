import type { PiToolHandler, PiToolManifest, PiToolResult } from '../pi/protocol';

export interface TabToolInfo {
  id: string;
  title: string;
  url: string;
  active: boolean;
  owner: 'user' | 'agent';
  loading: boolean;
  error: string | null;
  closable: boolean;
}

export interface TabToolOptions {
  listTabs: () => TabToolInfo[];
  openTab: (url: string) => Promise<TabToolInfo>;
  activateTab: (tabId: string) => Promise<TabToolInfo>;
  closeTab: (tabId: string) => Promise<{ closed: boolean; reason?: string }>;
}

export interface TabToolSet {
  manifests: PiToolManifest[];
  handlers: Record<string, PiToolHandler>;
}

export const TAB_TOOL_MANIFESTS: PiToolManifest[] = [
  {
    name: 'tabs_list',
    label: 'List tabs',
    description: 'List page tabs with ID, title, URL, owner, active, loading, and error state.',
    kind: 'observe',
    promptSnippet: 'tabs_list: list browser page tabs',
    promptGuidelines: ['Use tabs_list to discover tab IDs before targeting another tab.'],
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'tabs_open',
    label: 'Open tab',
    description:
      'Open an http(s) URL in a new AI-owned page tab and activate it. This does not click or submit site controls.',
    kind: 'navigate',
    promptSnippet: 'tabs_open: open a new AI-owned page tab',
    promptGuidelines: [
      'Use tabs_open for a new browsing context; navigate targets an existing tab.',
    ],
    parameters: {
      type: 'object',
      properties: { url: { type: 'string', description: 'http(s) URL to open' } },
      required: ['url'],
      additionalProperties: false,
    },
  },
  {
    name: 'tabs_activate',
    label: 'Activate tab',
    description: 'Activate a page tab by ID.',
    kind: 'observe',
    promptSnippet: 'tabs_activate: focus a page tab',
    promptGuidelines: ['Use tabs_activate before showing the user a tab.'],
    parameters: {
      type: 'object',
      properties: { tabId: { type: 'string' } },
      required: ['tabId'],
      additionalProperties: false,
    },
  },
  {
    name: 'tabs_close',
    label: 'Close tab',
    description:
      'Close an AI-owned page tab. User-owned tabs require explicit user confirmation and are denied by default.',
    kind: 'wait',
    promptSnippet: 'tabs_close: close an AI-owned tab',
    promptGuidelines: ['Close only tabs opened by tabs_open; user tabs are protected.'],
    parameters: {
      type: 'object',
      properties: { tabId: { type: 'string' } },
      required: ['tabId'],
      additionalProperties: false,
    },
  },
];

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function requireString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${key} is required`);
  return value.trim();
}

function tabText(tab: TabToolInfo): string {
  return `${tab.id} · ${tab.title} · ${tab.url} · owner=${tab.owner}${tab.active ? ' · active' : ''}`;
}

export function createTabTools(options: TabToolOptions): TabToolSet {
  const handlers: Record<string, PiToolHandler> = {
    tabs_list: async (): Promise<PiToolResult> => {
      const tabs = options.listTabs();
      return {
        content: [
          {
            type: 'text',
            text: tabs.length === 0 ? 'No page tabs' : tabs.map((tab) => tabText(tab)).join('\n'),
          },
        ],
        details: { tabs },
      };
    },

    tabs_open: async (args): Promise<PiToolResult> => {
      const url = requireString(asRecord(args), 'url');
      const tab = await options.openTab(url);
      return {
        content: [{ type: 'text', text: `Opened ${tab.id}: ${tab.title} (${tab.url})` }],
        details: { tab },
      };
    },

    tabs_activate: async (args): Promise<PiToolResult> => {
      const tabId = requireString(asRecord(args), 'tabId');
      const tab = await options.activateTab(tabId);
      return {
        content: [{ type: 'text', text: `Activated ${tab.id}: ${tab.title}` }],
        details: { tab },
      };
    },

    tabs_close: async (args): Promise<PiToolResult> => {
      const tabId = requireString(asRecord(args), 'tabId');
      const result = await options.closeTab(tabId);
      if (!result.closed) {
        throw new Error(result.reason ?? 'Tab was not closed');
      }
      return {
        content: [{ type: 'text', text: `Closed tab ${tabId}` }],
        details: { tabId },
      };
    },
  };

  return { manifests: TAB_TOOL_MANIFESTS, handlers };
}
