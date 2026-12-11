import type { BackendState } from '../backend/types';
import type { DiagnosticsReport } from '../ipc/contract';
import type { CrashRecord } from './crash-log';

export interface RuntimeIdentity {
  appVersion: string;
  electron: string;
  node: string;
  chrome: string;
  arch: string;
  profile: string;
}

export interface DiagnosticsInput {
  runtime: RuntimeIdentity;
  dataHomePath: string;
  userDataPath: string;
  logsDir: string;
  workspacePath?: string;
  backendState: BackendState | null;
  recentCrashes: CrashRecord[];
}

export function buildDiagnosticsReport(input: DiagnosticsInput): DiagnosticsReport {
  return {
    appVersion: input.runtime.appVersion,
    electron: input.runtime.electron,
    node: input.runtime.node,
    chrome: input.runtime.chrome,
    arch: input.runtime.arch,
    profile: input.runtime.profile,
    dataHomePath: input.dataHomePath,
    userDataPath: input.userDataPath,
    logsDir: input.logsDir,
    workspacePath: input.workspacePath,
    backendState: input.backendState,
    recentCrashes: input.recentCrashes.map((record) => ({
      ts: record.ts,
      processRole: record.processRole,
      kind: record.kind,
      errorName: record.errorName,
      message: record.message,
      stack: record.stack,
      reason: record.reason,
      exitCode: record.exitCode,
      viewId: record.viewId,
    })),
  };
}
