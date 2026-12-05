/**
 * VFS Service - WebSocket Server Module
 *
 * Provides WebSocket endpoint for API calls and real-time events.
 */
import { VFSAPI } from './api';
import { type DataProfile } from './profile';
import { type ExternalHandler } from './dispatcher';
/**
 * WebSocket Server configuration
 */
export interface WebSocketServerConfig {
    port: number;
    host?: string;
    /**
     * When set, every connection must identify itself with
     * `?profile=<kind>` matching this value.
     */
    profile?: DataProfile;
}
/** Close code used when the client profile does not match the server profile. */
export declare const PROFILE_MISMATCH_CLOSE_CODE = 4403;
/**
 * WebSocket Server class
 */
export declare class VFSSWebSocketServer {
    private server;
    private api;
    private dispatcher;
    private clients;
    private heartbeatInterval;
    private port;
    private workspacePath;
    private profile;
    constructor(api: VFSAPI, workspacePath: string, config: WebSocketServerConfig, external?: ExternalHandler);
    /**
     * Setup WebSocket server handlers
     */
    private setupServer;
    /**
     * Verify the client-declared profile before the connection joins the client
     * set, sends a confirmation, or dispatches any RPC.
     */
    private admitConnection;
    /**
     * Handle new WebSocket connection
     */
    private handleConnection;
    /**
     * Handle WebSocket message
     */
    private handleMessage;
    /**
     * Handle WebSocket disconnect
     */
    private handleDisconnect;
    /**
     * Send message to WebSocket client
     */
    private sendMessage;
    /**
     * Broadcast message to all connected clients
     */
    broadcast(message: unknown): void;
    /**
     * Broadcast an app-originated event using the extension's event envelope.
     */
    broadcastEvent(event: string, data: unknown): void;
    /**
     * Start heartbeat mechanism
     */
    private startHeartbeat;
    /**
     * Stop heartbeat mechanism
     */
    private stopHeartbeat;
    /**
     * Close WebSocket server
     */
    close(): void;
    /**
     * Get the bound port (useful when listening on port 0).
     */
    getPort(): number;
    /**
     * Get connected clients count
     */
    getClientCount(): number;
}
/**
 * Create WebSocket server
 */
export declare function createWebSocketServer(api: VFSAPI, workspacePath: string, config: WebSocketServerConfig, external?: ExternalHandler): VFSSWebSocketServer;
//# sourceMappingURL=websocket-server.d.ts.map