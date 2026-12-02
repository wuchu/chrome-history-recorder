import { useCallback, useEffect, useRef, useState } from 'react';
import type { BackendState } from '../../../bridge/types';
import { backendState, refreshMediaBaseUrl, sendMessage } from '../../runtime';
import { useConsoleBackendEvent } from '../../events';

export interface BackgroundEvent {
  type: string;
  data: unknown;
  timestamp: string;
}

export const MAX_BACKGROUND_EVENTS = 500;

interface UseMediaEventsOptions {
  onEvent?: (event: BackgroundEvent) => void;
  /** When false, events are delivered to onEvent but not accumulated. */
  collectEvents?: boolean;
}

interface UseMediaEventsReturn {
  events: BackgroundEvent[];
  vfsConnected: boolean;
  sendMessage: (message: Record<string, unknown>) => Promise<unknown>;
  clearEvents: () => void;
}

/**
 * Desktop replacement for the extension's background messaging hook.
 *
 * The desktop host broadcasts backend events to every section view, so the
 * media library consumes them through the typed bridge instead of
 * `chrome.runtime.onMessage`.
 */
export function useMediaEvents({
  onEvent,
  collectEvents = true,
}: UseMediaEventsOptions = {}): UseMediaEventsReturn {
  const [events, setEvents] = useState<BackgroundEvent[]>([]);
  const [vfsConnected, setVfsConnected] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    void refreshMediaBaseUrl().catch(() => undefined);
    void backendState()
      .then((state: BackendState | null) => {
        if (mountedRef.current) setVfsConnected(state?.status === 'running');
      })
      .catch(() => undefined);
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.desktop?.onBackendState) return undefined;
    return window.desktop.onBackendState((state: BackendState | null) => {
      if (mountedRef.current) setVfsConnected(state?.status === 'running');
    });
  }, []);

  useConsoleBackendEvent((event) => {
    if (!mountedRef.current) return;
    const mapped: BackgroundEvent = {
      type: event.event,
      data: event.data,
      timestamp: event.timestamp ?? new Date().toISOString(),
    };

    onEvent?.(mapped);

    if (!collectEvents) return;
    setEvents((prev) => {
      const next = [...prev, mapped];
      return next.length > MAX_BACKGROUND_EVENTS
        ? next.slice(next.length - MAX_BACKGROUND_EVENTS)
        : next;
    });
  });

  const clearEvents = useCallback(() => setEvents([]), []);

  return { events, vfsConnected, sendMessage, clearEvents };
}
