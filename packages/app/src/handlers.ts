/**
 * App-owned RPC handlers.
 *
 * These are merged into the vfs dispatcher ahead of the storage method table,
 * giving the desktop app configuration and media processing over the same
 * WebSocket connection.
 */

import type { ExternalHandler, VFSAPI } from 'vfs';
import type { VisionClient } from './vision/client';
import type { ConfigStore } from './config-store';
import type { EventBus } from './event-bus';
import type { AppConfig } from './types';
import {
  WorkspaceConfigError,
  type WorkspaceInfo,
  type WorkspaceUpdateResult,
} from './workspace-config';
import { processMediaBatch, type ProcessMediaParams } from './media-processing';
import {
  defaultMediaStoragePath,
  mediaStorageInfo,
  validateMediaStorageDirectory,
} from './media-storage';

interface AppWorkspaceHandlers {
  getInfo(): WorkspaceInfo;
  setPath(target: string): WorkspaceUpdateResult;
}

export interface AppHandlerDependencies {
  api: VFSAPI;
  vision: VisionClient;
  store: ConfigStore;
  events: EventBus;
  workspace: AppWorkspaceHandlers;
  workspacePath: string;
}

export function createAppExternalHandler(dependencies: AppHandlerDependencies): ExternalHandler {
  const { api, vision, store, events, workspace, workspacePath } = dependencies;

  return async (method: string, params: Record<string, unknown>) => {
    switch (method) {
      case 'getConfig':
        return store.get();

      case 'getConfigStatus':
        return { config: store.get(), hasPersistedConfig: store.hasPersistedConfig() };

      case 'trashFile': {
        const hash = typeof params.hash === 'string' ? params.hash : '';
        const result = api.trashFile({ hash });
        if (result.success) {
          events.emit('file:trashed', { hash, deletedAt: new Date().toISOString() });
        }
        return result;
      }

      case 'restoreFile': {
        const hash = typeof params.hash === 'string' ? params.hash : '';
        const result = await api.restoreFile({ hash });
        if (result.success) {
          events.emit('file:restored', { hash, restoredAt: new Date().toISOString() });
        }
        return result;
      }

      case 'restoreAll': {
        const result = await api.restoreAll();
        events.emit('trash:restored-all', { count: result.count });
        return result;
      }

      case 'purgeFile': {
        const hash = typeof params.hash === 'string' ? params.hash : '';
        const result = await api.purgeFile({ hash });
        if (result.success) {
          events.emit('file:purged', { hash });
        }
        return result;
      }

      case 'emptyTrash': {
        const result = await api.emptyTrash();
        events.emit('trash:emptied', { count: result.count });
        return result;
      }

      case 'getWorkspaceConfig':
        return workspace.getInfo();

      case 'setWorkspacePath': {
        const target = typeof params.path === 'string' ? params.path.trim() : '';
        try {
          const { pendingPath } = workspace.setPath(target);
          return { success: true, restartRequired: true, pendingPath };
        } catch (error) {
          // Keep the Chinese message for logs, and carry the structured code
          // so the renderer can produce the same rejection in its own locale.
          if (error instanceof WorkspaceConfigError) {
            return {
              success: false,
              error: error.message,
              code: error.code,
              params: error.params,
            };
          }
          throw error;
        }
      }

      case 'getMediaStorageInfo':
        return mediaStorageInfo(workspacePath, store.get().mediaStoragePath);

      case 'setMediaStoragePath': {
        if (typeof params.path !== 'string') {
          return { success: false, error: '媒体存储目录必须是字符串' };
        }
        const target = params.path.trim();
        const validationError = validateMediaStorageDirectory(target);
        if (validationError) return { success: false, error: validationError };
        const previous = store.get().mediaStoragePath;
        if (target !== previous) store.update({ mediaStoragePath: target });
        return {
          success: true,
          mediaStoragePath: target,
          defaultPath: defaultMediaStoragePath(workspacePath),
          restartRequired: target !== previous,
        };
      }

      case 'updateConfig': {
        const config = store.update((params.updates ?? {}) as Partial<AppConfig>);
        return { success: true, config };
      }

      case 'migrateConfig': {
        const imported = store.importLegacy((params.config ?? {}) as Partial<AppConfig>);
        return { imported, config: store.get() };
      }

      case 'processMedia':
        return processMediaBatch({ api, vision, events }, params as ProcessMediaParams);

      default:
        return undefined;
    }
  };
}
