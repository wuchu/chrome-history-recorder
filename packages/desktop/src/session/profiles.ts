export type AgentProfile = 'shared' | 'isolated';

export const SHARED_PARTITION = 'persist:web';

/**
 * Shared uses the same persistent partition as manual browsing. Isolated uses
 * an in-memory partition per run, so it neither sees nor pollutes the user's
 * login state.
 */
export function agentPartitionFor(profile: AgentProfile, isolatedId: string): string {
  return profile === 'shared' ? SHARED_PARTITION : `isolated-${isolatedId}`;
}

export function createIsolatedId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function isAgentProfile(value: unknown): value is AgentProfile {
  return value === 'shared' || value === 'isolated';
}
