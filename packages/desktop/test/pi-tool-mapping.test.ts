import { describe, expect, it } from 'vitest';
import type { PiToolManifest } from '../src/agent/pi/protocol';
import {
  normalizeToolResult,
  toolStepCandidateId,
  toolStepKind,
  toolStepPatch,
  toolStepTitle,
  toolStepUrl,
} from '../src/agent/pi/tools';

const manifest: PiToolManifest = {
  name: 'capture_media',
  label: 'Capture media',
  description: 'Save media',
  parameters: { type: 'object' },
  kind: 'capture',
};

describe('Pi tool step mapping', () => {
  it('maps tool names, manifests, and args to step kinds', () => {
    expect(toolStepKind('observe', undefined, {})).toBe('observe');
    expect(toolStepKind('navigate', undefined, {})).toBe('navigate');
    expect(toolStepKind('goto', undefined, {})).toBe('navigate');
    expect(toolStepKind('scroll', undefined, {})).toBe('wait');
    expect(toolStepKind('snapshot', undefined, {})).toBe('observe');
    expect(toolStepKind('save_media', undefined, {})).toBe('capture');
    expect(toolStepKind('decide_candidate', undefined, {})).toBe('decide');
    expect(toolStepKind('ask_user', undefined, {})).toBe('takeover');
    expect(toolStepKind('mystery', undefined, {})).toBe('system');
    expect(toolStepKind('mystery', manifest, {})).toBe('capture');
    expect(toolStepKind('mystery', undefined, { kind: 'decide' })).toBe('decide');
  });

  it('derives titles, URLs, and candidate ids', () => {
    expect(toolStepTitle('mystery', manifest, {})).toBe('Capture media');
    expect(toolStepTitle('mystery', manifest, { title: '  My title  ' })).toBe('My title');
    expect(toolStepTitle('mystery', manifest, { summary: 'Summary' })).toBe('Summary');
    expect(toolStepTitle('mystery', manifest, { description: 'Description' })).toBe('Description');
    expect(toolStepTitle('mystery', undefined, {})).toBe('mystery');

    expect(toolStepUrl({ url: 'https://example.com/a' })).toBe('https://example.com/a');
    expect(toolStepUrl({ href: 'https://example.com/b' })).toBe('https://example.com/b');
    expect(toolStepUrl({})).toBeNull();
    expect(toolStepCandidateId({ candidateId: 'c1' })).toBe('c1');
    expect(toolStepCandidateId({ candidate_id: 'c2' })).toBe('c2');
    expect(toolStepCandidateId({})).toBeNull();
  });

  it('maps successful results to completed steps without persisting images', () => {
    const imageData = 'A'.repeat(2000);
    const patch = toolStepPatch({
      toolName: 'observe',
      result: {
        content: [
          { type: 'text', text: 'saw media' },
          { type: 'image', data: imageData, mimeType: 'image/png' },
        ],
        details: { decision: 'save', confidence: 0.8, reason: 'relevant' },
      },
      isError: false,
      durationMs: 12,
    });

    expect(patch.status).toBe('completed');
    expect(patch.decision).toBe('save');
    expect(patch.confidence).toBe(0.8);
    expect(patch.reason).toBe('relevant');
    const payload = patch.payload as { text?: string; details?: unknown };
    expect(payload.text).toBe('saw media');
    expect(JSON.stringify(patch.payload)).not.toContain(imageData);
  });

  it('maps errors to failed steps and ignores invalid confidence decisions', () => {
    const failed = toolStepPatch({
      toolName: 'save_candidates',
      result: { content: [{ type: 'text', text: 'failed' }] },
      isError: true,
      errorMessage: 'sink offline',
    });
    expect(failed.status).toBe('failed');
    expect(failed.reason).toBe('sink offline');

    const invalid = toolStepPatch({
      toolName: 'observe',
      result: { content: [], details: { decision: 'explode', confidence: 2 } },
      isError: false,
    });
    expect(invalid).not.toHaveProperty('decision');
    expect(invalid).not.toHaveProperty('confidence');
  });

  it('truncates oversized result details', () => {
    const patch = toolStepPatch({
      toolName: 'observe',
      result: {
        content: [],
        details: { blob: 'x'.repeat(5000) },
      },
      isError: false,
    });
    const details = (patch.payload as { details?: { truncated?: boolean; preview?: string } })
      .details;
    expect(details?.truncated).toBe(true);
    expect(details?.preview).toHaveLength(4000);
  });
});

describe('normalizeToolResult', () => {
  it('keeps valid text/image content and drops invalid entries', () => {
    const result = normalizeToolResult({
      content: [
        { type: 'text', text: 'hello' },
        { type: 'image', data: 'abc', mimeType: 'image/png' },
        { type: 'image', data: 'missing-mime' },
        { type: 'video', data: 'x' },
        null,
      ],
      details: { ok: true },
    });

    expect(result).toEqual({
      content: [
        { type: 'text', text: 'hello' },
        { type: 'image', data: 'abc', mimeType: 'image/png' },
      ],
      details: { ok: true },
    });
  });

  it('falls back to a text result when content is empty', () => {
    expect(normalizeToolResult({})).toEqual({
      content: [{ type: 'text', text: 'Tool completed.' }],
      details: undefined,
    });
  });
});
