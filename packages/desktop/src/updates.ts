import { app } from 'electron';
import { autoUpdater } from 'electron-updater';

let updateTimer: NodeJS.Timeout | null = null;
let configured = false;

/**
 * Packaged builds check a generic update feed when CAPTURE_BROWSER_UPDATE_URL
 * is set. Downloads in the background and installs on quit. Development runs
 * never contact a network feed.
 */
export function setupAutoUpdates(): void {
  if (configured || !app.isPackaged) return;
  const feedUrl = process.env.CAPTURE_BROWSER_UPDATE_URL?.trim();
  if (!feedUrl) {
    console.info('[updates] disabled: CAPTURE_BROWSER_UPDATE_URL is not set');
    return;
  }
  configured = true;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.setFeedURL({ provider: 'generic', url: feedUrl });

  autoUpdater.on('error', (error) => {
    console.warn('[updates] check failed:', error.message);
  });
  autoUpdater.on('update-downloaded', (info) => {
    console.info(`[updates] downloaded ${info.version}; will install on quit`);
  });

  const check = () => {
    void autoUpdater.checkForUpdatesAndNotify().catch((error: unknown) => {
      console.warn('[updates] check rejected:', String(error));
    });
  };
  setTimeout(check, 10_000).unref?.();
  updateTimer = setInterval(check, 6 * 60 * 60 * 1000);
  updateTimer.unref?.();
}

export function stopAutoUpdates(): void {
  if (updateTimer) {
    clearInterval(updateTimer);
    updateTimer = null;
  }
}
