/**
 * VFS Service - WebSocket Server Module
 *
 * Provides WebSocket endpoint for API calls and real-time events.
 */

import { WebSocketServer, WebSocket, RawData } from 'ws';
import type { IncomingMessage } from 'http';
import { VFSAPI } from './api';
import { type DataProfile } from './profile';
import {
  createDispatcher,
  type ExternalHandler,
  type VFSRequest,
  type VFSResponse,
} from './dispatcher';

/**
 * Extended WebSocket with ping tracking
 */
interface ExtendedWebSocket extends WebSocket {
  pingReceived?: boolean;
}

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
export const PROFILE_MISMATCH_CLOSE_CODE = 4403;

/**
 * WebSocket Server class
 */
export class VFSSWebSocketServer {
  private server: WebSocketServer;
  private api: VFSAPI;
  private dispatcher: (request: VFSRequest) => Promise<VFSResponse>;
  private clients: Set<ExtendedWebSocket> = new Set();
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private port: number;
  private workspacePath: string;
  private profile: DataProfile | null;

  constructor(
    api: VFSAPI,
    workspacePath: string,
    config: WebSocketServerConfig,
    external?: ExternalHandler
  ) {
    this.api = api;
    this.dispatcher = createDispatcher(api, external);
    this.port = config.port;
    this.workspacePath = workspacePath;
    this.profile = config.profile ?? null;

    // Create WebSocket server
    this.server = new WebSocketServer({
      port: config.port,
      host: config.host || 'localhost',
    });

    this.setupServer();
    this.startHeartbeat();
  }

  /**
   * Setup WebSocket server handlers
   */
  private setupServer(): void {
    this.server.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      this.handleConnection(ws as ExtendedWebSocket, req);
    });

    this.server.on('error', (error: Error) => {
      console.error(`WebSocket Server error: ${error.message}`);
    });

    console.error(`WebSocket Server listening on port ${this.port}`);
  }

  /**
   * Verify the client-declared profile before the connection joins the client
   * set, sends a confirmation, or dispatches any RPC.
   */
  private admitConnection(ws: ExtendedWebSocket, req: IncomingMessage): boolean {
    if (!this.profile) return true;

    let requested: string | null = null;
    try {
      requested = new URL(req.url ?? '/', 'ws://localhost').searchParams.get('profile');
    } catch {
      requested = null;
    }

    if (requested === this.profile) return true;

    const reason = requested
      ? `Profile mismatch: client requested "${requested}" but this backend serves "${this.profile}"`
      : `Profile required: this backend serves "${this.profile}"; connect with ?profile=${this.profile}`;
    console.error(`WebSocket connection refused (${reason})`);
    ws.close(PROFILE_MISMATCH_CLOSE_CODE, reason);
    return false;
  }

  /**
   * Handle new WebSocket connection
   */
  private handleConnection(ws: ExtendedWebSocket, req: IncomingMessage): void {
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
    ws.on('message', (data: RawData) => {
      this.handleMessage(ws, data);
    });

    // Setup close handler
    ws.on('close', () => {
      this.handleDisconnect(ws);
    });

    // Setup error handler
    ws.on('error', (error: Error) => {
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
  private async handleMessage(ws: ExtendedWebSocket, data: RawData): Promise<void> {
    try {
      const message = JSON.parse(data.toString());

      // Handle heartbeat response
      if (message.type === 'heartbeat') {
        ws.pingReceived = true;
        return;
      }

      // Handle API request
      if (message.id !== undefined && message.method) {
        const request: VFSRequest = {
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
          const isNoopRecovery =
            message.method === 'recoverStaleProcessingTasks' &&
            ((response.data as { count?: number } | undefined)?.count ?? 0) === 0;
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
    } catch (error) {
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
  private handleDisconnect(ws: ExtendedWebSocket): void {
    this.clients.delete(ws);
    console.error(`WebSocket client disconnected (${this.clients.size} total)`);
  }

  /**
   * Send message to WebSocket client
   */
  private sendMessage(ws: ExtendedWebSocket, message: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  /**
   * Broadcast message to all connected clients
   */
  broadcast(message: unknown): void {
    const payload = JSON.stringify(message);
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  /**
   * Broadcast an app-originated event using the extension's event envelope.
   */
  broadcastEvent(event: string, data: unknown): void {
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
  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      for (const client of this.clients) {
        if (client.readyState === WebSocket.OPEN) {
          // Check if client responded to last ping
          if (!client.pingReceived) {
            // Client didn't respond, close connection
            console.error('WebSocket client timeout, closing connection');
            client.terminate();
            this.clients.delete(client);
          } else {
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
  private stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  /**
   * Close WebSocket server
   */
  close(): void {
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
  getPort(): number {
    const address = this.server.address();
    if (address && typeof address === 'object') {
      return address.port;
    }
    return this.port;
  }

  /**
   * Get connected clients count
   */
  getClientCount(): number {
    return this.clients.size;
  }
}

/**
 * Create WebSocket server
 */
export function createWebSocketServer(
  api: VFSAPI,
  workspacePath: string,
  config: WebSocketServerConfig,
  external?: ExternalHandler
): VFSSWebSocketServer {
  return new VFSSWebSocketServer(api, workspacePath, config, external);
}
