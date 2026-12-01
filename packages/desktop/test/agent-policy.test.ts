import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AgentPolicy,
  AgentPolicyConfigError,
  AgentPolicyError,
  AgentPolicyStore,
  DEFAULT_AGENT_POLICY_SETTINGS,
  READ_ONLY_AGENT_TOOL_NAMES,
  domainFromUrl,
  type AgentPolicySettings,
} from '../src/agent/policy';

const tempDirs: string[] = [];

function tempPolicyPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-policy-'));
  tempDirs.push(dir);
  return path.join(dir, 'agent-policy.json');
}

function settings(overrides: Partial<AgentPolicySettings> = {}): AgentPolicySettings {
  return {
    allowedDomains: [],
    excludedDomains: [],
    minDomainIntervalMs: 1000,
    ...overrides,
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('AgentPolicyStore', () => {
  it('creates defaults with private permissions', () => {
    const policyPath = tempPolicyPath();
    const store = new AgentPolicyStore({ policyPath });

    expect(store.defaultSettings()).toEqual(DEFAULT_AGENT_POLICY_SETTINGS);
    const saved = store.ensureDefault();
    expect(saved).toEqual(DEFAULT_AGENT_POLICY_SETTINGS);
    expect(store.load()).toEqual(DEFAULT_AGENT_POLICY_SETTINGS);
    expect(fs.statSync(policyPath).mode & 0o777).toBe(0o600);
  });

  it('round-trips domains and rejects invalid settings', () => {
    const store = new AgentPolicyStore({ policyPath: tempPolicyPath() });
    const saved = store.save(
      settings({
        allowedDomains: ['example.com', '*.sub.example.com', 'www.other.com'],
        excludedDomains: ['ads.example.com'],
        minDomainIntervalMs: 2500,
      })
    );
    expect(saved.allowedDomains).toEqual(['example.com', 'sub.example.com', 'other.com']);
    expect(store.load()).toEqual(saved);

    expect(() => store.save(settings({ allowedDomains: ['https://example.com'] }))).toThrow(
      AgentPolicyConfigError
    );
    expect(() => store.save(settings({ minDomainIntervalMs: -1 }))).toThrow(AgentPolicyConfigError);
    expect(() => store.save(settings({ excludedDomains: ['bad..example.com'] }))).toThrow(
      AgentPolicyConfigError
    );
  });
});

describe('AgentPolicy navigation', () => {
  it('enforces allowed and excluded domains', () => {
    const policy = new AgentPolicy(settings({ allowedDomains: ['example.com'] }));
    expect(policy.assertNavigation('example.com/a')).toEqual({
      url: 'https://example.com/a',
      domain: 'example.com',
    });
    expect(policy.assertNavigation('https://sub.example.com/x').domain).toBe('sub.example.com');
    expect(policy.assertNavigation('https://www.example.com/').domain).toBe('example.com');

    expect(() => policy.assertNavigation('https://other.com/')).toThrow(/not in the allowed/);

    const excluded = new AgentPolicy(settings({ excludedDomains: ['example.com'] }));
    expect(() => excluded.assertNavigation('https://www.example.com/')).toThrow(/excluded/);
    expect(excluded.assertNavigation('https://other.com/').domain).toBe('other.com');
  });

  it('rejects unsafe schemes, credentials, and state-changing paths', () => {
    const policy = new AgentPolicy(settings());
    expect(() => policy.assertNavigation('javascript:alert(1)')).toThrow(/http/);
    expect(() => policy.assertNavigation('file:///etc/passwd')).toThrow(/http/);
    expect(() => policy.assertNavigation('https://user:pass@example.com/')).toThrow(/credentials/);
    expect(() => policy.assertNavigation('https://example.com/logout')).toThrow(/state-changing/);
    expect(() => policy.assertNavigation('https://example.com/account/delete')).toThrow(
      /state-changing/
    );
    expect(policy.assertNavigation('https://example.com/articles').domain).toBe('example.com');
  });

  it('exposes the read-only tool allowlist', () => {
    const policy = new AgentPolicy(settings());
    expect(policy.isToolAllowed('navigate')).toBe(true);
    expect(policy.isToolAllowed('save_candidates')).toBe(true);
    expect(policy.isToolAllowed('click')).toBe(false);
    expect(policy.isToolAllowed('type')).toBe(false);
    expect(policy.isToolAllowed('eval')).toBe(false);
    expect(READ_ONLY_AGENT_TOOL_NAMES.has('observe')).toBe(true);
    expect(() => policy.assertToolAllowed('submit')).toThrow(AgentPolicyError);
  });

  it('applies domain policy to media URLs', () => {
    const policy = new AgentPolicy(settings({ allowedDomains: ['example.com'] }));
    expect(policy.isMediaUrlAllowed('https://example.com/a.jpg')).toBe(true);
    expect(policy.isMediaUrlAllowed('https://cdn.example.com/a.jpg')).toBe(true);
    expect(policy.isMediaUrlAllowed('https://other.com/a.jpg')).toBe(false);
    expect(policy.isMediaUrlAllowed('data:image/png;base64,abc')).toBe(true);
    expect(policy.isMediaUrlAllowed('blob:https://example.com/abc')).toBe(true);
    expect(policy.isMediaUrlAllowed('data:[omitted]')).toBe(false);
    expect(policy.isMediaUrlAllowed('javascript:alert(1)')).toBe(false);
    expect(policy.isMediaUrlAllowed('https://user:pass@example.com/a.jpg')).toBe(false);

    const excluded = new AgentPolicy(settings({ excludedDomains: ['example.com'] }));
    expect(excluded.isMediaUrlAllowed('https://www.example.com/a.jpg')).toBe(false);
    expect(excluded.isMediaUrlAllowed('https://other.com/a.jpg')).toBe(true);
  });
});

describe('AgentPolicy pacing', () => {
  it('paces each domain independently', async () => {
    let now = 0;
    const sleeps: number[] = [];
    const policy = new AgentPolicy(settings(), {
      now: () => now,
      sleep: async (ms) => {
        sleeps.push(ms);
        now += ms;
      },
    });

    await policy.pace('example.com');
    expect(sleeps).toEqual([]);

    now = 200;
    await policy.pace('example.com');
    expect(sleeps).toEqual([800]);

    await policy.pace('other.com');
    expect(sleeps).toEqual([800]);

    await policy.pace('www.example.com');
    expect(sleeps).toEqual([800, 1000]);

    await policy.pace(null);
    expect(sleeps).toEqual([800, 1000]);
  });

  it('honors abort signals', async () => {
    let now = 0;
    const policy = new AgentPolicy(settings(), {
      now: () => now,
      sleep: async (ms, signal) => {
        if (signal?.aborted) throw new Error('Run paused or stopped');
        now += ms;
      },
    });
    await policy.pace('example.com');

    now = 100;
    const controller = new AbortController();
    controller.abort();
    await expect(policy.pace('example.com', controller.signal)).rejects.toThrow(/paused|stopped/);
  });

  it('clears pacing state when settings change', async () => {
    let now = 0;
    const sleeps: number[] = [];
    const policy = new AgentPolicy(settings(), {
      now: () => now,
      sleep: async (ms) => {
        sleeps.push(ms);
        now += ms;
      },
    });
    await policy.pace('example.com');
    now = 5000;
    policy.update(settings({ minDomainIntervalMs: 500 }));
    await policy.pace('example.com');
    expect(sleeps).toEqual([]);
  });
});

describe('domainFromUrl', () => {
  it('normalizes hostnames', () => {
    expect(domainFromUrl('https://www.Example.com:8443/a')).toBe('example.com');
    expect(domainFromUrl('https://example.com./a')).toBe('example.com');
    expect(domainFromUrl('not-a-url')).toBeNull();
  });
});
