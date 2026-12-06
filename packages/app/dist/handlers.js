"use strict";
/**
 * App-owned RPC handlers.
 *
 * These are merged into the vfs dispatcher ahead of the storage method table,
 * giving the extension app-level configuration, media processing, and Ollama
 * calls over the same WebSocket connection.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.createAppExternalHandler = createAppExternalHandler;
const media_processing_1 = require("./media-processing");
const media_storage_1 = require("./media-storage");
function createAppExternalHandler(dependencies) {
    const { api, ai, store, events, workspace, workspacePath } = dependencies;
    return async (method, params) => {
        switch (method) {
            case 'getConfig':
                return store.get();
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
                const { pendingPath } = workspace.setPath(target);
                return { success: true, restartRequired: true, pendingPath };
            }
            case 'getMediaStorageInfo':
                return (0, media_storage_1.mediaStorageInfo)(workspacePath, store.get().mediaStoragePath);
            case 'setMediaStoragePath': {
                if (typeof params.path !== 'string') {
                    return { success: false, error: '媒体存储目录必须是字符串' };
                }
                const target = params.path.trim();
                const validationError = (0, media_storage_1.validateMediaStorageDirectory)(target);
                if (validationError)
                    return { success: false, error: validationError };
                const previous = store.get().mediaStoragePath;
                if (target !== previous)
                    store.update({ mediaStoragePath: target });
                return {
                    success: true,
                    mediaStoragePath: target,
                    defaultPath: (0, media_storage_1.defaultMediaStoragePath)(workspacePath),
                    restartRequired: target !== previous,
                };
            }
            case 'updateConfig': {
                const config = store.update((params.updates ?? {}));
                return { success: true, config };
            }
            case 'migrateConfig': {
                const imported = store.importLegacy((params.config ?? {}));
                return { imported, config: store.get() };
            }
            case 'listOllamaModels': {
                const models = await ai.listModels();
                return {
                    models,
                    selectedModel: store.get().visionModel,
                    changed: false,
                };
            }
            case 'checkOllamaHealth': {
                const available = await ai.checkHealth();
                return { available };
            }
            case 'isOllamaAvailable':
                return { available: ai.isAvailable() };
            case 'processMedia':
                return (0, media_processing_1.processMediaBatch)({ api, ai, events }, params);
            default:
                return undefined;
        }
    };
}
//# sourceMappingURL=handlers.js.map