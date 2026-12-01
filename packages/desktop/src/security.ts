import { session } from 'electron';
import type { WebContentsView, WebPreferences } from 'electron';
import { normalizeNavigationUrl } from './ipc/contract';

export function contentWebPreferences(partition = 'persist:web'): WebPreferences {
  return {
    partition,
    sandbox: true,
    contextIsolation: true,
    nodeIntegration: false,
    webviewTag: false,
    backgroundThrottling: false,
  };
}

const ALLOWED_PERMISSIONS = new Set(['fullscreen', 'clipboard-sanitized-write']);

export function hardenWebSession(partition = 'persist:web'): void {
  const target = session.fromPartition(partition);
  target.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(ALLOWED_PERMISSIONS.has(permission));
  });
  target.setPermissionCheckHandler((_webContents, permission) => {
    return ALLOWED_PERMISSIONS.has(permission);
  });
}

export function hardenContentView(view: WebContentsView, onPopup: (url: string) => void): void {
  view.webContents.setWindowOpenHandler(({ url }) => {
    const normalized = normalizeNavigationUrl(url);
    if (normalized) onPopup(normalized);
    return { action: 'deny' };
  });

  view.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
}

export function hardenChromeView(view: WebContentsView): void {
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  view.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });
}
