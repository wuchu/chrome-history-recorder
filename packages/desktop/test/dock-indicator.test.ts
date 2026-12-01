import { describe, expect, it } from 'vitest';
import {
  AgentDockIndicator,
  dockPresentation,
  type DockAdapter,
} from '../src/agent/dock-indicator';
import type { AgentRun } from '../src/agent/types';

function run(status: AgentRun['status'], savedCount = 0): AgentRun {
  return { id: 'run-1', status, savedCount } as AgentRun;
}

class FakeDock implements DockAdapter {
  badges: string[] = [];
  bounces: string[] = [];
  cancels: number[] = [];

  setBadge(text: string): void {
    this.badges.push(text);
  }

  bounce(type: 'critical' | 'informational'): number {
    this.bounces.push(type);
    return 7;
  }

  cancelBounce(id: number): void {
    this.cancels.push(id);
  }
}

describe('dockPresentation', () => {
  it('maps run states to dock badges', () => {
    expect(dockPresentation(null)).toEqual({ badge: '', attention: false, label: 'idle' });
    expect(dockPresentation(run('queued'))).toMatchObject({ badge: '…' });
    expect(dockPresentation(run('running', 0))).toMatchObject({
      badge: '●',
      attention: false,
      label: 'running',
    });
    expect(dockPresentation(run('running', 3))).toMatchObject({
      badge: '3',
      label: 'running:3',
    });
    expect(dockPresentation(run('paused'))).toMatchObject({ badge: 'Ⅱ', attention: false });
    expect(dockPresentation(run('waiting_for_user'))).toMatchObject({
      badge: '!',
      attention: true,
    });
    expect(dockPresentation(run('interrupted'))).toMatchObject({
      badge: '!',
      attention: false,
    });
    expect(dockPresentation(run('completed'))).toMatchObject({ badge: '' });
    expect(dockPresentation(run('failed'))).toMatchObject({ badge: '' });
    expect(dockPresentation(run('stopped'))).toMatchObject({ badge: '' });
  });
});

describe('AgentDockIndicator', () => {
  it('updates the badge only on change', () => {
    const dock = new FakeDock();
    const indicator = new AgentDockIndicator(dock);

    indicator.update(run('running', 0));
    indicator.update(run('running', 0));
    indicator.update(run('running', 3));
    indicator.update(run('paused'));
    indicator.update(null);

    expect(dock.badges).toEqual(['●', '3', 'Ⅱ', '']);
    expect(dock.bounces).toEqual([]);
  });

  it('bounces once for waiting-for-user and cancels on resume/stop', () => {
    const dock = new FakeDock();
    const indicator = new AgentDockIndicator(dock);

    indicator.update(run('running'));
    indicator.update(run('waiting_for_user'));
    indicator.update(run('waiting_for_user'));
    expect(dock.bounces).toEqual(['informational']);
    expect(dock.cancels).toEqual([]);

    indicator.update(run('running'));
    expect(dock.cancels).toEqual([7]);

    indicator.update(run('waiting_for_user'));
    indicator.update(run('stopped'));
    expect(dock.bounces).toEqual(['informational', 'informational']);
    expect(dock.cancels).toEqual([7, 7]);
  });

  it('clears the badge and bounce on dispose and ignores later updates', () => {
    const dock = new FakeDock();
    const indicator = new AgentDockIndicator(dock);

    indicator.update(run('waiting_for_user'));
    indicator.dispose();
    indicator.update(run('running', 2));

    expect(dock.badges).toEqual(['!', '']);
    expect(dock.cancels).toEqual([7]);
  });
});
