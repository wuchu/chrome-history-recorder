import type { PiToolApprovalDecision } from '../agent/pi/host';

/**
 * Unattended automation runs auto-approve their tool calls. The tool surface
 * is already constrained to the read-only workspace set plus `process_media`,
 * and the guard rejects anything outside it, so no interactive approval is
 * needed or allowed.
 */
export function automationToolApproval(_toolName: string): PiToolApprovalDecision {
  return { allow: true };
}
