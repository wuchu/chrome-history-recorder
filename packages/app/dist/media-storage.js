"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultMediaStoragePath = defaultMediaStoragePath;
exports.resolveMediaStoragePath = resolveMediaStoragePath;
exports.validateMediaStorageDirectory = validateMediaStorageDirectory;
exports.mediaStorageInfo = mediaStorageInfo;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
function defaultMediaStoragePath(workspacePath) {
    return node_path_1.default.join(workspacePath, 'blobs');
}
function resolveMediaStoragePath(workspacePath, configured) {
    const trimmed = configured.trim();
    return trimmed ? trimmed : defaultMediaStoragePath(workspacePath);
}
/** Returns an actionable error for an invalid custom directory, or null. */
function validateMediaStorageDirectory(target) {
    const value = target.trim();
    if (!value)
        return null;
    if (!node_path_1.default.isAbsolute(value))
        return '媒体存储目录必须是绝对路径';
    const resolved = node_path_1.default.resolve(value);
    if (node_path_1.default.parse(resolved).root === resolved)
        return '不能把文件系统根目录作为媒体存储目录';
    let stat;
    try {
        stat = node_fs_1.default.statSync(resolved);
    }
    catch {
        return '媒体存储目录不存在；请先挂载磁盘或创建目录';
    }
    if (!stat.isDirectory())
        return '媒体存储路径不是目录';
    try {
        node_fs_1.default.accessSync(resolved, node_fs_1.default.constants.W_OK);
    }
    catch {
        return '媒体存储目录不可写';
    }
    return null;
}
function mediaStorageInfo(workspacePath, configured) {
    const defaultPath = defaultMediaStoragePath(workspacePath);
    const custom = configured.trim().length > 0;
    const resolved = resolveMediaStoragePath(workspacePath, configured);
    const error = custom ? validateMediaStorageDirectory(resolved) : null;
    return {
        path: resolved,
        defaultPath,
        custom,
        available: error === null,
        ...(error ? { error } : {}),
    };
}
//# sourceMappingURL=media-storage.js.map