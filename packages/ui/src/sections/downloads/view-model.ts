import type { DownloadStatus } from 'desktop/ipc/contract';

export const DOWNLOAD_STATUS_LABELS: Record<DownloadStatus, string> = {
  progressing: '下载中',
  completed: '已完成',
  cancelled: '已取消',
  interrupted: '已中断',
};

export function bytes(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let amount = value;
  let index = 0;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  return `${amount >= 10 || index === 0 ? Math.round(amount) : amount.toFixed(1)} ${units[index]}`;
}

export function downloadMeta(item: {
  status: DownloadStatus;
  receivedBytes: number;
  totalBytes: number;
  savePath?: string;
}): string {
  const size = item.totalBytes
    ? `${bytes(item.receivedBytes)} / ${bytes(item.totalBytes)}`
    : bytes(item.receivedBytes);
  const label = DOWNLOAD_STATUS_LABELS[item.status] ?? item.status;
  return `${label} · ${size}${item.savePath ? ` · ${item.savePath}` : ''}`;
}
