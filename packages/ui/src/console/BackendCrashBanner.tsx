import { useEffect, useState } from 'react';
import { Alert, Button } from 'antd';
import type { BackendState } from '../bridge/types';
import { useI18n } from '../i18n';

const RESTART_LIMIT_ERROR = 'backend restart limit reached';

/**
 * Persistent notice for backend crashes: shows the restart attempt count while
 * the utility process is coming back, and a manual retry once the automatic
 * restart budget is exhausted. Disappears as soon as the backend is healthy.
 */
export function BackendCrashBanner() {
  const { t } = useI18n();
  const [backend, setBackend] = useState<BackendState | null>(null);

  useEffect(() => {
    const bridge = typeof window === 'undefined' ? undefined : window.desktop;
    if (typeof bridge?.backendGetState !== 'function') return undefined;
    let cancelled = false;
    void bridge
      .backendGetState()
      .then((state) => {
        if (!cancelled) setBackend(state);
      })
      .catch(() => undefined);
    const unsubscribe =
      typeof bridge.onBackendState === 'function' ? bridge.onBackendState(setBackend) : undefined;
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const reachedLimit = backend?.status === 'unavailable' && backend.error === RESTART_LIMIT_ERROR;

  if (!reachedLimit && backend?.status !== 'restarting') return null;

  return (
    <Alert
      className="backend-crash-banner"
      type={reachedLimit ? 'error' : 'warning'}
      showIcon
      style={{ marginBottom: 12 }}
      message={
        reachedLimit
          ? t('backend.crashBanner.failed')
          : t('backend.crashBanner.restarting', { count: backend?.restarts ?? 0 })
      }
      action={
        reachedLimit ? (
          <Button
            size="small"
            danger
            onClick={() => void window.desktop?.backendRestart?.().catch(() => undefined)}
          >
            {t('backend.crashBanner.retry')}
          </Button>
        ) : undefined
      }
    />
  );
}
