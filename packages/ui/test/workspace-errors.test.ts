import { describe, expect, it } from 'vitest';
import { SOURCE_LOCALE, translate, type Locale, type MessageKey, type MessageParams } from 'i18n';
import { workspaceErrorMessage } from '../src/console/workspace-errors';
import type { WorkspacePathUpdateResult } from '../src/console/types';

function translator(locale: Locale) {
  return (key: MessageKey, params?: MessageParams) => translate(locale, key, params);
}

function rejection(
  code: NonNullable<WorkspacePathUpdateResult['code']>,
  params?: Record<string, string>
): WorkspacePathUpdateResult {
  return { success: false, restartRequired: false, code, params };
}

describe('workspace rejection copy', () => {
  it('renders an English rejection with the interpolated path', () => {
    expect(
      workspaceErrorMessage(
        rejection('not-writable', { path: '/Volumes/Read Only' }),
        translator('en')
      )
    ).toBe('The target folder is not writable: /Volumes/Read Only');
  });

  it('renders the same zh-CN text the app produced before localization', () => {
    expect(
      workspaceErrorMessage(
        rejection('parent-missing', { parent: '/missing/parent' }),
        translator(SOURCE_LOCALE)
      )
    ).toBe('目标目录的父目录不存在：/missing/parent');
    expect(
      workspaceErrorMessage(
        rejection('volume-missing', { volume: '/Volumes/External' }),
        translator(SOURCE_LOCALE)
      )
    ).toBe('外置卷 /Volumes/External 未挂载');
  });

  it('falls back to the app diagnostic for unknown codes', () => {
    const result: WorkspacePathUpdateResult = {
      success: false,
      restartRequired: false,
      error: '旧版后端信息',
    };
    expect(workspaceErrorMessage(result, translator('en'))).toBe('旧版后端信息');
  });
});
