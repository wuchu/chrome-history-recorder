import { useCallback, useEffect, useState } from 'react';
import { Button, Progress } from 'antd';
import type { DownloadsState } from '../../bridge/types';
import { useDesktopEvent } from '../../bridge/hooks';
import { ErrorBanner, Muted } from '../../components/PageBits';
import { downloadMeta } from './view-model';

const api = window.desktop;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function DownloadsPage() {
  const [state, setState] = useState<DownloadsState>({ items: [] });
  const [error, setError] = useState('');

  useDesktopEvent(api.onDownloads, setState);

  useEffect(() => {
    let active = true;
    api
      .downloadsGetState()
      .then((next) => {
        if (active) setState(next);
      })
      .catch((err) => {
        if (active) setError(errorText(err));
      });
    return () => {
      active = false;
    };
  }, []);

  const clear = useCallback(() => {
    api
      .downloadClear()
      .then((result) => {
        if (!result?.ok) setError(result?.error || '清除失败');
        else if (result.state) setState(result.state);
      })
      .catch((err) => setError(errorText(err)));
  }, []);

  const cancel = useCallback((id: string) => {
    api
      .downloadCancel(id)
      .then((result) => {
        if (!result?.ok) setError(result?.error || '取消失败');
        else if (result.state) setState(result.state);
      })
      .catch((err) => setError(errorText(err)));
  }, []);

  const items = state?.items ?? [];

  return (
    <>
      <header>
        <h1>下载</h1>
        <div className="row">
          <Muted>{items.length ? `${items.length} 个下载` : '暂无下载'}</Muted>
          <Button type="default" onClick={clear}>
            清除已完成
          </Button>
        </div>
      </header>
      <main>
        <ErrorBanner message={error} />
        <div id="list" className="list">
          {items.map((item) => (
            <div key={item.id} className="card">
              <div className="download-name" title={item.url}>
                {item.filename}
              </div>
              <div className="download-meta">{downloadMeta(item)}</div>
              {item.status === 'progressing' && item.totalBytes > 0 && (
                <Progress
                  percent={Math.round((item.receivedBytes / item.totalBytes) * 100)}
                  size="small"
                  showInfo={false}
                />
              )}
              <div className="row">
                {item.status === 'progressing' ? (
                  <Button size="small" onClick={() => cancel(item.id)}>
                    取消
                  </Button>
                ) : (
                  <>
                    <Button size="small" onClick={() => void api.downloadOpen(item.id)}>
                      打开
                    </Button>
                    <Button size="small" onClick={() => void api.downloadShow(item.id)}>
                      显示
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </main>
    </>
  );
}
