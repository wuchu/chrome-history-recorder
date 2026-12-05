#!/usr/bin/env node
/**
 * `pnpm data:migrate` — migrate legacy data into `<home>/production`.
 *
 * Usage:
 *   pnpm data:migrate --dry-run
 *   pnpm data:migrate --resume
 *   BMR_HOME=/path pnpm data:migrate
 */

import {
  MigrationError,
  formatPlan,
  formatReport,
  runMigration,
  type MigrationPlan,
  type MigrationReport,
} from './migrate-lib';

interface CliOptions {
  dryRun: boolean;
  resume: boolean;
  home?: string;
  help: boolean;
}

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = { dryRun: false, resume: false, help: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--resume') {
      options.resume = true;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--home') {
      const value = args[index + 1];
      if (!value) throw new MigrationError('--home requires a path');
      options.home = value;
      index += 1;
    } else {
      throw new MigrationError(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

function isReport(value: MigrationPlan | MigrationReport): value is MigrationReport {
  return 'rollback' in value;
}

async function main(): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  }

  if (options.help) {
    console.log(
      [
        'Usage: pnpm data:migrate [--dry-run] [--resume] [--home <path>]',
        '',
        'Migrates the legacy launcher config, workspace, and Electron user data',
        'into <home>/production. Sources are kept for rollback.',
      ].join('\n')
    );
    return 0;
  }

  try {
    const result = await runMigration({
      dryRun: options.dryRun,
      resume: options.resume,
      home: options.home,
    });

    if (options.dryRun) {
      console.log(formatPlan(result as MigrationPlan));
      return 0;
    }
    if (isReport(result)) {
      console.log(formatReport(result));
      return 0;
    }
    console.log(formatPlan(result));
    console.log('Migration already complete; nothing changed.');
    return 0;
  } catch (error) {
    if (error instanceof MigrationError) {
      console.error(`Migration aborted: ${error.message}`);
      if (error.hint) console.error(`  ${error.hint}`);
      return 1;
    }
    console.error('Migration failed:', error);
    return 1;
  }
}

void main().then((code) => {
  process.exitCode = code;
});
