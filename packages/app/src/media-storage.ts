import fs from 'node:fs';
import path from 'node:path';

export interface MediaStorageInfo {
  path: string;
  defaultPath: string;
  custom: boolean;
  available: boolean;
  error?: string;
}

export function defaultMediaStoragePath(workspacePath: string): string {
  return path.join(workspacePath, 'blobs');
}

export function resolveMediaStoragePath(workspacePath: string, configured: string): string {
  const trimmed = configured.trim();
  return trimmed ? trimmed : defaultMediaStoragePath(workspacePath);
}

/** Returns an actionable error for an invalid custom directory, or null. */
export function validateMediaStorageDirectory(target: string): string | null {
  const value = target.trim();
  if (!value) return null;
  if (!path.isAbsolute(value)) return '媒体存储目录必须是绝对路径';

  const resolved = path.resolve(value);
  if (path.parse(resolved).root === resolved) return '不能把文件系统根目录作为媒体存储目录';

  let stat: fs.Stats;
  try {
    stat = fs.statSync(resolved);
  } catch {
    return '媒体存储目录不存在；请先挂载磁盘或创建目录';
  }
  if (!stat.isDirectory()) return '媒体存储路径不是目录';

  try {
    fs.accessSync(resolved, fs.constants.W_OK);
  } catch {
    return '媒体存储目录不可写';
  }
  return null;
}

export function mediaStorageInfo(workspacePath: string, configured: string): MediaStorageInfo {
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
