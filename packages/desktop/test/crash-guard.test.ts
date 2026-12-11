import { describe, expect, it, vi } from 'vitest';
import { CrashGuard, formatCrashText, type CrashGuardDeps } from '../src/diagnostics/crash-guard';
import type { CrashRecord, CrashRecordInput } from '../src/diagnostics/crash-log';

function makeRecord(input: CrashRecordInput, ts = '2026-12-11T00:00:00.000Z'): CrashRecord {
  return {
    ts,
    appVersion: '0.1.6',
    electron: '43.0.0',
    node: '22.0.0',
    chrome: '140.0.0',
    arch: 'arm64',
    profile: 'development',
    ...input,
  };
}

function makeDeps(overrides: Partial<CrashGuardDeps> = {}) {
  const state = { now: 1_000_000 };
  const deps: CrashGuardDeps = {
    record: vi.fn((input: CrashRecordInput) => makeRecord(input)),
    showDialog: vi.fn(async () => 'close' as const),
    copyDetails: vi.fn(),
    exit: vi.fn(),
    now: () => state.now,
    ...overrides,
  };
  return { deps, state };
}

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 5));
}

describe('CrashGuard', () => {
  it('exits after recording when the failure happens during startup', () => {
    const { deps } = makeDeps();
    const guard = new CrashGuard(deps);
    guard.handle('uncaughtException', new Error('boot fail'));

    expect(deps.record).toHaveBeenCalledWith(
      expect.objectContaining({ processRole: 'main', kind: 'uncaughtException' })
    );
    expect(deps.exit).toHaveBeenCalledWith(1);
    expect(deps.showDialog).not.toHaveBeenCalled();
  });

  it('keeps the process alive at runtime and shows one dialog', async () => {
    const { deps } = makeDeps();
    const guard = new CrashGuard(deps);
    guard.setPhase('ready');
    guard.handle('unhandledRejection', new Error('boom'));
    guard.handle('unhandledRejection', new Error('boom other frame'));

    expect(deps.exit).not.toHaveBeenCalled();
    expect(deps.record).toHaveBeenCalledTimes(2);
    await tick();
    expect(deps.showDialog).toHaveBeenCalledTimes(1);
  });

  it('suppresses dialogs for the same signature inside the cool-down', async () => {
    const { deps, state } = makeDeps();
    const guard = new CrashGuard(deps);
    guard.setPhase('ready');
    const err = new Error('loop');

    guard.handle('uncaughtException', err);
    await tick();
    expect(deps.showDialog).toHaveBeenCalledTimes(1);
    state.now += 30_000;
    guard.handle('uncaughtException', err);
    await tick();
    expect(deps.record).toHaveBeenCalledTimes(2);
    expect(deps.showDialog).toHaveBeenCalledTimes(1);

    state.now += 40_000;
    guard.handle('uncaughtException', err);
    await tick();
    expect(deps.showDialog).toHaveBeenCalledTimes(2);
  });

  it('copies details when the user chooses copy', async () => {
    const { deps } = makeDeps({ showDialog: async () => 'copy' });
    const guard = new CrashGuard(deps);
    guard.setPhase('ready');
    guard.handle('uncaughtException', new Error('copy me'));

    await tick();
    expect(deps.copyDetails).toHaveBeenCalledTimes(1);
    const text = vi.mocked(deps.copyDetails).mock.calls[0][0];
    expect(text).toContain('copy me');
    expect(text).toContain('uncaughtException');
  });

  it('exits during the quitting phase', () => {
    const { deps } = makeDeps();
    const guard = new CrashGuard(deps);
    guard.setPhase('ready');
    guard.setPhase('quitting');
    guard.handle('unhandledRejection', new Error('late'));
    expect(deps.exit).toHaveBeenCalledWith(1);
    expect(deps.showDialog).not.toHaveBeenCalled();
  });

  it('formats non-Error rejection values', () => {
    const { deps } = makeDeps();
    const guard = new CrashGuard(deps);
    guard.setPhase('ready');
    guard.handle('unhandledRejection', 'plain string reason');
    expect(deps.record).toHaveBeenCalledWith(
      expect.objectContaining({ errorName: 'string', message: 'plain string reason' })
    );
  });
});

describe('formatCrashText', () => {
  it('includes versions, role, error and stack', () => {
    const record = makeRecord({
      processRole: 'main',
      kind: 'render-process-gone',
      errorName: 'Crash',
      message: 'gone',
      reason: 'crashed',
      exitCode: 5,
      stack: 'Stack line',
    });
    const text = formatCrashText(record);
    expect(text).toContain('0.1.6');
    expect(text).toContain('main/render-process-gone');
    expect(text).toContain('reason: crashed');
    expect(text).toContain('exitCode: 5');
    expect(text).toContain('Stack line');
  });
});
