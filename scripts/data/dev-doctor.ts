/**
 * `pnpm dev:doctor` — diagnose the development data layout.
 *
 * Exits non-zero when the profile marker, containment, launcher, or ports do
 * not match the development profile.
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  assertWorkspaceAdmitted,
  defaultPorts,
  readDataHomeLayout,
  readProfileManifest,
  readWorkspaceMarker,
  resolveForContainment,
} from '../../packages/vfs/src/profile';
import { resolveDevPaths, type DevPathsOptions } from './dev-paths';

export interface DoctorResult {
  ok: boolean;
  lines: string[];
  problems: string[];
}

export interface DoctorOptions extends DevPathsOptions {
  /** Environment used to check port overrides. */
  env?: NodeJS.ProcessEnv;
}

export function runDevDoctor(options: DoctorOptions = {}): DoctorResult {
  const lines: string[] = [];
  const problems: string[] = [];
  const { home, paths, ports } = resolveDevPaths(options);
  const env = options.env ?? process.env;

  lines.push('Development data doctor');
  lines.push(`  profile      development`);
  lines.push(`  data home    ${home}${fs.existsSync(home) ? '' : ' (missing)'}`);
  lines.push(`  workspace    ${paths.workspacePath}`);
  lines.push(`  launcher     ${paths.launcherPath}`);
  lines.push(`  archive      ${paths.archivePath ?? '(none)'}`);
  lines.push(`  ext profile  ${paths.extensionProfilePath ?? '(none)'}`);
  lines.push(`  ports        ws ${ports.ws} / http ${ports.http}`);

  if (!fs.existsSync(home)) {
    problems.push(`data home is missing: ${home}`);
  } else {
    try {
      const layout = readDataHomeLayout(home);
      if (!layout) problems.push(`layout.json is missing in ${home}`);
      else lines.push(`  layout       version ${layout.version}`);
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }

  try {
    const manifest = readProfileManifest(home, 'development');
    if (!manifest) problems.push(`development profile manifest is missing: ${paths.manifestPath}`);
    else lines.push(`  manifest     development (${manifest.createdAt || 'no timestamp'})`);
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
  }

  if (!fs.existsSync(paths.workspacePath)) {
    problems.push(`workspace is missing: ${paths.workspacePath}`);
  } else {
    try {
      const marker = readWorkspaceMarker(paths.workspacePath);
      lines.push(`  marker       ${marker?.profile ?? 'missing'}`);
      const realWorkspace = resolveForContainment(paths.workspacePath);
      lines.push(`  realpath     ${realWorkspace}`);
      if (!marker || marker.profile !== 'development') {
        problems.push(`workspace marker must be development (found ${marker?.profile ?? 'none'})`);
      }

      const admission = assertWorkspaceAdmitted({
        workspacePath: paths.workspacePath,
        profile: 'development',
        dataHome: home,
      });
      if (!admission.marker) problems.push('workspace was not admitted (no marker)');
      else lines.push('  admission    ok');
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }

  try {
    if (!fs.existsSync(paths.launcherPath)) {
      problems.push(`launcher is missing: ${paths.launcherPath}`);
    } else {
      const launcher = JSON.parse(fs.readFileSync(paths.launcherPath, 'utf-8')) as {
        workspacePath?: unknown;
        profile?: unknown;
      };
      lines.push(`  launcher ws  ${String(launcher.workspacePath ?? '(missing)')}`);
      if (launcher.profile !== 'development') {
        problems.push(`launcher profile must be development (found ${String(launcher.profile)})`);
      }
      if (
        typeof launcher.workspacePath !== 'string' ||
        path.resolve(launcher.workspacePath) !== path.resolve(paths.workspacePath)
      ) {
        problems.push('launcher workspacePath does not match the development workspace');
      }
    }
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
  }

  const expected = defaultPorts('development', 'standalone');
  const wsOverride = env.VFS_WS_PORT?.trim();
  const httpOverride = env.VFS_HTTP_PORT?.trim();
  if (wsOverride && Number(wsOverride) !== expected.ws) {
    problems.push(`VFS_WS_PORT=${wsOverride} overrides the development port ${expected.ws}`);
  }
  if (httpOverride && Number(httpOverride) !== expected.http) {
    problems.push(`VFS_HTTP_PORT=${httpOverride} overrides the development port ${expected.http}`);
  }

  const migrationStatePath = path.join(home, 'migration-state.json');
  try {
    if (fs.existsSync(migrationStatePath)) {
      const state = JSON.parse(fs.readFileSync(migrationStatePath, 'utf-8')) as {
        status?: string;
      };
      lines.push(`  migration    ${state.status ?? 'unknown'}`);
    } else {
      lines.push('  migration    not run');
    }
  } catch {
    lines.push('  migration    unreadable');
  }

  const ok = problems.length === 0;
  if (!ok) {
    lines.push('Problems:');
    for (const problem of problems) lines.push(`  - ${problem}`);
  } else {
    lines.push('All checks passed.');
  }
  return { ok, lines, problems };
}
