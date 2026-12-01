import { ipcRenderer } from 'electron';
import { EVENTS, IPC, type BackendEvent, type BackendState } from './ipc/contract';
import { routeOptionsMessage, type OptionsBackend } from './options/message-router';
import type { BackendRequestResult } from './backend/types';

type RuntimeMessage = { type: string; data?: unknown; timestamp?: string };
type MessageListener = (
  message: RuntimeMessage,
  sender: Record<string, unknown>,
  sendResponse: (response?: unknown) => void
) => void;
type StorageChangeListener = (
  changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
  areaName: string
) => void;

function makeEvent<T extends (...args: any[]) => void>() {
  const listeners = new Set<T>();
  return {
    addListener: (listener: T): void => {
      listeners.add(listener);
    },
    removeListener: (listener: T): void => {
      listeners.delete(listener);
    },
    hasListener: (listener: T): boolean => listeners.has(listener),
    emit: (...args: Parameters<T>): void => {
      for (const listener of [...listeners]) listener(...args);
    },
  };
}

const messageEvent = makeEvent<MessageListener>();
const storageChangedEvent = makeEvent<StorageChangeListener>();

const globalAny = globalThis as unknown as {
  __VFS_HTTP_BASE_URL__?: string;
  __DESKTOP_EMBED__?: boolean;
  __desktopControls__?: Record<string, unknown>;
  chrome?: unknown;
  localStorage?: Storage;
  document?: Document;
};

// The built Options bundle reads this override; the extension keeps the
// 8766 default. Desktop media goes through the privileged media:// protocol.
globalAny.__VFS_HTTP_BASE_URL__ = 'media://vfs';

const backend: OptionsBackend = {
  request: async (method, params) => {
    const response = (await ipcRenderer.invoke(IPC.backendRequest, method, params)) as {
      ok?: boolean;
      error?: string;
      result?: BackendRequestResult;
    } | null;

    if (!response || !response.ok || !response.result) {
      return { success: false, error: response?.error ?? 'backend-unavailable' };
    }
    return response.result;
  },
  getState: async () => (await ipcRenderer.invoke(IPC.backendGetState)) as BackendState | null,
};

const STORAGE_KEY = 'desktop-options-storage';

function readStorage(): Record<string, unknown> {
  try {
    const raw = globalAny.localStorage?.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function writeStorage(value: Record<string, unknown>): void {
  try {
    globalAny.localStorage?.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Storage is a convenience; ignore quota/private-mode failures.
  }
}

const runtime = {
  id: 'desktop',
  lastError: null as { message?: string } | null,
  getURL: (path: string): string => path,
  getManifest: (): Record<string, unknown> => ({
    name: 'Capture Browser',
    version: '0.1.0',
  }),
  sendMessage: (message: unknown): Promise<unknown> =>
    routeOptionsMessage(message as Record<string, unknown>, backend),
  onMessage: messageEvent,
};

const storageLocal = {
  get: async (keys?: unknown): Promise<Record<string, unknown>> => {
    const all = readStorage();

    if (keys === undefined || keys === null) return { ...all };

    if (typeof keys === 'string') {
      return keys in all ? { [keys]: all[keys] } : {};
    }

    if (Array.isArray(keys)) {
      const result: Record<string, unknown> = {};
      for (const key of keys) {
        const name = String(key);
        if (name in all) result[name] = all[name];
      }
      return result;
    }

    if (typeof keys === 'object') {
      const result: Record<string, unknown> = {};
      for (const [key, fallback] of Object.entries(keys as Record<string, unknown>)) {
        result[key] = key in all ? all[key] : fallback;
      }
      return result;
    }

    return {};
  },

  set: async (items: Record<string, unknown>): Promise<void> => {
    const all = readStorage();
    const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
    for (const [key, value] of Object.entries(items)) {
      changes[key] = { oldValue: all[key], newValue: value };
      all[key] = value;
    }
    writeStorage(all);
    storageChangedEvent.emit(changes, 'local');
  },

  remove: async (keys: unknown): Promise<void> => {
    const all = readStorage();
    const names = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys.map(String) : [];
    const changes: Record<string, { oldValue?: unknown; newValue?: unknown }> = {};
    for (const key of names) {
      if (key in all) {
        changes[key] = { oldValue: all[key] };
        delete all[key];
      }
    }
    writeStorage(all);
    if (Object.keys(changes).length > 0) storageChangedEvent.emit(changes, 'local');
  },
};

let nextDownloadId = 1;

const downloads = {
  download: (
    options: { url?: string; filename?: string },
    callback?: (id?: number) => void
  ): number => {
    const id = nextDownloadId++;
    const url = String(options?.url ?? '');
    const filename = String(options?.filename ?? '');

    const finish = (error?: string): void => {
      runtime.lastError = error ? { message: error } : null;
      if (callback) setTimeout(() => callback(error ? undefined : id), 0);
    };

    if (!url) {
      finish('missing-download-url');
      return id;
    }

    if (url.startsWith('blob:') || url.startsWith('data:')) {
      try {
        const document = globalAny.document;
        if (!document) throw new Error('document-unavailable');
        const anchor = document.createElement('a');
        anchor.href = url;
        if (filename) anchor.download = filename;
        anchor.style.display = 'none';
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        finish();
      } catch (error) {
        finish(String(error));
      }
      return id;
    }

    void ipcRenderer
      .invoke(IPC.download, { url, filename })
      .then((result: { ok?: boolean; error?: string } | null) => {
        finish(result?.ok ? undefined : (result?.error ?? 'download-failed'));
      })
      .catch((error) => finish(String(error)));

    return id;
  },
};

const chromeShim = {
  runtime,
  storage: {
    local: storageLocal,
    onChanged: storageChangedEvent,
  },
  downloads,
};

globalAny.chrome = chromeShim;

// The desktop embeds the Options console as a full-bleed section; the global
// navigation rail replaces the console's own left menu. Desktop-only settings
// controls are exposed through a dedicated bridge.
globalAny.__DESKTOP_EMBED__ = true;
globalAny.__desktopControls__ = {
  sessionGetInfo: () => ipcRenderer.invoke(IPC.sessionGetInfo),
  sessionSetProfile: (profile: 'shared' | 'isolated') =>
    ipcRenderer.invoke(IPC.sessionSetProfile, profile),
  clearSiteData: () => ipcRenderer.invoke(IPC.clearSiteData),
  appGetPreferences: () => ipcRenderer.invoke(IPC.appGetPreferences),
  appSetLaunchAtLogin: (enabled: boolean) =>
    ipcRenderer.invoke(IPC.appSetLaunchAtLogin, { enabled }),
  backendGetState: () => ipcRenderer.invoke(IPC.backendGetState),
  backendRestart: () => ipcRenderer.invoke(IPC.backendRestart),
};

ipcRenderer.on(EVENTS.backendEvent, (_event, payload: BackendEvent) => {
  messageEvent.emit(
    {
      type: payload.event,
      data: payload.data,
      timestamp: payload.timestamp ?? new Date().toISOString(),
    },
    {},
    () => undefined
  );
});

ipcRenderer.on(EVENTS.backendState, (_event, state: BackendState | null) => {
  if (!state) return;

  if (state.status === 'running') {
    messageEvent.emit(
      {
        type: 'vfs:connected',
        data: { workspacePath: state.workspacePath },
        timestamp: new Date().toISOString(),
      },
      {},
      () => undefined
    );
  } else if (state.status === 'unavailable' || state.status === 'stopped') {
    messageEvent.emit(
      {
        type: 'vfs:disconnected',
        data: {},
        timestamp: new Date().toISOString(),
      },
      {},
      () => undefined
    );
  }
});
