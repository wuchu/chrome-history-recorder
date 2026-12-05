import { describe, expect, it } from 'vitest';
import {
  CopilotApprovalBroker,
  parseApprovalResolution,
} from '../src/copilot/copilot-approval-broker';
import type { ChatPermissionMode } from '../src/ipc/contract';

function setup(mode: ChatPermissionMode = 'ask') {
  const changes: number[] = [];
  const broker = new CopilotApprovalBroker({
    getMode: () => mode,
    resolveThreadForRun: (runId) => (runId === 'run-capture' ? null : 'thread-1'),
    onChange: () => changes.push(1),
  });
  return { broker, changes };
}

function request(overrides: Partial<Parameters<CopilotApprovalBroker['gate']>[0]> = {}) {
  return {
    runId: 'run-1',
    toolCallId: 'call-1',
    toolName: 'observe',
    args: { url: 'https://example.com' },
    signal: new AbortController().signal,
    ...overrides,
  };
}

describe('parseApprovalResolution', () => {
  it('accepts a valid resolution', () => {
    expect(parseApprovalResolution({ id: 'approval-1', decision: 'allow' })).toEqual({
      ok: true,
      id: 'approval-1',
      decision: 'allow',
    });
  });

  it('rejects malformed payloads', () => {
    expect(parseApprovalResolution(null)).toEqual({ ok: false, error: 'invalid-input' });
    expect(parseApprovalResolution([])).toEqual({ ok: false, error: 'invalid-input' });
    expect(parseApprovalResolution({ id: '', decision: 'allow' })).toEqual({
      ok: false,
      error: 'invalid-id',
    });
    expect(parseApprovalResolution({ id: 'approval-1', decision: 'maybe' })).toEqual({
      ok: false,
      error: 'invalid-decision',
    });
  });
});

describe('CopilotApprovalBroker', () => {
  it('allows read-only tools in auto mode', async () => {
    const { broker } = setup('auto');
    await expect(broker.gate(request())).resolves.toEqual({ allow: true });
  });

  it('denies tools outside the read-only set in auto mode', async () => {
    const { broker } = setup('auto');
    await expect(broker.gate(request({ toolName: 'unknown_state_change' }))).resolves.toEqual({
      allow: false,
      reason: '工具 unknown_state_change 在当前权限模式下不可执行',
    });
  });

  it('allows every registered tool in full mode', async () => {
    const { broker } = setup('full');
    await expect(broker.gate(request({ toolName: 'save_candidates' }))).resolves.toEqual({
      allow: true,
    });
  });

  it('asks in ask mode and exposes the pending request for its thread', async () => {
    const { broker, changes } = setup('ask');
    const pending = broker.gate(request());

    const approval = broker.pendingForThread('thread-1');
    expect(approval).not.toBeNull();
    expect(approval?.toolName).toBe('observe');
    expect(approval?.arguments).toContain('example.com');
    expect(broker.pendingForThread('thread-2')).toBeNull();
    expect(changes.length).toBeGreaterThan(0);

    expect(broker.resolve(approval!.id, 'allow')).toBe(true);
    await expect(pending).resolves.toEqual({ allow: true });
    expect(broker.pendingForThread('thread-1')).toBeNull();
  });

  it('denies when the user rejects the request', async () => {
    const { broker } = setup('ask');
    const pending = broker.gate(request());
    const approval = broker.pendingForThread('thread-1')!;
    expect(broker.resolve(approval.id, 'deny')).toBe(true);
    await expect(pending).resolves.toEqual({ allow: false, reason: '用户拒绝执行该工具' });
  });

  it('skips approval for progress reporting in ask mode', async () => {
    const { broker } = setup('ask');
    await expect(broker.gate(request({ toolName: 'report_step' }))).resolves.toEqual({
      allow: true,
    });
    expect(broker.pendingForThread('thread-1')).toBeNull();
  });

  it('ignores unknown approval ids', async () => {
    const { broker } = setup('ask');
    const pending = broker.gate(request());
    expect(broker.resolve('missing', 'allow')).toBe(false);
    broker.dropAll('cancelled');
    await expect(pending).resolves.toEqual({ allow: false, reason: 'cancelled' });
  });

  it('resolves deny when the run aborts', async () => {
    const { broker } = setup('ask');
    const controller = new AbortController();
    const pending = broker.gate(request({ signal: controller.signal }));
    controller.abort();
    await expect(pending).resolves.toEqual({
      allow: false,
      reason: '审批已取消（运行已停止或连接已关闭）',
    });
    expect(broker.pendingForThread('thread-1')).toBeNull();
  });

  it('allows runs without a chat thread', async () => {
    const { broker } = setup('ask');
    await expect(broker.gate(request({ runId: 'run-capture' }))).resolves.toEqual({
      allow: true,
    });
  });

  it('reads the mode on every call', async () => {
    let mode: ChatPermissionMode = 'auto';
    const broker = new CopilotApprovalBroker({
      getMode: () => mode,
      resolveThreadForRun: () => 'thread-1',
    });
    await expect(broker.gate(request({ toolName: 'unknown_state_change' }))).resolves.toEqual({
      allow: false,
      reason: '工具 unknown_state_change 在当前权限模式下不可执行',
    });
    mode = 'full';
    await expect(broker.gate(request({ toolName: 'unknown_state_change' }))).resolves.toEqual({
      allow: true,
    });
  });
});
