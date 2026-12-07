/**
 * Localized rendering for workspace-path rejections.
 *
 * The app returns a stable `code` plus the values it interpolated into its
 * Chinese message, so the renderer can rebuild the same rejection in the active
 * interface locale without parsing prose.
 */
import type { MessageKey, MessageParams } from 'i18n';
import type { WorkspaceErrorCode, WorkspacePathUpdateResult } from './types';

export type WorkspaceTranslate = (key: MessageKey, params?: MessageParams) => string;

const WORKSPACE_ERROR_KEYS: Record<WorkspaceErrorCode, MessageKey> = {
  'invalid-path': 'workspaceError.invalid-path',
  'forbidden-path': 'workspaceError.forbidden-path',
  'parent-missing': 'workspaceError.parent-missing',
  'not-writable': 'workspaceError.not-writable',
  'not-a-directory': 'workspaceError.not-a-directory',
  'not-a-workspace': 'workspaceError.not-a-workspace',
  'volume-missing': 'workspaceError.volume-missing',
  'override-active': 'workspaceError.override-active',
  'profile-mismatch': 'workspaceError.profile-mismatch',
  'profile-containment': 'workspaceError.profile-containment',
  'missing-data-home': 'workspaceError.missing-data-home',
};

export function workspaceErrorMessage(
  result: WorkspacePathUpdateResult,
  t: WorkspaceTranslate
): string {
  if (result.code) return t(WORKSPACE_ERROR_KEYS[result.code], result.params);
  return result.error ?? t('settings.workspaceSaveFailed');
}
