/**
 * VFS Service - HTTP Server Module
 *
 * Provides HTTP endpoints for file download, thumbnails, and stats.
 */
import { VFSAPI } from './api';
import { AssemblyManager } from './assembly';
import type { DataProfile } from './profile';
/**
 * Default maximum size accepted by `POST /upload` (200 MiB).
 */
export declare const DEFAULT_MAX_UPLOAD_SIZE: number;
/**
 * Make an AI-generated name safe for a download header and a ZIP entry.
 */
export declare function sanitizeDownloadName(raw: string): string;
/**
 * Build a readable download name from AI metadata with a hash fallback.
 */
export declare function buildDownloadName(metadata: {
    hash: string;
    blob_ext: string;
    ai_filename?: string | null;
}): {
    fullName: string;
    asciiName: string;
    encodedName: string;
};
/**
 * Result of parsing a single-range `Range` header.
 *
 * `null` means no range was requested, `'invalid'` means the header is not a
 * satisfiable single range (multi-range requests are intentionally rejected),
 * and an object describes the inclusive byte interval.
 */
export type ParsedByteRange = {
    start: number;
    end: number;
} | null | 'invalid';
export declare function parseByteRange(header: string | undefined, size: number): ParsedByteRange;
/**
 * HTTP Server configuration
 */
export interface HTTPServerConfig {
    port: number;
    host?: string;
    maxUploadSize?: number;
    assembly?: AssemblyManager;
    /**
     * When set, `POST /upload` must carry a matching `X-BMR-Profile` header and
     * service info reports the profile.
     */
    profile?: DataProfile;
    /** WebSocket port advertised by `GET /`. */
    websocketPort?: number;
}
/**
 * HTTP Server class
 */
export declare class VFSHTTPServer {
    private server;
    private api;
    private port;
    private maxUploadSize;
    private assembly;
    private readonly ownsAssembly;
    private profile;
    private websocketPort;
    constructor(api: VFSAPI, config: HTTPServerConfig);
    /**
     * Setup HTTP server
     */
    private setupServer;
    /**
     * Handle HTTP request
     */
    private handleRequest;
    /**
     * Handle root endpoint - service info
     */
    private handleRoot;
    /**
     * Handle health check endpoint
     */
    private handleHealth;
    /**
     * Handle stats endpoint
     */
    private handleStats;
    /**
     * Handle `POST /upload`.
     */
    private handleUpload;
    /**
     * Handle buffered video assembly jobs.
     *
     * Routes:
     *   POST   /assemblies                     create a job
     *   PUT    /assemblies/:jobId/chunks      write bytes at ?offset=N
     *   POST   /assemblies/:jobId/complete    finalize when coverage is complete
     *   DELETE /assemblies/:jobId             discard the job
     */
    private handleAssemblies;
    private handleAssemblyCreate;
    private handleAssemblyChunk;
    private handleAssemblyComplete;
    private handleAssemblyAbort;
    private requireAssemblyToken;
    private handleAssemblyError;
    /**
     * Read a bounded request body.
     */
    private readBody;
    /**
     * Read a single-valued request header.
     */
    private getHeaderValue;
    /**
     * Handle files endpoints
     */
    private handleFiles;
    /**
     * Handle file download endpoint.
     *
     * Streams the blob from disk, supports a single byte range, and switches
     * between inline preview and attachment download.
     */
    private handleFileDownload;
    private getLastModified;
    private isNotModified;
    /**
     * Handle thumbnail endpoint
     */
    private handleThumbnail;
    /**
     * Handle metadata endpoint
     */
    private handleMetadata;
    /**
     * Format metadata for HTTP response
     */
    private formatMetadata;
    /**
     * Handle 404 Not Found
     */
    private handleNotFound;
    /**
     * Handle error response
     */
    private handleError;
    /**
     * Get the bound port (useful when listening on port 0).
     */
    getPort(): number;
    /**
     * Close HTTP server
     */
    close(): void;
}
/**
 * Create HTTP server
 */
export declare function createHTTPServer(api: VFSAPI, config: HTTPServerConfig): VFSHTTPServer;
//# sourceMappingURL=http-server.d.ts.map