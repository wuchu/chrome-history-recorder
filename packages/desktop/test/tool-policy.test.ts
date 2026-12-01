import { describe, expect, it } from 'vitest';
import {
  AgentPolicy,
  READ_ONLY_AGENT_TOOL_NAMES,
  type AgentPolicySettings,
} from '../src/agent/policy';
import { DEFAULT_PI_TOOLS } from '../src/agent/pi/tools';
import { createBrowserTools, READ_ONLY_BROWSER_TOOL_NAMES } from '../src/agent/tools/browser-tools';
import { createMediaTools } from '../src/agent/tools/media-tools';
import { createTabTools } from '../src/agent/tools/tab-tools';

const SETTINGS: AgentPolicySettings = {
  allowedDomains: [],
  excludedDomains: [],
  minDomainIntervalMs: 0,
};

function toolNames(): Set<string> {
  const browser = createBrowserTools({ getPage: () => null });
  const media = createMediaTools({
    getPage: () => null,
    saveCandidates: async () => ({ saved: 0, duplicate: 0, failed: 0, skipped: 0 }),
  });
  const tabs = createTabTools({
    listTabs: () => [],
    openTab: async () => {
      throw new Error('unused');
    },
    activateTab: async () => {
      throw new Error('unused');
    },
    closeTab: async () => ({ closed: false }),
  });
  return new Set(
    [...DEFAULT_PI_TOOLS, ...browser.manifests, ...tabs.manifests, ...media.manifests].map(
      (tool) => tool.name
    )
  );
}

describe('read-only tool policy coverage', () => {
  it('allows exactly the registered agent tools', () => {
    const policy = new AgentPolicy(SETTINGS);
    const registered = toolNames();

    expect(registered).toEqual(new Set(READ_ONLY_AGENT_TOOL_NAMES));
    for (const name of registered) {
      expect(policy.isToolAllowed(name), name).toBe(true);
      expect(() => policy.assertToolAllowed(name)).not.toThrow();
    }

    const browser = createBrowserTools({ getPage: () => null }).manifests.map((tool) => tool.name);
    expect(new Set(browser)).toEqual(READ_ONLY_BROWSER_TOOL_NAMES);
  });

  it('rejects state-changing or unknown tool names', () => {
    const policy = new AgentPolicy(SETTINGS);
    for (const name of [
      'click',
      'type',
      'submit',
      'delete_file',
      'evaluate',
      'bash',
      'write',
      'purchase',
    ]) {
      expect(policy.isToolAllowed(name), name).toBe(false);
      expect(() => policy.assertToolAllowed(name), name).toThrow(/read-only policy/);
    }
  });
});
