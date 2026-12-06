import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DATA_HOME_LAYOUT_VERSION,
  ProfileIsolationError,
  assertWorkspaceAdmitted,
  defaultPorts,
  ensureDataHome,
  ensureProfileData,
  expandHomePath,
  profilePaths,
  readDataHomeLayout,
  readProfileManifest,
  readWorkspaceMarker,
  resolveDataHome,
  resolveProfile,
  writeWorkspaceMarker,
  WORKSPACE_MARKER_FILE,
} from '../src/profile';

const tempDirs: string[] = [];

function makeTemp(prefix = 'bmr-profile-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function expectProfileError(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ProfileIsolationError);
    expect((error as ProfileIsolationError).code).toBe(code);
    return;
  }
  throw new Error(`Expected ProfileIsolationError(${code}) but nothing was thrown`);
}

describe('profile resolution', () => {
  it('defaults unpackaged processes to development', () => {
    expect(resolveProfile({ env: {} })).toBe('development');
  });

  it('defaults packaged processes to production', () => {
    expect(resolveProfile({ env: {}, isPackaged: true })).toBe('production');
  });

  it('lets an explicit valid profile win', () => {
    expect(resolveProfile({ env: { BMR_PROFILE: 'test' } })).toBe('test');
    expect(resolveProfile({ env: { BMR_PROFILE: ' development ' }, isPackaged: true })).toBe(
      'development'
    );
  });

  it('requires the double opt-in for production from an unpackaged build', () => {
    expectProfileError(
      () => resolveProfile({ env: { BMR_PROFILE: 'production' } }),
      'opt-in-required'
    );
    expect(resolveProfile({ env: { BMR_PROFILE: 'production', BMR_ALLOW_REAL_DATA: '1' } })).toBe(
      'production'
    );
    expect(resolveProfile({ env: { BMR_PROFILE: 'production' }, isPackaged: true })).toBe(
      'production'
    );
  });

  it('rejects an unknown profile value', () => {
    expectProfileError(
      () => resolveProfile({ env: { BMR_PROFILE: 'staging' } }),
      'invalid-profile'
    );
  });
});

describe('data home and profile paths', () => {
  it('resolves the default data home under the user home', () => {
    expect(resolveDataHome({}, '/home/tester')).toBe('/home/tester/.capture-browser');
  });

  it('expands and resolves BMR_HOME', () => {
    expect(expandHomePath('~/media', '/home/tester')).toBe('/home/tester/media');
    expect(resolveDataHome({ BMR_HOME: '~/bmr-home' }, '/home/tester')).toBe(
      path.resolve('/home/tester/bmr-home')
    );
    expect(resolveDataHome({ BMR_HOME: 'relative/dir' }, '/home/tester')).toBe(
      path.resolve('relative/dir')
    );
  });

  it('derives production paths without archive or extension profile', () => {
    const paths = profilePaths('/data', 'production');
    expect(paths.workspacePath).toBe('/data/production/workspace');
    expect(paths.userDataPath).toBe('/data/production/user-data');
    expect(paths.launcherPath).toBe('/data/production/launcher.json');
    expect(paths.archivePath).toBeUndefined();
    expect(paths.extensionProfilePath).toBeUndefined();
  });

  it('derives development-only paths', () => {
    const paths = profilePaths('/data', 'development');
    expect(paths.archivePath).toBe('/data/development/archive');
    expect(paths.extensionProfilePath).toBe('/data/development/extension-profile');
  });

  it('assigns distinct default ports per profile and face', () => {
    expect(defaultPorts('production', 'desktop')).toEqual({
      ws: 18765,
      http: 18766,
      bridge: 18768,
    });
    expect(defaultPorts('development', 'desktop')).toEqual({
      ws: 18775,
      http: 18776,
      bridge: 18778,
    });
    expect(defaultPorts('production', 'standalone')).toEqual({ ws: 8765, http: 8766 });
    expect(defaultPorts('development', 'standalone')).toEqual({ ws: 9765, http: 9766 });
    expect(defaultPorts('test', 'standalone')).toEqual({ ws: 0, http: 0 });
    expect(defaultPorts('test', 'desktop')).toEqual({ ws: 0, http: 0, bridge: 0 });
  });
});

describe('data home initialization', () => {
  it('creates the layout file with owner-only permissions', () => {
    const home = path.join(makeTemp(), 'home');
    const layout = ensureDataHome(home);

    expect(layout.version).toBe(DATA_HOME_LAYOUT_VERSION);
    const layoutPath = path.join(home, 'layout.json');
    expect(JSON.parse(fs.readFileSync(layoutPath, 'utf-8')).version).toBe(DATA_HOME_LAYOUT_VERSION);
    if (process.platform !== 'win32') {
      expect(fs.statSync(layoutPath).mode & 0o777).toBe(0o600);
      expect(fs.statSync(home).mode & 0o777).toBe(0o700);
    }
  });

  it('is idempotent and preserves the original layout', () => {
    const home = makeTemp();
    const first = ensureDataHome(home);
    const second = ensureDataHome(home);
    expect(second).toEqual(first);
  });

  it('refuses a newer layout version', () => {
    const home = makeTemp();
    fs.writeFileSync(
      path.join(home, 'layout.json'),
      JSON.stringify({ version: DATA_HOME_LAYOUT_VERSION + 1, createdAt: '' })
    );
    expectProfileError(() => ensureDataHome(home), 'layout-version');
  });

  it('refuses a malformed layout file', () => {
    const home = makeTemp();
    fs.writeFileSync(path.join(home, 'layout.json'), '{not json');
    expectProfileError(() => readDataHomeLayout(home), 'invalid-layout');
  });

  it('initializes the production subtree without development extras', () => {
    const home = makeTemp();
    const paths = ensureProfileData(home, 'production', { appVersion: '1.2.3' });

    for (const target of [
      paths.root,
      paths.userDataPath,
      paths.workspacePath,
      paths.manifestPath,
    ]) {
      expect(fs.existsSync(target)).toBe(true);
    }
    expect(fs.existsSync(paths.archivePath ?? path.join(paths.root, 'archive'))).toBe(false);
    expect(
      fs.existsSync(paths.extensionProfilePath ?? path.join(paths.root, 'extension-profile'))
    ).toBe(false);
    expect(readProfileManifest(home, 'production')?.appVersion).toBe('1.2.3');
    expect(readWorkspaceMarker(paths.workspacePath)?.profile).toBe('production');
  });

  it('initializes the development subtree with archive and extension profile', () => {
    const home = makeTemp();
    const paths = ensureProfileData(home, 'development');
    expect(fs.existsSync(paths.archivePath!)).toBe(true);
    expect(fs.existsSync(paths.extensionProfilePath!)).toBe(true);
    expect(readWorkspaceMarker(paths.workspacePath)?.profile).toBe('development');
  });

  it('is idempotent for the same profile', () => {
    const home = makeTemp();
    ensureProfileData(home, 'development');
    expect(() => ensureProfileData(home, 'development')).not.toThrow();
  });

  it('refuses a workspace marked for another profile', () => {
    const home = makeTemp();
    const paths = ensureProfileData(home, 'development');
    writeWorkspaceMarker(paths.workspacePath, 'production');
    expectProfileError(() => ensureProfileData(home, 'development'), 'marker-mismatch');
  });
});

describe('workspace markers', () => {
  it('returns null when no marker exists', () => {
    expect(readWorkspaceMarker(makeTemp())).toBeNull();
  });

  it('round-trips a marker', () => {
    const workspace = makeTemp();
    writeWorkspaceMarker(workspace, 'test');
    const marker = readWorkspaceMarker(workspace);
    expect(marker?.profile).toBe('test');
    expect(typeof marker?.createdAt).toBe('string');
  });

  it('refuses a malformed marker', () => {
    const workspace = makeTemp();
    fs.writeFileSync(path.join(workspace, WORKSPACE_MARKER_FILE), JSON.stringify({ profile: 'x' }));
    expectProfileError(() => readWorkspaceMarker(workspace), 'invalid-marker');
  });
});

describe('workspace admission matrix', () => {
  it('adopts an unmarked workspace for production', () => {
    const workspace = makeTemp();
    const result = assertWorkspaceAdmitted({ workspacePath: workspace, profile: 'production' });
    expect(result.marker).toBeNull();
    expect(result.adopted).toBe(true);
  });

  it('accepts a production-marked workspace for production', () => {
    const workspace = makeTemp();
    writeWorkspaceMarker(workspace, 'production');
    const result = assertWorkspaceAdmitted({ workspacePath: workspace, profile: 'production' });
    expect(result.adopted).toBe(false);
    expect(result.marker?.profile).toBe('production');
  });

  it('rejects a development-marked workspace for production', () => {
    const workspace = makeTemp();
    writeWorkspaceMarker(workspace, 'development');
    expectProfileError(
      () => assertWorkspaceAdmitted({ workspacePath: workspace, profile: 'production' }),
      'marker-mismatch'
    );
  });

  it('accepts a development workspace inside the development subtree', () => {
    const home = makeTemp();
    const paths = ensureProfileData(home, 'development');
    const result = assertWorkspaceAdmitted({
      workspacePath: paths.workspacePath,
      profile: 'development',
      dataHome: home,
    });
    expect(result.marker?.profile).toBe('development');
  });

  it('rejects a workspace inside the development subtree without a marker', () => {
    const home = makeTemp();
    const workspace = path.join(home, 'development', 'unmarked');
    fs.mkdirSync(workspace, { recursive: true });
    expectProfileError(
      () =>
        assertWorkspaceAdmitted({
          workspacePath: workspace,
          profile: 'development',
          dataHome: home,
        }),
      'marker-missing'
    );
  });

  it('rejects a development workspace outside the development subtree', () => {
    const home = makeTemp();
    const workspace = makeTemp();
    writeWorkspaceMarker(workspace, 'development');
    expectProfileError(
      () =>
        assertWorkspaceAdmitted({
          workspacePath: workspace,
          profile: 'development',
          dataHome: home,
        }),
      'containment'
    );
  });

  it('rejects a symlink that escapes the development subtree', () => {
    const home = makeTemp();
    const outside = makeTemp();
    const devRoot = path.join(home, 'development');
    fs.mkdirSync(devRoot, { recursive: true });

    const escaped = path.join(devRoot, 'escaped');
    fs.symlinkSync(outside, escaped, 'dir');
    writeWorkspaceMarker(outside, 'development');

    expectProfileError(
      () =>
        assertWorkspaceAdmitted({
          workspacePath: escaped,
          profile: 'development',
          dataHome: home,
        }),
      'containment'
    );
  });

  it('requires a data home for development admission', () => {
    const workspace = makeTemp();
    writeWorkspaceMarker(workspace, 'development');
    expectProfileError(
      () => assertWorkspaceAdmitted({ workspacePath: workspace, profile: 'development' }),
      'missing-data-home'
    );
  });

  it('accepts a test workspace inside the temporary directory', () => {
    const workspace = makeTemp();
    writeWorkspaceMarker(workspace, 'test');
    const result = assertWorkspaceAdmitted({
      workspacePath: workspace,
      profile: 'test',
      tmpDir: os.tmpdir(),
    });
    expect(result.marker?.profile).toBe('test');
  });

  it('rejects a test workspace outside the temporary directory', () => {
    const workspace = path.join(makeTemp(), 'nested');
    fs.mkdirSync(workspace, { recursive: true });
    writeWorkspaceMarker(workspace, 'test');
    expectProfileError(
      () =>
        assertWorkspaceAdmitted({
          workspacePath: workspace,
          profile: 'test',
          tmpDir: '/definitely-not-a-temp-root',
        }),
      'containment'
    );
  });

  it('rejects a production-marked workspace for test', () => {
    const workspace = makeTemp();
    writeWorkspaceMarker(workspace, 'production');
    expectProfileError(
      () => assertWorkspaceAdmitted({ workspacePath: workspace, profile: 'test' }),
      'marker-mismatch'
    );
  });
});
