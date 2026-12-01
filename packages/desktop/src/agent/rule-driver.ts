import type { OneShotSaveResult } from '../capture/one-shot';
import type { MediaCandidate } from '../capture/types';
import type { AgentRunManager, AgentRunDriver } from './run-manager';
import type { MediaPage } from './tools/media-tools';
import type { AgentRun } from './types';

export interface RuleBasedAgentDriverOptions {
  manager: AgentRunManager;
  getPage: () => MediaPage | null;
  saveCandidates: (candidates: MediaCandidate[]) => Promise<OneShotSaveResult>;
  navigate?: (url: string) => Promise<void>;
  isCandidateAllowed?: (candidate: MediaCandidate) => boolean;
  isPageAllowed?: (url: string) => boolean;
  maxCandidates?: number;
}

export interface RankedCandidate {
  candidate: MediaCandidate;
  score: number;
  reason: 'keyword-match' | 'largest-media';
}

function tokenize(goal: string): string[] {
  const matches = goal.toLowerCase().match(/[a-z0-9]{3,}|[一-鿿]{2,}/gu);
  return Array.from(new Set(matches ?? []));
}

function candidateArea(candidate: MediaCandidate): number {
  return (candidate.width ?? 0) * (candidate.height ?? 0);
}

function isFetchable(candidate: MediaCandidate): boolean {
  return Boolean(candidate.url) && !candidate.url.startsWith('data:[omitted]');
}

/**
 * Rank candidates for the no-model fallback. Keyword matches in the label/URL
 * win; otherwise the largest media is preferred.
 */
export function rankRuleCandidates(candidates: MediaCandidate[], goal: string): RankedCandidate[] {
  const tokens = tokenize(goal);
  const scored = candidates.map((candidate) => {
    const text =
      `${candidate.label ?? ''} ${candidate.url} ${candidate.posterUrl ?? ''} ${candidate.kind}`.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (text.includes(token)) score += 1;
    }
    return {
      candidate,
      score,
      reason: score > 0 ? 'keyword-match' : 'largest-media',
    } as RankedCandidate;
  });

  const matches = scored.filter((item) => item.score > 0);
  const pool = matches.length > 0 ? matches : scored;
  pool.sort((a, b) => b.score - a.score || candidateArea(b.candidate) - candidateArea(a.candidate));
  return pool;
}

function dedupeCandidates(candidates: MediaCandidate[]): MediaCandidate[] {
  const seen = new Set<string>();
  const output: MediaCandidate[] = [];
  for (const candidate of candidates) {
    if (!candidate.id || seen.has(candidate.id)) continue;
    seen.add(candidate.id);
    output.push(candidate);
  }
  return output;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Deterministic degraded mode used when no model/provider is available. It
 * captures media already present on the agent page; it does not browse.
 */
export class RuleBasedAgentDriver implements AgentRunDriver {
  private readonly manager: AgentRunManager;
  private readonly getPage: () => MediaPage | null;
  private readonly saveCandidates: (candidates: MediaCandidate[]) => Promise<OneShotSaveResult>;
  private readonly navigate?: (url: string) => Promise<void>;
  private readonly isCandidateAllowed?: (candidate: MediaCandidate) => boolean;
  private readonly isPageAllowed?: (url: string) => boolean;
  private readonly maxCandidates: number;

  constructor(options: RuleBasedAgentDriverOptions) {
    this.manager = options.manager;
    this.getPage = options.getPage;
    this.saveCandidates = options.saveCandidates;
    this.navigate = options.navigate;
    this.isCandidateAllowed = options.isCandidateAllowed;
    this.isPageAllowed = options.isPageAllowed;
    this.maxCandidates = Math.min(20, Math.max(1, options.maxCandidates ?? 5));
  }

  async start(run: AgentRun): Promise<void> {
    await this.execute(run);
  }

  async resume(run: AgentRun): Promise<void> {
    await this.execute(run);
  }

  pause(): void {
    // The rule pass is short and deterministic; there is no model stream to stop.
  }

  stop(): void {
    // The rule pass is short and deterministic; there is no model stream to stop.
  }

  takeover(): void {
    // The rule pass has no page actions to hand over.
  }

  private async execute(run: AgentRun): Promise<void> {
    try {
      if (run.targetUrl && this.navigate) {
        await this.navigate(run.targetUrl);
        await this.manager.recordStep({
          runId: run.id,
          kind: 'navigate',
          title: `Rule fallback opened ${run.targetUrl}`,
          status: 'completed',
          reason: 'rule-based fallback',
        });
      }

      const page = this.getPage();
      if (!page) throw new Error('No agent page is available');
      if (this.isPageAllowed && !this.isPageAllowed(page.getUrl())) {
        throw new Error('Current page is blocked by domain policy');
      }

      const [imageScan, videos] = await Promise.all([
        page.scanImageCandidates(),
        page.scanVideoCandidates(),
      ]);
      const candidates = dedupeCandidates([...imageScan.candidates, ...videos])
        .filter(isFetchable)
        .filter((candidate) => this.isCandidateAllowed?.(candidate) ?? true);
      const ranked = rankRuleCandidates(candidates, run.goal);
      const selected = ranked.slice(0, this.maxCandidates);

      await this.manager.recordStep({
        runId: run.id,
        kind: 'observe',
        title: `Rule fallback found ${candidates.length} candidates`,
        status: 'completed',
        reason: selected.some((item) => item.reason === 'keyword-match')
          ? 'rule: keyword match'
          : 'rule: largest media',
        payload: {
          candidateCount: candidates.length,
          selected: selected.map((item) => ({ id: item.candidate.id, reason: item.reason })),
        },
      });

      if (selected.length === 0) {
        this.manager.complete(run.id, 'rule-fallback: no candidates');
        return;
      }

      const result = await this.saveCandidates(selected.map((item) => item.candidate));
      await this.manager.recordStep({
        runId: run.id,
        kind: 'capture',
        title: `Rule fallback saved ${result.saved} candidates`,
        status: 'completed',
        decision: 'save',
        confidence: 0.5,
        reason: selected.some((item) => item.reason === 'keyword-match')
          ? 'rule: keyword match'
          : 'rule: largest media',
        payload: {
          selected: selected.map((item) => item.candidate.id),
          result,
        },
      });

      this.manager.incrementCounts(run.id, {
        savedCount: result.saved,
        skippedCount: result.skipped + result.duplicate,
        failedCount: result.failed,
      });
      this.manager.complete(run.id, 'rule-fallback');
    } catch (error) {
      const current = this.manager.getRun(run.id);
      if (current && (current.status === 'paused' || current.status === 'waiting_for_user')) {
        return;
      }
      try {
        this.manager.fail(run.id, `rule-fallback: ${errorMessage(error)}`);
      } catch {
        // The run may already be terminal.
      }
    }
  }
}
