import type { BridgeStatus } from '../../background/bridge-client';

const dot = document.getElementById('dot')!;
const stateText = document.getElementById('state')!;
const profileText = document.getElementById('profile')!;
const portText = document.getElementById('port')!;
const sessionsText = document.getElementById('sessions')!;
const chromeText = document.getElementById('chrome')!;
const errorText = document.getElementById('error')!;

const LABELS: Record<BridgeStatus['state'], string> = {
  connected: 'Connected',
  connecting: 'Connecting…',
  disconnected: 'Disconnected',
  error: 'Error',
};

function render(status: BridgeStatus | null): void {
  if (!status) {
    stateText.textContent = 'Unavailable';
    return;
  }
  dot.className = `dot ${status.state === 'connected' ? 'connected' : status.state === 'connecting' ? 'connecting' : ''}`;
  stateText.textContent = LABELS[status.state] ?? status.state;
  profileText.textContent = status.profile;
  portText.textContent = status.port > 0 ? String(status.port) : '-';
  sessionsText.textContent = String(status.activeSessions);
  chromeText.textContent = status.chromeVersion ?? '-';
  errorText.textContent = status.lastError ?? '';
}

async function refresh(): Promise<void> {
  try {
    const response = (await chrome.runtime.sendMessage({ type: 'bridge:get-state' })) as
      | { ok: boolean; state?: BridgeStatus }
      | undefined;
    render(response?.state ?? null);
  } catch {
    render(null);
  }
}

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'bridge:state' && message.state) render(message.state as BridgeStatus);
});

void refresh();
setInterval(() => void refresh(), 2000);
