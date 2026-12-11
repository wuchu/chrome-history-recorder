import { describe, expect, it } from 'vitest';
import { buildDiagnosticsReport } from '../src/diagnostics/diagnostics-report';
import type { CrashRecord } from '../src/diagnostics/crash-log';

const crash: CrashRecord = {
  ts: '2026-12-11T10:00:00.000Z',
  appVersion: '0.1.6',
  electron: '43.0.0',
  node: '22.0.0',
  chrome: '140.0.0',
  arch: 'arm64',
  profile: 'development',
  processRole: 'backend',
  kind: 'backend-crash-report',
  errorName: 'Error',
  message: 'token=[redacted] failed',
  stack: 'Error\n at x',
};

describe('buildDiagnosticsReport', () => {
  it('aggregates runtime identity, paths, backend state and recent crashes', () => {
    const report = buildDiagnosticsReport({
      runtime: {
        appVersion: '0.1.6',
        electron: '43.0.0',
        node: '22.0.0',
        chrome: '140.0.0',
        arch: 'arm64',
        profile: 'development',
      },
      dataHomePath: '/Users/x/.trove',
      userDataPath: '/Users/x/.trove/development/user-data',
      logsDir: '/Users/x/.trove/development/user-data/logs',
      workspacePath: '/Users/x/.trove/development/workspace',
      backendState: null,
      recentCrashes: [crash],
    });

    expect(report).toMatchObject({
      appVersion: '0.1.6',
      electron: '43.0.0',
      node: '22.0.0',
      chrome: '140.0.0',
      arch: 'arm64',
      profile: 'development',
      logsDir: '/Users/x/.trove/development/user-data/logs',
      workspacePath: '/Users/x/.trove/development/workspace',
    });
    expect(report.recentCrashes[0]).toMatchObject({
      kind: 'backend-crash-report',
      message: 'token=[redacted] failed',
    });
    expect(report.recentCrashes[0]).not.toHaveProperty('marker');
  });

  it('keeps workspacePath optional when the backend never connected', () => {
    const report = buildDiagnosticsReport({
      runtime: {
        appVersion: '0.1.6',
        electron: '43.0.0',
        node: '22.0.0',
        chrome: '140.0.0',
        arch: 'arm64',
        profile: 'development',
      },
      dataHomePath: '/h',
      userDataPath: '/h/development/user-data',
      logsDir: '/l',
      backendState: null,
      recentCrashes: [],
    });
    expect(report.workspacePath).toBeUndefined();
    expect(report.recentCrashes).toEqual([]);
  });
});
