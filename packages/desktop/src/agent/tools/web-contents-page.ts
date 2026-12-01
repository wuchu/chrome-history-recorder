import { nativeImage } from 'electron';
import type { NativeImage, WebContents } from 'electron';
import type { BrowserPage, BrowserScreenshot } from './browser-tools';

const MAX_SCREENSHOT_WIDTH = 1280;
const MAX_PNG_BYTES = 1_500_000;
const MAX_IMAGE_BYTES = 3_000_000;
const SCREENSHOT_ATTEMPTS = 5;
const SCREENSHOT_RETRY_MS = 200;
const PAINT_WAIT_MS = 300;
const DEBUG_SCREENSHOT = process.env.PI_DEBUG_SCREENSHOT === '1';

function screenshotDebug(message: string, data: Record<string, unknown>): void {
  if (DEBUG_SCREENSHOT) console.error(`[screenshot] ${message}`, data);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForPaint(contents: WebContents): Promise<void> {
  try {
    await Promise.race([
      contents.executeJavaScript(
        'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))',
        false
      ),
      delay(PAINT_WAIT_MS),
    ]);
  } catch {
    // The page may be navigating or hidden; capturePage still gets a chance.
  }
}

function encodeScreenshot(image: NativeImage): BrowserScreenshot | null {
  if (image.isEmpty()) return null;

  const size = image.getSize();
  const resized =
    size.width > MAX_SCREENSHOT_WIDTH ? image.resize({ width: MAX_SCREENSHOT_WIDTH }) : image;
  const resizedSize = resized.getSize();

  let data = resized.toPNG();
  screenshotDebug('encoded png', { size: resizedSize, bytes: data.length });
  let mimeType: BrowserScreenshot['mimeType'] = 'image/png';
  if (data.length > MAX_PNG_BYTES) {
    data = resized.toJPEG(70);
    mimeType = 'image/jpeg';
    screenshotDebug('encoded jpeg', { bytes: data.length });
  }
  if (data.length === 0 || data.length > MAX_IMAGE_BYTES) {
    screenshotDebug('discarded', { bytes: data.length, mimeType });
    return null;
  }

  return {
    data: data.toString('base64'),
    mimeType,
    width: resizedSize.width,
    height: resizedSize.height,
  };
}

async function captureWithDebugger(contents: WebContents): Promise<BrowserScreenshot | null> {
  const debuggerSession = contents.debugger;
  if (debuggerSession.isAttached()) return null;

  try {
    await debuggerSession.attach('1.3');
  } catch (error) {
    screenshotDebug('debugger attach failed', { error: String(error) });
    return null;
  }

  try {
    await debuggerSession.sendCommand('Page.enable', {});
    const result = (await debuggerSession.sendCommand('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
    })) as { data?: unknown };
    const data = typeof result?.data === 'string' ? result.data : '';
    if (!data) return null;
    return encodeScreenshot(nativeImage.createFromBuffer(Buffer.from(data, 'base64')));
  } catch (error) {
    screenshotDebug('cdp capture failed', { error: String(error) });
    return null;
  } finally {
    try {
      await debuggerSession.detach();
    } catch {
      // Another client may have taken over during the capture.
    }
  }
}

/**
 * Thin read-only adapter over a page tab's WebContents. It does not attach
 * a second debugger; capture keeps using PageSession on the same view.
 */
export function createWebContentsBrowserPage(contents: WebContents): BrowserPage {
  return {
    getUrl: () => contents.getURL(),
    getTitle: () => contents.getTitle(),
    loadURL: (url) => contents.loadURL(url),
    goBack: () => {
      if (contents.navigationHistory.canGoBack()) contents.navigationHistory.goBack();
    },
    goForward: () => {
      if (contents.navigationHistory.canGoForward()) contents.navigationHistory.goForward();
    },
    reload: () => contents.reload(),
    stop: () => contents.stop(),
    executeJavaScript: async <T = unknown>(code: string): Promise<T> =>
      (await contents.executeJavaScript(code, false)) as T,
    captureScreenshot: async (): Promise<BrowserScreenshot | null> => {
      await waitForPaint(contents);

      let image: Awaited<ReturnType<WebContents['capturePage']>> | null = null;
      let lastError: unknown;
      for (let attempt = 0; attempt < SCREENSHOT_ATTEMPTS; attempt += 1) {
        if (attempt > 0) await delay(SCREENSHOT_RETRY_MS);
        try {
          const candidate = await contents.capturePage();
          if (!candidate.isEmpty()) {
            image = candidate;
            screenshotDebug('captured', { attempt, size: candidate.getSize() });
            break;
          }
          screenshotDebug('empty capture', { attempt, size: candidate.getSize() });
        } catch (error) {
          lastError = error;
          screenshotDebug('capture failed', { attempt, error: String(error) });
        }
      }
      if (image) {
        const encoded = encodeScreenshot(image);
        if (encoded) return encoded;
      } else {
        screenshotDebug('no image', { error: lastError ? String(lastError) : null });
      }

      // Hidden or unpainted views can reject capturePage; CDP captures the
      // surface directly. Never attach on top of an existing debugger client.
      screenshotDebug('falling back to CDP', {});
      return captureWithDebugger(contents);
    },
  };
}
