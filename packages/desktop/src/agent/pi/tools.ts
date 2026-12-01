import {
  AGENT_STEP_KINDS,
  isAgentDecision,
  isAgentStepKind,
  type AgentStepKind,
  type UpdateAgentStepInput,
} from '../types';
import type { PiToolContent, PiToolHandler, PiToolManifest, PiToolResult } from './protocol';

export const REPORT_STEP_TOOL: PiToolManifest = {
  name: 'report_step',
  label: 'Report step',
  description:
    'Record a short progress step for the current capture run. Use it before a significant action so the user can follow the run.',
  promptSnippet: 'report_step: record a progress step',
  promptGuidelines: [
    'Call report_step before a significant action, with a short title and the matching step kind.',
  ],
  parameters: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Short description of the step' },
      kind: { type: 'string', enum: [...AGENT_STEP_KINDS] },
      reason: { type: 'string', description: 'Why this step is needed' },
    },
    required: ['title'],
    additionalProperties: false,
  },
};

export const DEFAULT_PI_TOOLS: PiToolManifest[] = [REPORT_STEP_TOOL];

export const reportStepHandler: PiToolHandler = async (args) => {
  const title = stringValue(readRecord(args), 'title') ?? 'Reported step';
  return {
    content: [{ type: 'text', text: `Recorded step: ${title}` }],
    details: { reported: true, title },
  };
};

export function createDefaultPiToolHandlers(): Record<string, PiToolHandler> {
  return { report_step: reportStepHandler };
}

function readRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringValue(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

export function toolStepKind(
  toolName: string,
  manifest: PiToolManifest | undefined,
  args: unknown
): AgentStepKind {
  if (manifest?.kind) return manifest.kind;

  const argKind = stringValue(readRecord(args), 'kind');
  if (argKind && isAgentStepKind(argKind)) return argKind;

  const name = toolName.toLowerCase();
  if (name.includes('navigate') || name === 'open' || name === 'goto') return 'navigate';
  if (name.includes('scroll') || name.includes('wait')) return 'wait';
  if (
    name.includes('observe') ||
    name.includes('snapshot') ||
    name.includes('screenshot') ||
    name.includes('screen')
  ) {
    return 'observe';
  }
  if (name.includes('save') || name.includes('capture') || name.includes('download')) {
    return 'capture';
  }
  if (name.includes('decide') || name.includes('judge')) return 'decide';
  if (name.includes('plan')) return 'plan';
  if (name.includes('takeover') || name.includes('ask_user')) return 'takeover';
  return 'system';
}

export function toolStepTitle(
  toolName: string,
  manifest: PiToolManifest | undefined,
  args: unknown
): string {
  const record = readRecord(args);
  for (const key of ['title', 'summary', 'description', 'name']) {
    const value = stringValue(record, key);
    if (value) return value;
  }
  return manifest?.label ?? toolName;
}

export function toolStepUrl(args: unknown): string | null {
  const record = readRecord(args);
  return stringValue(record, 'url') ?? stringValue(record, 'href');
}

export function toolStepCandidateId(args: unknown): string | null {
  const record = readRecord(args);
  return stringValue(record, 'candidateId') ?? stringValue(record, 'candidate_id');
}

function toolResultDetails(result: unknown): Record<string, unknown> {
  const record = readRecord(result);
  return readRecord(record.details);
}

export function toolResultText(result: unknown): string | null {
  if (typeof result === 'string') return result.slice(0, 2000);

  const record = readRecord(result);
  if (!Array.isArray(record.content)) return null;

  const parts: string[] = [];
  for (const item of record.content) {
    const content = readRecord(item);
    if (content.type === 'text' && typeof content.text === 'string') {
      parts.push(content.text);
    }
  }

  const text = parts.join('\n').trim();
  return text.length > 0 ? text.slice(0, 2000) : null;
}

function compactValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  try {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) return null;
    if (serialized.length > 4000) {
      return { truncated: true, preview: serialized.slice(0, 4000) };
    }
    return value;
  } catch {
    return null;
  }
}

export interface ToolStepPatchInput {
  toolName: string;
  result: unknown;
  isError: boolean;
  errorMessage?: string;
  durationMs?: number;
}

/**
 * Turn a Pi tool result into step fields. Images stay out of the persisted
 * payload; only text and details are kept, capped to a diagnostic-sized blob.
 */
export function toolStepPatch(input: ToolStepPatchInput): UpdateAgentStepInput {
  const details = toolResultDetails(input.result);
  const decision = details.decision;
  const confidence = details.confidence;
  const detailReason = typeof details.reason === 'string' ? details.reason : null;

  return {
    status: input.isError ? 'failed' : 'completed',
    ...(isAgentDecision(decision) ? { decision } : {}),
    ...(typeof confidence === 'number' &&
    Number.isFinite(confidence) &&
    confidence >= 0 &&
    confidence <= 1
      ? { confidence }
      : {}),
    reason: input.isError ? (input.errorMessage ?? detailReason ?? 'Tool failed') : detailReason,
    payload: {
      tool: input.toolName,
      durationMs: input.durationMs ?? null,
      text: toolResultText(input.result),
      details: compactValue(details),
    },
  };
}

export function normalizeToolResult(value: unknown): PiToolResult {
  const record = readRecord(value);
  const content: PiToolContent[] = [];

  if (Array.isArray(record.content)) {
    for (const item of record.content) {
      const contentItem = readRecord(item);
      if (contentItem.type === 'text' && typeof contentItem.text === 'string') {
        content.push({ type: 'text', text: contentItem.text });
        continue;
      }
      if (
        contentItem.type === 'image' &&
        typeof contentItem.data === 'string' &&
        typeof contentItem.mimeType === 'string'
      ) {
        content.push({
          type: 'image',
          data: contentItem.data,
          mimeType: contentItem.mimeType,
        });
      }
    }
  }

  return {
    content: content.length > 0 ? content : [{ type: 'text', text: 'Tool completed.' }],
    details: record.details,
  };
}
