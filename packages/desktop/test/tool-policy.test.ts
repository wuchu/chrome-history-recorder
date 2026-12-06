import { describe, expect, it } from 'vitest';
import {
  AgentPolicy,
  READ_ONLY_AGENT_TOOL_NAMES,
  type AgentPolicySettings,
} from '../src/agent/policy';
import { PRESET_TOOL_NAMES } from '../src/agent/tools/catalog';
import { createBrowserTools, READ_ONLY_BROWSER_TOOL_NAMES } from '../src/agent/tools/browser-tools';

const SETTINGS: AgentPolicySettings = {
  allowedDomains: [],
  excludedDomains: [],
  minDomainIntervalMs: 0,
};

describe('tool policy coverage', () => {
  it('keeps the default surface read-only', () => {
    const policy = new AgentPolicy(SETTINGS);
    for (const name of READ_ONLY_AGENT_TOOL_NAMES) {
      expect(policy.isToolAllowed(name), name).toBe(true);
    }
    for (const name of ['rename_media', 'tag_media', 'star_media', 'note_media']) {
      expect(policy.isToolAllowed(name), name).toBe(false);
    }
    const browser = createBrowserTools({ getPage: () => null }).manifests.map((tool) => tool.name);
    expect(new Set(browser)).toEqual(READ_ONLY_BROWSER_TOOL_NAMES);
  });

  it('admits the preset surface and rejects disabled tools', () => {
    const policy = new AgentPolicy(SETTINGS);
    policy.setToolSurface(PRESET_TOOL_NAMES, (name) => name !== 'write_file');
    expect(() => policy.assertToolAllowed('rename_media')).not.toThrow();
    expect(() => policy.assertToolAllowed('write_file')).toThrow(/disabled/);
  });

  it('rejects state-changing or unknown tool names', () => {
    const policy = new AgentPolicy(SETTINGS);
    policy.setToolSurface(PRESET_TOOL_NAMES);
    for (const name of [
      'click',
      'type',
      'submit',
      'delete_file',
      'evaluate',
      'bash',
      'write',
      'purchase',
      'cdp.send',
      'page.eval',
      'body.open',
    ]) {
      expect(policy.isToolAllowed(name), name).toBe(false);
      expect(() => policy.assertToolAllowed(name), name).toThrow(/registered tool policy/);
    }
  });
});
