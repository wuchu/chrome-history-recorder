import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ProfileIsolationError } from 'vfs';
import { buildBackendSpawnEnv } from '../src/backend/env';
import {
  prepareDesktopUserData,
  resolveDesktopProfile,
  verifyBackendProfile,
} from '../src/profile';

const tempDirs: string[] = [];

function makeTemp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-profile-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('desktop profile bootstrap', () => {
  it('defaults an unpackaged desktop to development', () => {
    const home = makeTemp();
    const context = resolveDesktopProfile({ env: { BMR_HOME: home }, isPackaged: false });

    expect(context.profile).toBe('development');
    expect(context.isDevelopment).toBe(true);
    expect(context.dataHomePath).toBe(home);
    expect(context.paths.userDataPath).toBe(path.join(home, 'development', 'user-data'));
    expect(context.paths.workspacePath).toBe(path.join(home, 'development', 'workspace'));
    expect(context.ports).toEqual({ ws: 18775, http: 18776, bridge: 18778 });
    expect(context.appName).toBe('Capture Browser (Development)');
  });

  it('defaults a packaged desktop to production without a suffix', () => {
    const home = makeTemp();
    const context = resolveDesktopProfile({ env: { BMR_HOME: home }, isPackaged: true });

    expect(context.profile).toBe('production');
    expect(context.isDevelopment).toBe(false);
    expect(context.ports).toEqual({ ws: 18765, http: 18766, bridge: 18768 });
    expect(context.appName).toBe('Capture Browser');
  });

  it('honors an explicit test profile', () => {
    const home = makeTemp();
    const context = resolveDesktopProfile({
      env: { BMR_HOME: home, BMR_PROFILE: 'test' },
      isPackaged: false,
    });

    expect(context.profile).toBe('test');
    expect(context.ports).toEqual({ ws: 0, http: 0, bridge: 0 });
    expect(context.appName).toBe('Capture Browser (Test)');
  });

  it('refuses production from an unpackaged desktop without the double opt-in', () => {
    const home = makeTemp();
    try {
      resolveDesktopProfile({
        env: { BMR_HOME: home, BMR_PROFILE: 'production' },
        isPackaged: false,
      });
      throw new Error('expected profile resolution to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(ProfileIsolationError);
      expect((error as ProfileIsolationError).code).toBe('opt-in-required');
    }
  });

  it('creates the userData directory with owner-only permissions', () => {
    const home = makeTemp();
    const context = resolveDesktopProfile({ env: { BMR_HOME: home }, isPackaged: false });

    const userData = prepareDesktopUserData(context);
    expect(fs.existsSync(userData)).toBe(true);
    if (process.platform !== 'win32') {
      expect(fs.statSync(userData).mode & 0o777).toBe(0o700);
    }
  });
});

describe('backend handshake profile verification', () => {
  it('accepts a matching profile', () => {
    expect(verifyBackendProfile('development', 'development')).toBeNull();
  });

  it('reports a mismatch with both profiles', () => {
    const message = verifyBackendProfile('development', 'production');
    expect(message).toContain('development');
    expect(message).toContain('production');
  });

  it('reports a missing profile', () => {
    expect(verifyBackendProfile('development', undefined)).toContain('did not report');
    expect(verifyBackendProfile('development', '')).toContain('did not report');
  });
});

describe('backend spawn environment', () => {
  it('passes the resolved profile, data home, ports, and node path', () => {
    const env = buildBackendSpawnEnv({
      profile: 'development',
      dataHomePath: '/data/bmr',
      wsPort: 18775,
      httpPort: 18776,
      baseEnv: { NODE_PATH: '/existing', PATH: '/bin' },
      sqliteModule: '/native/sqlite.node',
      nodePath: '/backend/deps',
    });

    expect(env).toMatchObject({
      BMR_PROFILE: 'development',
      BMR_HOME: '/data/bmr',
      VFS_WS_PORT: '18775',
      VFS_HTTP_PORT: '18776',
      VFS_SQLITE_MODULE: '/native/sqlite.node',
      PATH: '/bin',
    });
    expect(env.NODE_PATH).toBe(['/backend/deps', '/existing'].join(path.delimiter));
    expect(env.BMR_ALLOW_REAL_DATA).toBeUndefined();
  });

  it('forwards the production double opt-in only from a packaged host', () => {
    const base = {
      profile: 'production' as const,
      dataHomePath: '/data/bmr',
      wsPort: 18765,
      httpPort: 18766,
      baseEnv: {},
    };

    expect(buildBackendSpawnEnv({ ...base, allowRealData: true }).BMR_ALLOW_REAL_DATA).toBe('1');
    expect(buildBackendSpawnEnv({ ...base, allowRealData: false }).BMR_ALLOW_REAL_DATA).toBe(
      undefined
    );
    expect(
      buildBackendSpawnEnv({
        ...base,
        profile: 'development',
        allowRealData: true,
      }).BMR_ALLOW_REAL_DATA
    ).toBeUndefined();
  });
});
