/**
 * Minimal Chrome bridge service worker.
 *
 * The extension exposes tab/CDP/body capabilities to the desktop app over a
 * loopback WebSocket. Capture, storage, and the console live in Electron.
 */

import { defineBackground } from 'wxt/utils/define-background';
import { BridgeClient, type BridgeStatus } from '../../background/bridge-client';
import { BUILD_PROFILE } from '../../shared/profile';

let client: BridgeClient | null = null;
let lastStatus: BridgeStatus = {
  state: 'connecting',
  profile: BUILD_PROFILE,
  port: 0,
  chromeVersion: null,
  connectedAt: null,
  lastError: null,
  activeSessions: 0,
};

function publishStatus(status: BridgeStatus): void {
  lastStatus = status;
  chrome.runtime.sendMessage({ type: 'bridge:state', state: status }).catch(() => undefined);
  const badge =
    status.state === 'connected'
      ? { text: 'ON', color: '#2f7d4f' }
      : status.state === 'connecting'
        ? { text: '…', color: '#5b6b7f' }
        : { text: '!', color: '#a33a3a' };
  chrome.action.setBadgeBackgroundColor({ color: badge.color }).catch(() => undefined);
  chrome.action.setBadgeText({ text: badge.text }).catch(() => undefined);
}

function ensureClient(): BridgeClient {
  if (!client) client = new BridgeClient(publishStatus);
  return client;
}

export default defineBackground(() => {
  console.log('[Capture Bridge] service worker starting');
  ensureClient();

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') return false;
    switch (message.type) {
      case 'bridge:get-state':
        sendResponse({ ok: true, state: lastStatus });
        return false;
      case 'bridge:reconnect':
        ensureClient().reconnectNow();
        sendResponse({ ok: true });
        return false;
      default:
        return false;
    }
  });

  chrome.action.setBadgeBackgroundColor({ color: '#5b6b7f' }).catch(() => undefined);
  chrome.action.setBadgeText({ text: '…' }).catch(() => undefined);
});
