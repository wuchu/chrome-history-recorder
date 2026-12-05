"use strict";
/**
 * VFS Service - WebSocket Server Module
 *
 * Provides WebSocket endpoint for API calls and real-time events.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.VFSSWebSocketServer = exports.PROFILE_MISMATCH_CLOSE_CODE = void 0;
exports.createWebSocketServer = createWebSocketServer;
const ws_1 = require("ws");
const dispatcher_1 = require("./dispatcher");
/** Close code used when the client profile does not match the server profile. */
exports.PROFILE_MISMATCH_CLOSE_CODE = 4403;
/**
 * WebSocket Server class
 */
class VFSSWebSocketServer {
    server;
    api;
    dispatcher;
    clients = new Set();
    heartbeatInterval = null;
    port;
    workspacePath;
    profile;
    constructor(api, workspacePath, config, external) {
        this.api = api;
        this.dispatcher = (0, dispatcher_1.createDispatcher)(api, external);
        this.port = config.port;
        this.workspacePath = workspacePath;
        this.profile = config.profile ?? null;
        // Create WebSocket server
        this.server = new ws_1.WebSocketServer({
            port: config.port,
            host: config.host || 'localhost',
        });
        this.setupServer();
        this.startHeartbeat();
    }
    /**
     * Setup WebSocket server handlers
     */
    setupServer() {
        this.server.on('connection', (ws, req) => {
            this.handleConnection(ws, req);
        });
        this.server.on('error', (error) => {
            console.error(`WebSocket Server error: ${error.message}`);
        });
        console.error(`WebSocket Server listening on port ${this.port}`);
    }
    /**
     * Verify the client-declared profile before the connection joins the client
     * set, sends a confirmation, or dispatches any RPC.
     */
    admitConnection(ws, req) {
        if (!this.profile)
            return true;
        let requested = null;
        try {
            requested = new URL(req.url ?? '/', 'ws://localhost').searchParams.get('profile');
        }
        catch {
            requested = null;
        }
        if (requested === this.profile)
            return true;
        const reason = requested
            ? `Profile mismatch: client requested "${requested}" but this backend serves "${this.profile}"`
            : `Profile required: this backend serves "${this.profile}"; connect with ?profile=${this.profile}`;
        console.error(`WebSocket connection refused (${reason})`);
        ws.close(exports.PROFILE_MISMATCH_CLOSE_CODE, reason);
        return false;
    }
    /**
     * Handle new WebSocket connection
     */
    handleConnection(ws, req) {
        if (!this.admitConnection(ws, req)) {
            return;
        }
        this.clients.add(ws);
        ws.pingReceived = true; // Initialize as true
        // Send connection confirmation
        this.sendMessage(ws, {
            type: 'connected',
            profile: this.profile,
            workspacePath: this.workspacePath,
            timestamp: new Date().toISOString(),
        });
        // Broadcast VFS connected event
        this.broadcast({
            type: 'event',
            event: 'vfs:connected',
            data: {
                version: '1.0.0',
                profile: this.profile,
                workspacePath: this.workspacePath,
            },
            timestamp: new Date().toISOString(),
        });
        // Setup message handler
        ws.on('message', (data) => {
            this.handleMessage(ws, data);
        });
        // Setup close handler
        ws.on('close', () => {
            this.handleDisconnect(ws);
        });
        // Setup error handler
        ws.on('error', (error) => {
            console.error(`WebSocket client error: ${error.message}`);
            this.handleDisconnect(ws);
        });
        // Setup pong handler for heartbeat
        ws.on('pong', () => {
            ws.pingReceived = true;
        });
        console.error(`WebSocket client connected (${this.clients.size} total)`);
    }
    /**
     * Handle WebSocket message
     */
    async handleMessage(ws, data) {
        try {
            const message = JSON.parse(data.toString());
            // Handle heartbeat response
            if (message.type === 'heartbeat') {
                ws.pingReceived = true;
                return;
            }
            // Handle API request
            if (message.id !== undefined && message.method) {
                const request = {
                    id: message.id,
                    method: message.method,
                    params: message.params || {},
                };
                const response = await this.dispatcher(request);
                // Send API response
                this.sendMessage(ws, {
                    id: response.id,
                    success: response.success,
                    data: response.data,
                    error: response.error,
                });
                // Lifecycle events (trash/restore/purge) are emitted by the app through
                // the event bus, which forwards them to this server.
                const taskMutationMethods = new Set([
                    'enqueueClassification',
                    'enqueueTask',
                    'claimTasks',
                    'updateTaskStatus',
                    'requeueTask',
                    'requeueAll',
                    'recoverStaleProcessingTasks',
                    'retryFailedTasks',
                    'clearQueue',
                ]);
                if (response.success && taskMutationMethods.has(message.method)) {
                    // A zero-count recovery is a no-op; skip the broadcast so a
                    // startup/reconnect/alarm cycle does not emit a `queue:updated`
                    // storm when there are no stale tasks to recover.
                    const isNoopRecovery = message.method === 'recoverStaleProcessingTasks' &&
                        (response.data?.count ?? 0) === 0;
                    if (!isNoopRecovery) {
                        const queueStatus = this.api.getQueueStatus();
                        this.broadcast({
                            type: 'event',
                            event: 'queue:updated',
                            data: queueStatus,
                            timestamp: new Date().toISOString(),
                        });
                    }
                }
                const tagMutationMethods = new Set([
                    'applyClassification',
                    'renameTag',
                    'mergeTags',
                    'deleteTag',
                    'setTagPinned',
                ]);
                if (response.success && tagMutationMethods.has(message.method)) {
                    this.broadcast({
                        type: 'event',
                        event: 'tags:updated',
                        data: {
                            tags: this.api.listTags({ limit: 200 }),
                            counts: this.api.getTagCounts(),
                        },
                        timestamp: new Date().toISOString(),
                    });
                }
            }
        }
        catch (error) {
            const message = error instanceof Error ? error.message : 'Unknown error';
            console.error(`WebSocket message handling error: ${message}`);
            this.sendMessage(ws, {
                success: false,
                error: message,
            });
        }
    }
    /**
     * Handle WebSocket disconnect
     */
    handleDisconnect(ws) {
        this.clients.delete(ws);
        console.error(`WebSocket client disconnected (${this.clients.size} total)`);
    }
    /**
     * Send message to WebSocket client
     */
    sendMessage(ws, message) {
        if (ws.readyState === ws_1.WebSocket.OPEN) {
            ws.send(JSON.stringify(message));
        }
    }
    /**
     * Broadcast message to all connected clients
     */
    broadcast(message) {
        const payload = JSON.stringify(message);
        for (const client of this.clients) {
            if (client.readyState === ws_1.WebSocket.OPEN) {
                client.send(payload);
            }
        }
    }
    /**
     * Broadcast an app-originated event using the extension's event envelope.
     */
    broadcastEvent(event, data) {
        this.broadcast({
            type: 'event',
            event,
            data,
            timestamp: new Date().toISOString(),
        });
    }
    /**
     * Start heartbeat mechanism
     */
    startHeartbeat() {
        this.heartbeatInterval = setInterval(() => {
            for (const client of this.clients) {
                if (client.readyState === ws_1.WebSocket.OPEN) {
                    // Check if client responded to last ping
                    if (!client.pingReceived) {
                        // Client didn't respond, close connection
                        console.error('WebSocket client timeout, closing connection');
                        client.terminate();
                        this.clients.delete(client);
                    }
                    else {
                        // Reset for next heartbeat
                        client.pingReceived = false;
                        client.ping();
                    }
                }
            }
        }, 30000); // 30 seconds interval
    }
    /**
     * Stop heartbeat mechanism
     */
    stopHeartbeat() {
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
            this.heartbeatInterval = null;
        }
    }
    /**
     * Close WebSocket server
     */
    close() {
        this.stopHeartbeat();
        // Close all client connections
        for (const client of this.clients) {
            client.close();
        }
        this.clients.clear();
        // Close server
        this.server.close();
        console.error('WebSocket Server closed');
    }
    /**
     * Get the bound port (useful when listening on port 0).
     */
    getPort() {
        const address = this.server.address();
        if (address && typeof address === 'object') {
            return address.port;
        }
        return this.port;
    }
    /**
     * Get connected clients count
     */
    getClientCount() {
        return this.clients.size;
    }
}
exports.VFSSWebSocketServer = VFSSWebSocketServer;
/**
 * Create WebSocket server
 */
function createWebSocketServer(api, workspacePath, config, external) {
    return new VFSSWebSocketServer(api, workspacePath, config, external);
}
//# sourceMappingURL=websocket-server.js.map