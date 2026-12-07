import { describe, expect, it, vi } from 'vitest';
import { createAppExternalHandler, type AppHandlerDependencies } from '../src/handlers';
import { WorkspaceConfigError, type WorkspaceInfo } from '../src/workspace-config';

const workspaceInfo: WorkspaceInfo = {
  path: '/current/workspace',
  defaultPath: '/default/workspace',
  source: 'config',
};

function createHandler(setPath: (target: string) => { pendingPath: string }) {
  const workspace = {
    getInfo: vi.fn(() => workspaceInfo),
    setPath: vi.fn(setPath),
  };

  const handler = createAppExternalHandler({
    api: {} as AppHandlerDependencies['api'],
    vision: {} as AppHandlerDependencies['vision'],
    store: {} as AppHandlerDependencies['store'],
    events: {} as AppHandlerDependencies['events'],
    workspace,
    workspacePath: '/tmp/workspace',
  });

  return { handler, workspace };
}

describe('app workspace handlers', () => {
  it('returns enriched workspace information', async () => {
    const { handler } = createHandler(() => ({ pendingPath: '/next' }));
    await expect(handler('getWorkspaceConfig', {})).resolves.toEqual(workspaceInfo);
  });

  it('saves a workspace path and reports that a restart is required', async () => {
    const { handler, workspace } = createHandler(() => ({ pendingPath: '/next/workspace' }));

    await expect(handler('setWorkspacePath', { path: '  /next/workspace  ' })).resolves.toEqual({
      success: true,
      restartRequired: true,
      pendingPath: '/next/workspace',
    });
    expect(workspace.setPath).toHaveBeenCalledWith('/next/workspace');
  });

  it('returns structured validation failures with code and params', async () => {
    const { handler } = createHandler(() => {
      throw new WorkspaceConfigError('not-a-workspace', '目标目录非空且不是已有工作区', {
        path: '/bad',
      });
    });

    await expect(handler('setWorkspacePath', { path: '/bad' })).resolves.toEqual({
      success: false,
      error: '目标目录非空且不是已有工作区',
      code: 'not-a-workspace',
      params: { path: '/bad' },
    });
  });

  it('rethrows errors that are not workspace rejections', async () => {
    const { handler } = createHandler(() => {
      throw new Error('disk on fire');
    });

    await expect(handler('setWorkspacePath', { path: '/bad' })).rejects.toThrow('disk on fire');
  });

  it('falls through for methods owned by the storage layer', async () => {
    const { handler } = createHandler(() => ({ pendingPath: '/next' }));
    await expect(handler('getStats', {})).resolves.toBeUndefined();
  });
});
