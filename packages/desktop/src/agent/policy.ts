import fs from 'node:fs';
import path from 'node:path';
import { normalizeNavigationUrl } from '../ipc/contract';

export interface AgentPolicySettings {
  allowedDomains: string[];
  excludedDomains: string[];
  minDomainIntervalMs: number;
}

export interface NavigationCheck {
  url: string;
  domain: string;
}

export interface BrowserPolicy {
  assertNavigation(raw: string): NavigationCheck;
  pace(domain: string | null, signal?: AbortSignal): Promise<void>;
  isMediaUrlAllowed?(raw: string): boolean;
}

export const DEFAULT_AGENT_POLICY_SETTINGS: AgentPolicySettings = {
  allowedDomains: [],
  excludedDomains: [],
  minDomainIntervalMs: 1000,
};

export const READ_ONLY_AGENT_TOOL_NAMES = new Set([
  'report_step',
  'navigate',
  'scroll',
  'wait',
  'observe',
  'browser_back',
  'browser_forward',
  'browser_reload',
  'tabs_list',
  'tabs_open',
  'tabs_activate',
  'tabs_close',
  'chrome_tabs_list',
  'chrome_tab_activate',
  'list_candidates',
  'save_candidates',
  'search_library',
  // Automation-only pipeline tool; writes media metadata through processMedia.
  'process_media',
  'list_dir',
  'read_file',
]);

const STATE_CHANGING_SEGMENTS = new Set([
  'logout',
  'signout',
  'sign-out',
  'delete',
  'remove',
  'unsubscribe',
]);

const MAX_DOMAINS = 200;
const MAX_DOMAIN_LENGTH = 253;
const MAX_INTERVAL_MS = 60_000;

export class AgentPolicyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AgentPolicyError';
  }
}

export class AgentPolicyConfigError extends AgentPolicyError {
  constructor(message: string) {
    super(message);
    this.name = 'AgentPolicyConfigError';
  }
}

function normalizeDomainEntry(raw: unknown): string {
  if (typeof raw !== 'string') throw new AgentPolicyConfigError('domain entries must be strings');
  let value = raw.trim().toLowerCase();
  if (value.startsWith('*.')) value = value.slice(2);
  value = value.replace(/^www\./, '').replace(/\.$/, '');
  if (!value || value.length > MAX_DOMAIN_LENGTH) {
    throw new AgentPolicyConfigError(`invalid domain: ${String(raw)}`);
  }
  if (value.startsWith('[')) {
    if (!/^\[[0-9a-f:.]+\]$/.test(value)) {
      throw new AgentPolicyConfigError(`invalid IPv6 domain: ${value}`);
    }
    return value;
  }
  if (!/^[a-z0-9.-]+$/.test(value) || value.includes('..')) {
    throw new AgentPolicyConfigError(`invalid domain: ${value}`);
  }
  const labels = value.split('.');
  if (
    labels.some(
      (label) => !label || label.length > 63 || label.startsWith('-') || label.endsWith('-')
    )
  ) {
    throw new AgentPolicyConfigError(`invalid domain label: ${value}`);
  }
  return value;
}

function normalizeDomainList(raw: unknown, field: string): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new AgentPolicyConfigError(`${field} must be an array`);
  const domains = raw.map(normalizeDomainEntry);
  const unique = [...new Set(domains)];
  if (unique.length > MAX_DOMAINS) {
    throw new AgentPolicyConfigError(`${field} has too many entries`);
  }
  return unique;
}

function normalizeInterval(raw: unknown): number {
  if (raw === undefined || raw === null) return DEFAULT_AGENT_POLICY_SETTINGS.minDomainIntervalMs;
  if (!Number.isInteger(raw) || (raw as number) < 0 || (raw as number) > MAX_INTERVAL_MS) {
    throw new AgentPolicyConfigError(
      `minDomainIntervalMs must be an integer between 0 and ${MAX_INTERVAL_MS}`
    );
  }
  return raw as number;
}

export function normalizeAgentPolicySettings(raw: unknown): AgentPolicySettings {
  if (raw === undefined || raw === null) return { ...DEFAULT_AGENT_POLICY_SETTINGS };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AgentPolicyConfigError('agent policy must be an object');
  }
  const record = raw as Record<string, unknown>;
  return {
    allowedDomains: normalizeDomainList(record.allowedDomains, 'allowedDomains'),
    excludedDomains: normalizeDomainList(record.excludedDomains, 'excludedDomains'),
    minDomainIntervalMs: normalizeInterval(record.minDomainIntervalMs),
  };
}

export function domainFromUrl(raw: string): string | null {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return host.replace(/^www\./, '').replace(/\.$/, '');
  } catch {
    return null;
  }
}

function domainMatches(host: string, entry: string): boolean {
  return host === entry || host.endsWith(`.${entry}`);
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(new Error('Run paused or stopped'));
  return new Promise((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new Error('Run paused or stopped'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface AgentPolicyOptions {
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/**
 * Read-only policy shared by browser/media tools and the Pi host guard:
 * navigation allow/deny lists, state-changing path blocking, a read-only tool
 * allowlist, and per-domain pacing.
 */
export class AgentPolicy implements BrowserPolicy {
  private settings: AgentPolicySettings;
  private allowedToolNames: ReadonlySet<string> = READ_ONLY_AGENT_TOOL_NAMES;
  private toolEnabled: ((name: string) => boolean) | null = null;
  private readonly now: () => number;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly lastByDomain = new Map<string, number>();

  constructor(settings: AgentPolicySettings, options: AgentPolicyOptions = {}) {
    this.settings = normalizeAgentPolicySettings(settings);
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? defaultSleep;
  }

  getSettings(): AgentPolicySettings {
    return {
      allowedDomains: [...this.settings.allowedDomains],
      excludedDomains: [...this.settings.excludedDomains],
      minDomainIntervalMs: this.settings.minDomainIntervalMs,
    };
  }

  update(settings: AgentPolicySettings): void {
    this.settings = normalizeAgentPolicySettings(settings);
    this.lastByDomain.clear();
  }

  assertNavigation(raw: string): NavigationCheck {
    const normalized = normalizeNavigationUrl(raw);
    if (!normalized) throw new AgentPolicyError('Only http(s) URLs can be opened');

    const url = new URL(normalized);
    if (url.username || url.password) {
      throw new AgentPolicyError('URLs with embedded credentials are not allowed');
    }

    const domain = domainFromUrl(normalized);
    if (!domain) throw new AgentPolicyError('URL has no hostname');

    if (this.settings.excludedDomains.some((entry) => domainMatches(domain, entry))) {
      throw new AgentPolicyError(`Domain ${domain} is excluded by policy`);
    }
    if (
      this.settings.allowedDomains.length > 0 &&
      !this.settings.allowedDomains.some((entry) => domainMatches(domain, entry))
    ) {
      throw new AgentPolicyError(`Domain ${domain} is not in the allowed domain list`);
    }

    const segments = url.pathname
      .split('/')
      .map((segment) => segment.toLowerCase())
      .filter(Boolean);
    if (segments.some((segment) => STATE_CHANGING_SEGMENTS.has(segment))) {
      throw new AgentPolicyError('Navigation to a state-changing path is not allowed');
    }

    return { url: normalized, domain };
  }

  /**
   * Replace the registered tool surface admitted by the guard. The default is
   * the read-only set so standalone policy instances stay conservative.
   */
  setToolSurface(allowed: ReadonlySet<string>, isEnabled?: (name: string) => boolean): void {
    this.allowedToolNames = allowed;
    this.toolEnabled = isEnabled ?? null;
  }

  isToolAllowed(toolName: string): boolean {
    return this.allowedToolNames.has(toolName);
  }

  /**
   * Media candidates may come from third-party hosts embedded in the page.
   * data:/blob: stay page-local; http(s) URLs must pass the domain policy.
   */
  isMediaUrlAllowed(raw: string): boolean {
    if (!raw || raw === 'data:[omitted]') return false;
    if (raw.startsWith('data:') || raw.startsWith('blob:')) return true;

    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return false;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    if (url.username || url.password) return false;

    const domain = domainFromUrl(raw);
    if (!domain) return false;
    if (this.settings.excludedDomains.some((entry) => domainMatches(domain, entry))) {
      return false;
    }
    if (
      this.settings.allowedDomains.length > 0 &&
      !this.settings.allowedDomains.some((entry) => domainMatches(domain, entry))
    ) {
      return false;
    }
    return true;
  }

  assertToolAllowed(toolName: string): void {
    if (!this.isToolAllowed(toolName)) {
      throw new AgentPolicyError(`Tool ${toolName} is not allowed by the registered tool policy`);
    }
    if (this.toolEnabled && !this.toolEnabled(toolName)) {
      throw new AgentPolicyError(`Tool ${toolName} is disabled in the tool catalog`);
    }
  }

  async pace(domain: string | null, signal?: AbortSignal): Promise<void> {
    if (!domain) return;
    const normalized = domain
      .trim()
      .toLowerCase()
      .replace(/^www\./, '')
      .replace(/\.$/, '');
    if (!normalized) return;

    const min = this.settings.minDomainIntervalMs;
    if (min <= 0) return;

    const last = this.lastByDomain.get(normalized);
    if (last !== undefined) {
      const wait = last + min - this.now();
      if (wait > 0) await this.sleep(wait, signal);
    }
    this.lastByDomain.set(normalized, this.now());
  }
}

export interface AgentPolicyStoreOptions {
  policyPath: string;
}

export class AgentPolicyStore {
  private readonly policyPath: string;

  constructor(options: AgentPolicyStoreOptions) {
    this.policyPath = options.policyPath;
  }

  defaultSettings(): AgentPolicySettings {
    return { ...DEFAULT_AGENT_POLICY_SETTINGS };
  }

  load(): AgentPolicySettings {
    if (!fs.existsSync(this.policyPath)) return this.defaultSettings();
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(this.policyPath, 'utf8'));
    } catch (error) {
      throw new AgentPolicyConfigError(`failed to read agent policy: ${String(error)}`);
    }
    return normalizeAgentPolicySettings(parsed);
  }

  ensureDefault(): AgentPolicySettings {
    if (fs.existsSync(this.policyPath)) return this.load();
    return this.save(this.defaultSettings());
  }

  save(settings: AgentPolicySettings): AgentPolicySettings {
    const normalized = normalizeAgentPolicySettings(settings);
    const dir = path.dirname(this.policyPath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tempPath = `${this.policyPath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify({ version: 1, ...normalized }, null, 2), {
      mode: 0o600,
    });
    fs.renameSync(tempPath, this.policyPath);
    try {
      fs.chmodSync(this.policyPath, 0o600);
    } catch {
      // Best effort.
    }
    return normalized;
  }
}
