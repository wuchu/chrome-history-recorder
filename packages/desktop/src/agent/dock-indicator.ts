import type { AgentRun } from './types';

export interface DockAdapter {
  setBadge(text: string): void;
  bounce(type: 'critical' | 'informational'): number;
  cancelBounce(id: number): void;
}

export interface DockPresentation {
  badge: string;
  attention: boolean;
  label: string;
}

export function dockPresentation(run: AgentRun | null): DockPresentation {
  if (!run) return { badge: '', attention: false, label: 'idle' };

  switch (run.status) {
    case 'queued':
      return { badge: '…', attention: false, label: 'queued' };
    case 'running': {
      const saved = Math.min(999, Math.max(0, run.savedCount));
      return saved > 0
        ? { badge: String(saved), attention: false, label: `running:${saved}` }
        : { badge: '●', attention: false, label: 'running' };
    }
    case 'paused':
      return { badge: 'Ⅱ', attention: false, label: 'paused' };
    case 'waiting_for_user':
      return { badge: '!', attention: true, label: 'waiting' };
    case 'interrupted':
      return { badge: '!', attention: false, label: 'interrupted' };
    case 'completed':
    case 'failed':
    case 'stopped':
    default:
      return { badge: '', attention: false, label: run.status };
  }
}

/**
 * Mirrors agent progress into the macOS Dock badge so a background run is
 * visible without the app being focused. Waiting-for-user bounces once and the
 * bounce is cancelled when the run leaves that state.
 */
export class AgentDockIndicator {
  private readonly adapter: DockAdapter;
  private badge = '';
  private attention = false;
  private bounceId: number | null = null;
  private disposed = false;

  constructor(adapter: DockAdapter) {
    this.adapter = adapter;
  }

  update(run: AgentRun | null): void {
    if (this.disposed) return;

    const presentation = dockPresentation(run);
    if (presentation.badge !== this.badge) {
      this.adapter.setBadge(presentation.badge);
      this.badge = presentation.badge;
    }

    if (presentation.attention && !this.attention) {
      this.bounceId = this.adapter.bounce('informational');
    } else if (!presentation.attention && this.attention && this.bounceId !== null) {
      this.adapter.cancelBounce(this.bounceId);
      this.bounceId = null;
    }
    this.attention = presentation.attention;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.adapter.setBadge('');
    this.badge = '';
    if (this.bounceId !== null) {
      this.adapter.cancelBounce(this.bounceId);
      this.bounceId = null;
    }
    this.attention = false;
  }
}
