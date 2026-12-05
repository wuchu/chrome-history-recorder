#!/usr/bin/env node
/**
 * Development data commands.
 *
 *   pnpm dev:setup        prepare <home>/development
 *   pnpm dev:seed         add deterministic sample media and state
 *   pnpm dev:seed --reset wipe the development subtree first
 *   pnpm dev:seed --ai    enqueue AI classification instead of writing it
 *   pnpm dev:doctor       validate the development layout
 *   pnpm dev:reset        delete <home>/development (guarded)
 */

import { DevResetError, runDevReset } from './dev-reset';
import { formatSeedResult, runSeed, SeedError } from './dev-seed';
import { formatDevSetup, runDevSetup } from './dev-setup';
import { runDevDoctor } from './dev-doctor';

const COMMANDS = ['setup', 'seed', 'doctor', 'reset'] as const;
type Command = (typeof COMMANDS)[number];

interface CliOptions {
  command: Command;
  home?: string;
  reset: boolean;
  ai: boolean;
  dryRun: boolean;
  help: boolean;
}

function isCommand(value: string): value is Command {
  return (COMMANDS as readonly string[]).includes(value);
}

function parseArgs(args: string[]): CliOptions {
  const [first, ...rest] = args;
  if (!first || first === '--help' || first === '-h') {
    return { command: 'setup', reset: false, ai: false, dryRun: false, help: true };
  }
  if (!isCommand(first)) {
    throw new Error(`Unknown command: ${first}. Expected one of: ${COMMANDS.join(', ')}`);
  }

  const options: CliOptions = {
    command: first,
    reset: false,
    ai: false,
    dryRun: false,
    help: false,
  };
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === '--home') {
      const value = rest[index + 1];
      if (!value) throw new Error('--home requires a path');
      options.home = value;
      index += 1;
    } else if (arg === '--reset') {
      options.reset = true;
    } else if (arg === '--ai') {
      options.ai = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

function printHelp(): void {
  console.log(
    [
      'Usage: pnpm dev:<command> [options]',
      '',
      'Commands:',
      '  setup    Prepare <home>/development (profile, workspace, launcher, ports).',
      '  seed     Ingest deterministic sample media and representative state.',
      '  doctor   Validate the development layout and exit non-zero on problems.',
      '  reset    Delete <home>/development after the safety guards pass.',
      '',
      'Options:',
      '  --home <path>  Override the data home (default ~/.capture-browser).',
      '  --reset        (seed) Wipe the development subtree before seeding.',
      '  --ai           (seed) Enqueue classification instead of writing AI fields.',
      '  --dry-run      (reset) Report the target without deleting it.',
    ].join('\n')
  );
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
    printHelp();
    return 0;
  }

  try {
    if (options.command === 'setup') {
      console.log(formatDevSetup(runDevSetup({ home: options.home })));
      return 0;
    }

    if (options.command === 'seed') {
      const result = await runSeed({
        home: options.home,
        reset: options.reset,
        ai: options.ai,
      });
      console.log(formatSeedResult(result));
      console.log('', 'Run `pnpm dev:doctor` to validate, then start the development app.');
      return 0;
    }

    if (options.command === 'doctor') {
      const result = runDevDoctor({ home: options.home });
      console.log(result.lines.join('\n'));
      return result.ok ? 0 : 1;
    }

    const result = runDevReset({ home: options.home, dryRun: options.dryRun });
    console.log(
      options.dryRun
        ? `Would remove ${result.removed}`
        : `Removed development data at ${result.removed}`
    );
    return 0;
  } catch (error) {
    if (error instanceof SeedError) {
      console.error(`Seed aborted: ${error.message}`);
      return 1;
    }
    if (error instanceof DevResetError) {
      console.error(`Reset refused: ${error.message}`);
      return 1;
    }
    console.error(error instanceof Error ? error.message : error);
    return 1;
  }
}

void main().then((code) => {
  process.exitCode = code;
});
