"use strict";
/**
 * App Entry Point
 *
 * Composition root for the long-running backend: storage, AI, configuration,
 * and the WebSocket/HTTP transport that serves the extension.
 */
Object.defineProperty(exports, "__esModule", { value: true });
const vfs_1 = require("vfs");
const ai_1 = require("ai");
const config_store_1 = require("./config-store");
const event_bus_1 = require("./event-bus");
const handlers_1 = require("./handlers");
const startup_banner_1 = require("./startup-banner");
const media_storage_1 = require("./media-storage");
const workspace_config_1 = require("./workspace-config");
const MAX_UPLOAD_SIZE = process.env.VFS_MAX_UPLOAD_SIZE
    ? parseInt(process.env.VFS_MAX_UPLOAD_SIZE, 10)
    : undefined;
function sourceDomainOf(sourceUrl) {
    if (!sourceUrl)
        return null;
    try {
        const host = new URL(sourceUrl).hostname.toLowerCase();
        return host.startsWith('www.') ? host.slice(4) : host;
    }
    catch {
        return null;
    }
}
async function main() {
    let profile;
    let dataHomePath;
    try {
        profile = (0, vfs_1.resolveProfile)({ env: process.env });
        dataHomePath = (0, vfs_1.resolveDataHome)(process.env);
    }
    catch (error) {
        console.error(`无法确定数据配置 (profile)：${error instanceof Error ? error.message : String(error)}`);
        process.exit(1);
    }
    const ports = (0, vfs_1.defaultPorts)(profile, 'standalone');
    const websocketPort = process.env.VFS_WS_PORT ? parseInt(process.env.VFS_WS_PORT, 10) : ports.ws;
    const httpPort = process.env.VFS_HTTP_PORT ? parseInt(process.env.VFS_HTTP_PORT, 10) : ports.http;
    const resolution = (0, workspace_config_1.resolveWorkspace)(process.argv.slice(2), { profile, dataHome: dataHomePath });
    let workspacePath;
    try {
        workspacePath = (0, workspace_config_1.prepareWorkspaceAtStartup)(resolution);
    }
    catch (error) {
        console.error((0, workspace_config_1.formatWorkspaceStartupError)(resolution, error));
        process.exit(1);
    }
    const activeResolution = { ...resolution, workspacePath };
    let db;
    try {
        db = new vfs_1.SQLiteDatabase(workspacePath);
    }
    catch (error) {
        console.error((0, workspace_config_1.formatWorkspaceStartupError)(activeResolution, error));
        process.exit(1);
    }
    const store = new config_store_1.ConfigStore(workspacePath);
    store.load();
    const storageInfo = (0, media_storage_1.mediaStorageInfo)(workspacePath, store.get().mediaStoragePath);
    if (!storageInfo.available) {
        console.error(`[App] Media storage unavailable: ${storageInfo.error ?? 'unknown error'} (${storageInfo.path})`);
    }
    const blobStorage = new vfs_1.BlobStorage(workspacePath, storageInfo.custom ? { blobRoot: storageInfo.path } : {});
    const thumbnailStorage = new vfs_1.ThumbnailStorage(workspacePath);
    const api = new vfs_1.VFSAPI(db, blobStorage, thumbnailStorage, workspacePath);
    const events = new event_bus_1.EventBus();
    const ai = new ai_1.OllamaClient({
        endpoint: store.get().ollamaEndpoint,
        model: store.get().visionModel,
        language: store.get().language,
        promptTemplates: store.get().promptTemplates,
        maxConcurrency: store.get().ollamaMaxConcurrency,
        // Vision generation on larger local models routinely exceeds one minute.
        timeout: 180_000,
        media: {
            getMediaInfo: (hash) => {
                const metadata = api.getMetadata(hash);
                if (!metadata || metadata.is_deleted === 1)
                    return null;
                return { mimeType: metadata.mime_type };
            },
            getDecodableImageMimeTypes: () => api.getDecodableImageMimeTypes(),
            getThumbnail: (hash, size) => api.getThumbnail({ hash, size }),
            getFile: (hash) => api.getFile(hash),
            getTagVocabulary: (limit) => api.getTagVocabulary({ limit }),
        },
    });
    const external = (0, handlers_1.createAppExternalHandler)({
        api,
        ai,
        store,
        events,
        workspace: {
            getInfo: () => (0, workspace_config_1.getWorkspaceInfo)(activeResolution),
            setPath: (target) => (0, workspace_config_1.updateWorkspacePath)(target, activeResolution),
        },
        workspacePath,
    });
    const wsServer = (0, vfs_1.createWebSocketServer)(api, workspacePath, { port: websocketPort, profile }, external);
    const httpServer = (0, vfs_1.createHTTPServer)(api, {
        port: httpPort,
        host: '127.0.0.1',
        maxUploadSize: MAX_UPLOAD_SIZE,
        profile,
        websocketPort,
    });
    // All app events flow to the extension through the vfs transport.
    events.subscribe((event, data) => {
        wsServer.broadcastEvent(event, data);
    });
    // Auto-enqueue AI work and announce captured or restored files on ingest.
    api.setIngestHook((result) => {
        if (result.restored) {
            events.emit('file:restored', {
                hash: result.hash,
                restoredAt: new Date().toISOString(),
            });
        }
        else {
            events.emit('file:captured', {
                hash: result.hash,
                mimeType: result.mimeType,
                size: result.size,
                duplicate: false,
                sourceUrl: result.sourceUrl ?? null,
                sourceDomain: sourceDomainOf(result.sourceUrl),
                capturedAt: result.capturedAt,
            });
        }
    });
    const applyConfig = (next) => {
        ai.updateConfig({
            endpoint: next.ollamaEndpoint,
            model: next.visionModel,
            language: next.language,
            promptTemplates: next.promptTemplates,
            maxConcurrency: next.ollamaMaxConcurrency,
        });
    };
    store.onChange((next) => {
        applyConfig(next);
        events.emit('config:updated', next);
    });
    ai.onStatus((available) => events.emit('ollama:status', { available }));
    ai.startPeriodicHealthCheck(30000);
    const available = await ai.checkHealth();
    if (available) {
        try {
            if (!store.get().visionModel) {
                const { models, selectedModel, changed } = await ai.selectAvailableModel();
                if (selectedModel && changed) {
                    // Runtime-derived, not user-authoritative: allow legacy migration.
                    store.updateRuntime({ visionModel: selectedModel });
                }
                events.emit('ollama:models', {
                    models,
                    selectedModel: selectedModel ?? store.get().visionModel,
                    changed,
                });
            }
            else {
                const models = await ai.listModels();
                events.emit('ollama:models', {
                    models,
                    selectedModel: store.get().visionModel,
                    changed: false,
                });
            }
        }
        catch (error) {
            console.warn('[App] Ollama model discovery failed:', error);
        }
    }
    // The separate classify/rename queue is retired. Preserve its records but
    // mark unfinished rows skipped so they are never claimed again.
    try {
        const { count } = api.markTasksSkippedByType({
            taskTypes: ['classify', 'rename'],
            error: 'AI 任务已迁移到自动任务',
        });
        if (count > 0) {
            console.error(`[App] Marked ${count} legacy AI task(s) as skipped`);
        }
    }
    catch (error) {
        console.warn('[App] Failed to migrate legacy AI tasks:', error);
    }
    // The media archive module is retired; unfinished archive tasks are kept as
    // skipped history but are never claimed again.
    try {
        const { count } = api.markTasksSkippedByType({
            taskTypes: ['archive'],
            error: '媒体归档已移除',
        });
        if (count > 0) {
            console.error(`[App] Marked ${count} legacy archive task(s) as skipped`);
        }
    }
    catch (error) {
        console.warn('[App] Failed to migrate legacy archive tasks:', error);
    }
    const shutdown = () => {
        console.error('\nShutting down app...');
        ai.stopPeriodicHealthCheck();
        wsServer.close();
        httpServer.close();
        db.close();
        process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    for (const line of (0, startup_banner_1.formatStartupBanner)({
        profile,
        dataHomePath,
        workspacePath,
        source: resolution.source,
        websocketPort,
        httpPort,
    })) {
        console.error(line);
    }
    await new Promise(() => { });
}
main().catch((error) => {
    console.error(`Fatal error: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
});
//# sourceMappingURL=index.js.map