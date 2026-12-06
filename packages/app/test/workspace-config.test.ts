import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { readWorkspaceMarker, writeWorkspaceMarker } from 'vfs';
import {
  WorkspaceConfigError,
  formatWorkspaceStartupError,
  getLauncherConfigPath,
  getWorkspaceInfo,
  prepareWorkspaceAtStartup,
  readLauncherConfig,
  resolveWorkspace,
  updateWorkspacePath,
  validateWorkspaceTarget,
  writeLauncherConfig,
  type WorkspaceResolution,
} from '../src/workspace-config';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'workspace-config-'));
  tempDirs.push(dir);
  return dir;
}

function makeDataHome(): string {
  return path.join(makeTempDir(), 'home');
}

function workspaceResolution(
  workspacePath: string,
  launcherConfigPath: string,
  dataHomePath: string,
  source: WorkspaceResolution['source'] = 'config',
  profile: WorkspaceResolution['profile'] = 'development'
): WorkspaceResolution {
  return {
    workspacePath,
    defaultPath: path.join(dataHomePath, profile, 'workspace'),
    source,
    launcherConfigPath,
    profile,
    dataHomePath,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tempDirs.splice(0)) {
    try {
      fs.chmodSync(dir, 0o755);
    } catch {
      // ignore
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('launcher configuration', () => {
  it('lives under the profile subtree on every platform', () => {
    expect(getLauncherConfigPath({ dataHome: '/data', profile: 'development' })).toBe(
      path.join('/data', 'development', 'launcher.json')
    );
    expect(
      getLauncherConfigPath({ dataHome: '/data', profile: 'production', platform: 'win32' })
    ).toBe(path.join('/data', 'production', 'launcher.json'));
    expect(getLauncherConfigPath({ launcherConfigPath: '/custom/launcher.json' })).toBe(
      '/custom/launcher.json'
    );
  });

  it('writes and reads the profile-scoped launcher atomically', () => {
    const dir = makeTempDir();
    const configPath = path.join(dir, 'nested', 'launcher.json');

    writeLauncherConfig('/media/workspace', 'production', configPath);

    expect(JSON.parse(fs.readFileSync(configPath, 'utf-8'))).toEqual({
      version: 1,
      workspacePath: '/media/workspace',
      profile: 'production',
    });
    expect(readLauncherConfig(configPath)).toEqual({
      version: 1,
      workspacePath: '/media/workspace',
      profile: 'production',
    });
    expect(fs.readdirSync(path.dirname(configPath))).toEqual(['launcher.json']);
    if (process.platform !== 'win32') {
      expect(fs.statSync(configPath).mode & 0o777).toBe(0o600);
    }
  });

  it('ignores a launcher owned by another profile', () => {
    const dir = makeTempDir();
    const configPath = path.join(dir, 'launcher.json');
    writeLauncherConfig('/media/workspace', 'production', configPath);

    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(readLauncherConfig(configPath, 'development')).toBeNull();
  });

  it('treats missing and malformed configuration as unconfigured', () => {
    const dir = makeTempDir();
    expect(readLauncherConfig(path.join(dir, 'missing.json'))).toBeNull();

    const malformed = path.join(dir, 'malformed.json');
    fs.writeFileSync(malformed, '{not json');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(readLauncherConfig(malformed)).toBeNull();

    const empty = path.join(dir, 'empty.json');
    fs.writeFileSync(empty, JSON.stringify({ version: 1 }));
    expect(readLauncherConfig(empty)).toBeNull();

    const legacy = path.join(dir, 'legacy.json');
    fs.writeFileSync(legacy, JSON.stringify({ version: 1, workspacePath: '/legacy' }));
    expect(readLauncherConfig(legacy)).toBeNull();
  });
});

describe('resolveWorkspace', () => {
  it('falls back to the profile default workspace', () => {
    const dataHome = makeDataHome();
    const resolution = resolveWorkspace([], {
      env: {},
      dataHome,
      profile: 'development',
      launcherConfigPath: path.join(dataHome, 'development', 'launcher.json'),
    });

    expect(resolution.source).toBe('default');
    expect(resolution.profile).toBe('development');
    expect(resolution.dataHomePath).toBe(dataHome);
    expect(resolution.workspacePath).toBe(path.join(dataHome, 'development', 'workspace'));
  });

  it('uses the launcher configuration when no override is present', () => {
    const dataHome = makeDataHome();
    const configPath = path.join(dataHome, 'development', 'launcher.json');
    writeLauncherConfig('/launcher/workspace', 'development', configPath);

    const resolution = resolveWorkspace([], {
      env: {},
      dataHome,
      profile: 'development',
      launcherConfigPath: configPath,
    });
    expect(resolution.source).toBe('config');
    expect(resolution.workspacePath).toBe('/launcher/workspace');
  });

  it('expands a tilde in the launcher configuration', () => {
    const dataHome = makeDataHome();
    const configPath = path.join(dataHome, 'development', 'launcher.json');
    writeLauncherConfig('~/media', 'development', configPath);

    const resolution = resolveWorkspace([], {
      env: {},
      dataHome,
      profile: 'development',
      launcherConfigPath: configPath,
    });
    expect(resolution.workspacePath).toBe(path.join(os.homedir(), 'media'));
  });

  it('prefers environment and CLI over the launcher configuration', () => {
    const dataHome = makeDataHome();
    const configPath = path.join(dataHome, 'development', 'launcher.json');
    writeLauncherConfig('/launcher/workspace', 'development', configPath);

    const fromEnv = resolveWorkspace([], {
      env: { VFS_WORKSPACE: '/env/workspace' },
      dataHome,
      profile: 'development',
      launcherConfigPath: configPath,
    });
    expect(fromEnv.source).toBe('env');
    expect(fromEnv.workspacePath).toBe('/env/workspace');

    const fromCli = resolveWorkspace(['-w', '/cli/workspace'], {
      env: { VFS_WORKSPACE: '/env/workspace' },
      dataHome,
      profile: 'development',
      launcherConfigPath: configPath,
    });
    expect(fromCli.source).toBe('cli');
    expect(fromCli.workspacePath).toBe('/cli/workspace');
  });
});

describe('validateWorkspaceTarget', () => {
  it('rejects relative, root, home, and data-home paths', () => {
    expect(() => validateWorkspaceTarget('relative/path')).toThrow(WorkspaceConfigError);
    expect(() => validateWorkspaceTarget('/')).toThrow(WorkspaceConfigError);
    expect(() => validateWorkspaceTarget(os.homedir())).toThrow(WorkspaceConfigError);
    const dataHome = makeDataHome();
    expect(() => validateWorkspaceTarget(dataHome, { dataHome })).toThrow(/数据主页/);
  });

  it('rejects the current workspace and paths inside it', () => {
    const dir = makeTempDir();
    expect(() => validateWorkspaceTarget(dir, { currentPath: dir })).toThrow(/当前工作区/);
    expect(() => validateWorkspaceTarget(path.join(dir, 'blobs'), { currentPath: dir })).toThrow(
      /当前工作区/
    );
  });

  it('requires an existing writable parent', () => {
    expect(() => validateWorkspaceTarget('/nonexistent-parent-xyz/workspace')).toThrow(
      /父目录不存在/
    );
  });

  it('rejects a non-directory target', () => {
    const dir = makeTempDir();
    const file = path.join(dir, 'file.txt');
    fs.writeFileSync(file, 'x');
    expect(() => validateWorkspaceTarget(file)).toThrow(/不是目录/);
  });

  it('accepts empty directories, including .DS_Store or a marker only', () => {
    const dir = makeTempDir();
    expect(validateWorkspaceTarget(dir)).toBe(dir);

    const withDsStore = makeTempDir();
    fs.writeFileSync(path.join(withDsStore, '.DS_Store'), '');
    expect(validateWorkspaceTarget(withDsStore)).toBe(withDsStore);

    const marked = makeTempDir();
    writeWorkspaceMarker(marked, 'development');
    expect(validateWorkspaceTarget(marked)).toBe(marked);

    // `pnpm dev:setup` seeds config files before the first backend start.
    const seeded = makeTempDir();
    writeWorkspaceMarker(seeded, 'development');
    fs.writeFileSync(path.join(seeded, 'config.json'), '{}');
    expect(validateWorkspaceTarget(seeded)).toBe(seeded);
  });

  it('accepts an existing workspace and rejects other non-empty directories', () => {
    const existing = makeTempDir();
    fs.writeFileSync(path.join(existing, 'vfs.db'), '');
    expect(validateWorkspaceTarget(existing)).toBe(existing);

    const nonWorkspace = makeTempDir();
    fs.writeFileSync(path.join(nonWorkspace, 'random.txt'), 'x');
    expect(() => validateWorkspaceTarget(nonWorkspace)).toThrow(/不是已有工作区/);
  });

  it('reports an unmounted external volume on macOS', () => {
    expect(() =>
      validateWorkspaceTarget('/Volumes/definitely-not-mounted/workspace', {
        platform: 'darwin',
      })
    ).toThrow(/未挂载/);
  });

  it('rejects a read-only directory', () => {
    const dir = makeTempDir();
    const locked = path.join(dir, 'locked');
    fs.mkdirSync(locked);
    fs.chmodSync(locked, 0o555);

    try {
      expect(() => validateWorkspaceTarget(locked)).toThrow(/不可写/);
    } finally {
      fs.chmodSync(locked, 0o755);
    }
  });
});

describe('workspace info and updates', () => {
  it('reports profile, data home, and a pending path', () => {
    const dataHome = makeDataHome();
    const configPath = path.join(dataHome, 'development', 'launcher.json');
    const resolution = workspaceResolution('/current/workspace', configPath, dataHome);
    writeLauncherConfig('/next/workspace', 'development', configPath);

    expect(getWorkspaceInfo(resolution)).toEqual({
      path: '/current/workspace',
      defaultPath: resolution.defaultPath,
      source: 'config',
      profile: 'development',
      dataHomePath: dataHome,
      markerProfile: null,
      pendingPath: '/next/workspace',
    });
  });

  it('does not report a pending path under CLI or environment override', () => {
    const dataHome = makeDataHome();
    const configPath = path.join(dataHome, 'development', 'launcher.json');
    writeLauncherConfig('/next/workspace', 'development', configPath);

    const info = getWorkspaceInfo(
      workspaceResolution('/cli/workspace', configPath, dataHome, 'cli')
    );
    expect(info.pendingPath).toBeUndefined();
  });

  it('saves an admitted path and leaves the running workspace untouched', () => {
    const dataHome = makeDataHome();
    const configPath = path.join(dataHome, 'development', 'launcher.json');
    fs.mkdirSync(path.join(dataHome, 'development'), { recursive: true });
    const target = path.join(dataHome, 'development', 'next');
    const resolution = workspaceResolution(
      path.join(dataHome, 'development', 'current'),
      configPath,
      dataHome
    );

    const result = updateWorkspacePath(target, resolution);

    expect(result).toEqual({ pendingPath: target });
    expect(readLauncherConfig(configPath)).toEqual({
      version: 1,
      workspacePath: target,
      profile: 'development',
    });
    expect(resolution.workspacePath).toBe(path.join(dataHome, 'development', 'current'));
  });

  it('refuses to save a development workspace outside the subtree', () => {
    const dataHome = makeDataHome();
    const configPath = path.join(dataHome, 'development', 'launcher.json');
    fs.mkdirSync(path.join(dataHome, 'development'), { recursive: true });
    const outside = makeTempDir();
    const resolution = workspaceResolution(
      path.join(dataHome, 'development', 'current'),
      configPath,
      dataHome
    );

    expect(() => updateWorkspacePath(outside, resolution)).toThrow(/inside|containment|内部/);
    expect(readLauncherConfig(configPath)).toBeNull();
  });

  it('does not write the launcher config when validation fails', () => {
    const dataHome = makeDataHome();
    const configPath = path.join(dataHome, 'development', 'launcher.json');
    fs.mkdirSync(path.join(dataHome, 'development'), { recursive: true });
    const resolution = workspaceResolution(
      path.join(dataHome, 'development', 'current'),
      configPath,
      dataHome
    );
    writeLauncherConfig(path.join(dataHome, 'development', 'original'), 'development', configPath);

    expect(() => updateWorkspacePath('relative/path', resolution)).toThrow(WorkspaceConfigError);
    expect(readLauncherConfig(configPath)?.workspacePath).toBe(
      path.join(dataHome, 'development', 'original')
    );
  });

  it('rejects updates under CLI or environment override', () => {
    const dataHome = makeDataHome();
    const configPath = path.join(dataHome, 'development', 'launcher.json');
    fs.mkdirSync(path.join(dataHome, 'development'), { recursive: true });
    const target = path.join(dataHome, 'development', 'next');

    expect(() =>
      updateWorkspacePath(
        target,
        workspaceResolution('/cli/workspace', configPath, dataHome, 'cli')
      )
    ).toThrow(/启动参数|环境变量/);
    expect(() =>
      updateWorkspacePath(
        target,
        workspaceResolution('/env/workspace', configPath, dataHome, 'env')
      )
    ).toThrow(/启动参数|环境变量/);
  });
});

describe('startup preparation', () => {
  it('creates the profile subtree and default workspace directories', () => {
    const dataHome = makeDataHome();
    const configPath = path.join(dataHome, 'development', 'launcher.json');
    const resolution = workspaceResolution(
      path.join(dataHome, 'development', 'workspace'),
      configPath,
      dataHome,
      'default'
    );

    const prepared = prepareWorkspaceAtStartup(resolution);

    expect(prepared).toBe(resolution.workspacePath);
    expect(fs.existsSync(path.join(prepared, 'blobs'))).toBe(true);
    expect(fs.existsSync(path.join(prepared, 'thumbnails'))).toBe(true);
    expect(readWorkspaceMarker(prepared)?.profile).toBe('development');
    expect(fs.existsSync(path.join(dataHome, 'development', 'archive'))).toBe(true);
    expect(fs.existsSync(path.join(dataHome, 'development', 'extension-profile'))).toBe(true);
  });

  it('accepts a new workspace inside the development subtree', () => {
    const dataHome = makeDataHome();
    fs.mkdirSync(path.join(dataHome, 'development'), { recursive: true });
    const target = path.join(dataHome, 'development', 'custom');
    const resolution = workspaceResolution(
      target,
      path.join(dataHome, 'development', 'launcher.json'),
      dataHome,
      'cli'
    );

    expect(prepareWorkspaceAtStartup(resolution)).toBe(target);
    expect(readWorkspaceMarker(target)?.profile).toBe('development');
  });

  it('refuses a development workspace outside the subtree', () => {
    const dataHome = makeDataHome();
    const outside = makeTempDir();
    const resolution = workspaceResolution(
      outside,
      path.join(dataHome, 'development', 'launcher.json'),
      dataHome,
      'cli'
    );

    expect(() => prepareWorkspaceAtStartup(resolution)).toThrow(WorkspaceConfigError);
    expect(fs.existsSync(path.join(outside, 'blobs'))).toBe(false);
  });

  it('refuses a workspace marked for another profile', () => {
    const dataHome = makeDataHome();
    fs.mkdirSync(path.join(dataHome, 'development'), { recursive: true });
    const target = path.join(dataHome, 'development', 'production-copy');
    fs.mkdirSync(target);
    fs.writeFileSync(path.join(target, 'vfs.db'), '');
    writeWorkspaceMarker(target, 'production');

    const resolution = workspaceResolution(
      target,
      path.join(dataHome, 'development', 'launcher.json'),
      dataHome,
      'cli'
    );

    expect(() => prepareWorkspaceAtStartup(resolution)).toThrow(/production|development/);
  });

  it('adopts an unmarked production workspace', () => {
    const dataHome = makeDataHome();
    const target = makeTempDir();
    fs.writeFileSync(path.join(target, 'vfs.db'), '');
    const resolution = workspaceResolution(
      target,
      path.join(dataHome, 'production', 'launcher.json'),
      dataHome,
      'cli',
      'production'
    );

    expect(prepareWorkspaceAtStartup(resolution)).toBe(target);
    expect(readWorkspaceMarker(target)?.profile).toBe('production');
  });

  it('fails for a non-empty non-workspace directory', () => {
    const dataHome = makeDataHome();
    const target = makeTempDir();
    fs.writeFileSync(path.join(target, 'random.txt'), 'x');
    const resolution = workspaceResolution(
      target,
      path.join(dataHome, 'production', 'launcher.json'),
      dataHome,
      'cli',
      'production'
    );

    expect(() => prepareWorkspaceAtStartup(resolution)).toThrow(/不是已有工作区/);
  });

  it('formats a startup error with profile and recovery guidance', () => {
    const dataHome = makeDataHome();
    const resolution = workspaceResolution(
      '/missing/workspace',
      path.join(dataHome, 'development', 'launcher.json'),
      dataHome,
      'config'
    );
    const message = formatWorkspaceStartupError(
      resolution,
      new WorkspaceConfigError('parent-missing', '父目录不存在')
    );

    expect(message).toContain('/missing/workspace');
    expect(message).toContain('父目录不存在');
    expect(message).toContain('development');
    expect(message).toContain(dataHome);
    expect(message).toContain('launcher 配置');
    expect(message).toContain('--workspace');
    expect(message).toContain(resolution.defaultPath);
  });
});
