/**
 * App-owned RPC handlers.
 *
 * These are merged into the vfs dispatcher ahead of the storage method table,
 * giving the extension app-level configuration, media processing, and Ollama
 * calls over the same WebSocket connection.
 */
import type { ExternalHandler, VFSAPI } from 'vfs';
import type { OllamaClient } from 'ai';
import type { ConfigStore } from './config-store';
import type { EventBus } from './event-bus';
import type { WorkspaceInfo, WorkspaceUpdateResult } from './workspace-config';
export interface AppWorkspaceHandlers {
    getInfo(): WorkspaceInfo;
    setPath(target: string): WorkspaceUpdateResult;
}
export interface AppHandlerDependencies {
    api: VFSAPI;
    ai: OllamaClient;
    store: ConfigStore;
    events: EventBus;
    workspace: AppWorkspaceHandlers;
    workspacePath: string;
}
export declare function createAppExternalHandler(dependencies: AppHandlerDependencies): ExternalHandler;
//# sourceMappingURL=handlers.d.ts.map