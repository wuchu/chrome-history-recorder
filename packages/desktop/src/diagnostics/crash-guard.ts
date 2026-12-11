import { createRequire } from 'node:module';
import { nt } from '../native-i18n';
import type { CrashRecord, CrashRecordInput, CrashKind } from './crash-log';
import { recordCrash } from './crash-runtime';

const requireNative = createRequire(__filename);

export type CrashGuardPhase = 'startup' | 'ready' | 'quitting';

export interface CrashGuardDeps {
  record: (input: CrashRecordInput) => CrashRecord | null;
  showDialog: (record: CrashRecord, plainText: string) => Promise<'copy' | 'close'>;
  copyDetails: (text: string) => void;
  exit: (code: number) => void;
  now: () => number;
}

export const DIALOG_COOLDOWN_MS = 60_000;

export function describeError(
  error: unknown
): Pick<CrashRecordInput, 'errorName' | 'message' | 'stack'> {
  if (error instanceof Error) {
    return { errorName: error.name, message: error.message, stack: error.stack };
  }
  return { errorName: typeof error, message: String(error) };
}

export function formatCrashText(record: CrashRecord): string {
  const lines = [
    `${record.ts} ${record.processRole}/${record.kind}`,
    `app ${record.appVersion} | electron ${record.electron} | node ${record.node} | chrome ${record.chrome} | ${record.arch} | profile ${record.profile}`,
    `${record.errorName ?? 'Error'}: ${record.message ?? ''}`,
  ];
  if (record.reason) lines.push(`reason: ${record.reason}`);
  if (typeof record.exitCode === 'number') lines.push(`exitCode: ${record.exitCode}`);
  if (record.stack) lines.push(record.stack);
  return lines.join('\n');
}

function crashSignature(kind: CrashKind, record: CrashRecord): string {
  const frame = (record.stack ?? '').split('\n')[1]?.trim() ?? record.message ?? '';
  return `${kind}|${record.errorName ?? ''}|${frame}`;
}

export class CrashGuard {
  private phase: CrashGuardPhase = 'startup';
  private dialogOpen = false;
  private lastDialogAt = new Map<string, number>();

  constructor(private readonly deps: CrashGuardDeps) {}

  setPhase(phase: CrashGuardPhase): void {
    this.phase = phase;
  }

  handle(kind: CrashKind, error: unknown): void {
    const record = this.deps.record({
      processRole: 'main',
      kind,
      ...describeError(error),
    });
    if (!record) return;

    // Failures before the window exists (or during shutdown) leave a half
    // initialized process behind; exit instead of pretending to recover.
    if (this.phase !== 'ready') {
      this.deps.exit(1);
      return;
    }

    const signature = crashSignature(kind, record);
    const last = this.lastDialogAt.get(signature) ?? 0;
    if (this.dialogOpen || this.deps.now() - last < DIALOG_COOLDOWN_MS) return;

    this.dialogOpen = true;
    this.lastDialogAt.set(signature, this.deps.now());
    const text = formatCrashText(record);
    void this.deps
      .showDialog(record, text)
      .then((action) => {
        if (action === 'copy') this.deps.copyDetails(text);
      })
      .catch(() => undefined)
      .finally(() => {
        this.dialogOpen = false;
      });
  }
}

export function createMainCrashGuard(): CrashGuard {
  return new CrashGuard({
    record: recordCrash,
    now: () => Date.now(),
    exit: (code) => {
      const electron = requireNative('electron') as typeof import('electron');
      electron.app.exit(code);
    },
    showDialog: async (record) => {
      const electron = requireNative('electron') as typeof import('electron');
      const result = await electron.dialog.showMessageBox({
        type: 'error',
        title: nt('diagnostics.crash.title'),
        message: nt('diagnostics.crash.message'),
        detail: `${record.errorName ?? 'Error'}: ${record.message ?? ''}\n\n${nt('diagnostics.crash.detail')}`,
        buttons: [nt('diagnostics.crash.dismiss'), nt('diagnostics.crash.copy')],
        defaultId: 0,
        cancelId: 0,
      });
      return result.response === 1 ? 'copy' : 'close';
    },
    copyDetails: (text) => {
      const electron = requireNative('electron') as typeof import('electron');
      electron.clipboard.writeText(text);
    },
  });
}
