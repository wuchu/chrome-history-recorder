import { describe, expect, it, vi } from 'vitest';
import { createTabTools, type TabToolInfo } from '../src/agent/tools/tab-tools';

const tab: TabToolInfo = {
  id: 'tab-1',
  title: 'Example',
  url: 'https://example.com/',
  active: true,
  owner: 'user',
  loading: false,
  error: null,
  closable: true,
};

function setup() {
  const openTab = vi.fn(async () => ({ ...tab, id: 'tab-2', owner: 'agent' as const }));
  const activateTab = vi.fn(async (id: string) => ({ ...tab, id, active: true }));
  const closeTab = vi.fn(async (id: string) =>
    id === 'tab-user' ? { closed: false, reason: 'user-tab-close-denied' } : { closed: true }
  );
  const tools = createTabTools({
    listTabs: () => [tab, { ...tab, id: 'tab-2', owner: 'agent', active: false }],
    openTab,
    activateTab,
    closeTab,
  });
  const run = (name: string, args: Record<string, unknown>) =>
    tools.handlers[name]!(args, {
      runId: 'run-1',
      signal: new AbortController().signal,
    } as never);
  return { tools, run, openTab, activateTab, closeTab };
}

describe('tab tools', () => {
  it('exposes navigation-scope tab tools', () => {
    expect(setup().tools.manifests.map((tool) => tool.name)).toEqual([
      'tabs_list',
      'tabs_open',
      'tabs_activate',
      'tabs_close',
    ]);
  });

  it('lists tabs and opens/activates them', async () => {
    const { run, openTab, activateTab } = setup();
    const listed = await run('tabs_list', {});
    expect(listed.content[0]).toMatchObject({ type: 'text' });
    expect((listed.content[0] as { text: string }).text).toContain('owner=user');

    const opened = await run('tabs_open', { url: 'https://example.com/new' });
    expect(openTab).toHaveBeenCalledWith('https://example.com/new');
    expect((opened.content[0] as { text: string }).text).toContain('tab-2');

    const activated = await run('tabs_activate', { tabId: 'tab-1' });
    expect(activateTab).toHaveBeenCalledWith('tab-1');
    expect((activated.content[0] as { text: string }).text).toContain('Activated');
  });

  it('returns a tool error when a user tab close is denied', async () => {
    const { run } = setup();
    await expect(run('tabs_close', { tabId: 'tab-user' })).rejects.toThrow(/user-tab-close-denied/);
    await expect(run('tabs_close', { tabId: 'tab-agent' })).resolves.toBeTruthy();
  });

  it('requires tab arguments', async () => {
    const { run } = setup();
    await expect(run('tabs_open', {})).rejects.toThrow(/url is required/);
    await expect(run('tabs_activate', {})).rejects.toThrow(/tabId is required/);
  });
});
