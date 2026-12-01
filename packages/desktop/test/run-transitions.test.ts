import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentRunStore, AgentRunTransitionError } from '../src/agent/run-store';
import { AGENT_RUN_STATUSES, AGENT_RUN_TRANSITIONS, type AgentRunStatus } from '../src/agent/types';

const stores: AgentRunStore[] = [];
const tempDirs: string[] = [];

function createStore(): AgentRunStore {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'run-transitions-'));
  tempDirs.push(dir);
  let nextId = 0;
  const store = new AgentRunStore({
    databasePath: path.join(dir, 'agent-runs.db'),
    Database,
    idFactory: () => `matrix-${++nextId}`,
  });
  stores.push(store);
  return store;
}

afterEach(() => {
  for (const store of stores.splice(0)) {
    try {
      store.close();
    } catch {
      // Ignore double-close.
    }
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('agent run transition matrix', () => {
  it('allows exactly the transitions declared in AGENT_RUN_TRANSITIONS', () => {
    const store = createStore();

    for (const current of AGENT_RUN_STATUSES) {
      for (const target of AGENT_RUN_STATUSES) {
        if (target === current) continue;
        const run = store.createRun({ goal: 'matrix', status: current });
        const allowed = AGENT_RUN_TRANSITIONS[current].includes(target);
        if (allowed) {
          const updated = store.transitionRun(run.id, target as AgentRunStatus);
          expect(updated.status, `${current} -> ${target}`).toBe(target);
        } else {
          expect(
            () => store.transitionRun(run.id, target as AgentRunStatus),
            `${current} -> ${target}`
          ).toThrow(AgentRunTransitionError);
          expect(store.getRun(run.id)?.status).toBe(current);
        }
      }
    }
  });

  it('keeps terminal statuses immutable', () => {
    const store = createStore();
    for (const terminal of ['completed', 'failed', 'stopped'] as const) {
      expect(AGENT_RUN_TRANSITIONS[terminal]).toEqual([]);
      const run = store.createRun({ goal: 'terminal', status: terminal });
      for (const target of AGENT_RUN_STATUSES) {
        if (target === terminal) continue;
        expect(() => store.transitionRun(run.id, target)).toThrow(AgentRunTransitionError);
      }
      expect(store.getRun(run.id)?.status).toBe(terminal);
    }
  });
});
