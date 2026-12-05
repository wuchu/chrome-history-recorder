import { normalizeNavigationUrl, type SearchEngineId } from '../ipc/contract';
import { searchTemplateFor } from './search-engines';

export type OmniboxTarget =
  | { kind: 'url'; url: string; disposition: 'current' | 'newTab' }
  | { kind: 'search'; url: string; query: string; disposition: 'current' | 'newTab' }
  | { kind: 'start'; disposition: 'current' | 'newTab' }
  | { kind: 'invalid'; reason: 'empty' | 'blocked-scheme' };

export interface ResolveOmniboxOptions {
  searchEngine?: SearchEngineId;
  searchTemplate?: string;
  forceUrl?: boolean;
  newTab?: boolean;
}

export function resolveOmniboxInput(
  raw: string,
  options: ResolveOmniboxOptions = {}
): OmniboxTarget {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { kind: 'invalid', reason: 'empty' };

  const disposition = options.newTab ? 'newTab' : 'current';
  if (/^about:blank\/?$/i.test(trimmed)) return { kind: 'start', disposition };
  const authorityScheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(trimmed);
  const anyScheme = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed);
  const hostPort = /^([a-z0-9.-]+|\[[0-9a-f:.]+\]):\d+(?:[/?#].*)?$/i.test(trimmed);

  if (authorityScheme) {
    const scheme = authorityScheme[1]!.toLowerCase();
    if (scheme !== 'http' && scheme !== 'https')
      return { kind: 'invalid', reason: 'blocked-scheme' };
    return urlTarget(trimmed, disposition);
  }

  if (anyScheme && !hostPort) {
    return { kind: 'invalid', reason: 'blocked-scheme' };
  }

  if (/\s/.test(trimmed)) {
    return searchTarget(trimmed, options, disposition);
  }

  const authority = trimmed.split(/[/?#]/, 1)[0] ?? '';
  if (isLocalHostname(hostnameOf(authority))) {
    return urlTarget(`http://${trimmed}`, disposition);
  }

  if (options.forceUrl) {
    return urlTarget(`https://${withDotCom(trimmed)}`, disposition);
  }

  if (looksLikeHostname(trimmed)) {
    return urlTarget(`https://${trimmed}`, disposition);
  }

  return searchTarget(trimmed, options, disposition);
}

export function searchTargetFor(
  query: string,
  engine: SearchEngineId,
  template: string,
  newTab = false
): OmniboxTarget {
  const disposition = newTab ? 'newTab' : 'current';
  return searchTarget(
    query.trim(),
    { searchEngine: engine, searchTemplate: template },
    disposition
  );
}

function urlTarget(raw: string, disposition: 'current' | 'newTab'): OmniboxTarget {
  const url = normalizeNavigationUrl(raw);
  if (!url) return { kind: 'invalid', reason: 'blocked-scheme' };
  return { kind: 'url', url, disposition };
}

function searchTarget(
  query: string,
  options: ResolveOmniboxOptions,
  disposition: 'current' | 'newTab'
): OmniboxTarget {
  const engine = options.searchEngine ?? 'google';
  const template =
    options.searchTemplate && isValidSearchTemplate(options.searchTemplate)
      ? options.searchTemplate
      : searchTemplateFor(engine);
  const target = template.replace('{query}', encodeURIComponent(query));
  const url = normalizeNavigationUrl(target);
  if (!url) return { kind: 'invalid', reason: 'blocked-scheme' };
  return { kind: 'search', url, query, disposition };
}

export function isValidSearchTemplate(template: unknown): template is string {
  return (
    typeof template === 'string' &&
    /^https:\/\//i.test(template) &&
    template.includes('{query}') &&
    !/\s/.test(template)
  );
}

export function isHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export function hostOf(raw: string): string {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.host.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

/** The compact form shown in the address field and suggestion subtitles. */
export function friendlyUrl(raw: string): string {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return raw;
    const host = url.host.replace(/^www\./i, '');
    const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '');
    return `${host}${path}${url.search}${url.hash}`;
  } catch {
    return raw;
  }
}

function hostnameOf(authority: string): string {
  if (authority.startsWith('[')) {
    const end = authority.indexOf(']');
    return end >= 0 ? authority.slice(1, end) : authority;
  }
  return authority.replace(/:\d+$/, '');
}

function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (!host) return false;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    return host.split('.').every((part) => Number(part) <= 255);
  }
  return host.includes(':') && /^[0-9a-f:]+$/i.test(host);
}

function looksLikeHostname(raw: string): boolean {
  try {
    const url = new URL(`https://${raw}`);
    return url.hostname.includes('.');
  } catch {
    return false;
  }
}

function withDotCom(raw: string): string {
  const splitIndex = raw.search(/[/?#]/);
  const head = splitIndex === -1 ? raw : raw.slice(0, splitIndex);
  const tail = splitIndex === -1 ? '' : raw.slice(splitIndex);
  const host = head.replace(/:\d+$/, '');
  return host.includes('.') ? `${head}${tail}` : `${head}.com${tail}`;
}
