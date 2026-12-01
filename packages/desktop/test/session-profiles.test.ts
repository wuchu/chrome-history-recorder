import { describe, expect, it } from 'vitest';
import {
  agentPartitionFor,
  createIsolatedId,
  isAgentProfile,
  SHARED_PARTITION,
} from '../src/session/profiles';

describe('session profiles', () => {
  it('uses the shared partition for manual and shared agent views', () => {
    expect(SHARED_PARTITION).toBe('persist:web');
    expect(agentPartitionFor('shared', 'abc')).toBe('persist:web');
  });

  it('uses an in-memory partition per isolated run', () => {
    const partition = agentPartitionFor('isolated', 'abc');
    expect(partition).toBe('isolated-abc');
    expect(partition.startsWith('persist:')).toBe(false);
  });

  it('creates unique isolated ids', () => {
    const first = createIsolatedId();
    const second = createIsolatedId();
    expect(first).not.toBe(second);
    expect(first.length).toBeGreaterThan(8);
  });

  it('validates profile values', () => {
    expect(isAgentProfile('shared')).toBe(true);
    expect(isAgentProfile('isolated')).toBe(true);
    expect(isAgentProfile('default')).toBe(false);
    expect(isAgentProfile(null)).toBe(false);
  });
});
