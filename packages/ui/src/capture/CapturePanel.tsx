import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Select } from 'antd';
import type { MessageKey } from 'i18n';
import type { CaptureSessionSnapshot, MediaCandidate, TabsState } from '../bridge/types';
import { useDesktopEvent } from '../bridge/hooks';
import { useI18n } from '../i18n';

const api = window.desktop;

interface LocalLogEntry {
  id: number;
  kind: string;
  detail: string;
}

interface CaptureEvent {
  kind?: string;
  at?: unknown;
  [key: string]: unknown;
}

interface TabPanelState {
  capture: CaptureSessionSnapshot | null;
  candidates: MediaCandidate[];
  selected: Set<number>;
  log: LocalLogEntry[];
}

function emptyTabState(): TabPanelState {
  return { capture: null, candidates: [], selected: new Set(), log: [] };
}

function formatEvent(event: CaptureEvent): string {
  const details: Record<string, unknown> = { ...event };
  delete details.at;
  delete details.kind;
  const text = JSON.stringify(details);
  return text && text !== '{}' ? text.slice(0, 220) : '';
}

function hasAppTab(state: TabsState | null): boolean {
  const active = state?.tabs.find((tab) => tab.active) as
    | (TabsState['tabs'][number] & { kind?: string })
    | undefined;
  return active?.kind === 'app';
}

export function CapturePanel() {
  const { t } = useI18n();
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [records, setRecords] = useState<Record<string, TabPanelState>>({});
  const [activeTabIsApp, setActiveTabIsApp] = useState(false);
  const logId = useRef(0);

  const current = activeTabId ? records[activeTabId] : undefined;
  const capture = current?.capture ?? null;
  const candidates = current?.candidates ?? [];
  const selected = current?.selected ?? new Set<number>();
  const localLog = current?.log ?? [];

  function updateTab(tabId: string, updater: (current: TabPanelState) => TabPanelState) {
    setRecords((existing) => ({
      ...existing,
      [tabId]: updater(existing[tabId] ?? emptyTabState()),
    }));
  }

  useDesktopEvent(api.onTabs, (state: TabsState) => {
    if (!state || !Array.isArray(state.tabs)) return;
    setActiveTabId(state.activeTabId);
    setActiveTabIsApp(hasAppTab(state));
    setRecords((existing) => {
      const ids = new Set(state.tabs.map((tab) => tab.id));
      const next: Record<string, TabPanelState> = {};
      for (const [tabId, entry] of Object.entries(existing)) {
        if (ids.has(tabId)) next[tabId] = entry;
      }
      return next;
    });
  });

  useDesktopEvent(api.onCaptureState, (state: CaptureSessionSnapshot) => {
    if (!state?.tabId) return;
    updateTab(state.tabId, (entry) => ({ ...entry, capture: state }));
  });

  useEffect(() => {
    let cancelled = false;
    api
      .tabsGetState()
      .then((state) => {
        if (cancelled || !state || !Array.isArray(state.tabs)) return;
        setActiveTabId(state.activeTabId);
        setActiveTabIsApp(hasAppTab(state));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!activeTabId) return;
    let cancelled = false;
    api
      .captureGetState(activeTabId)
      .then((state) => {
        if (cancelled) return;
        updateTab(activeTabId, (entry) => ({ ...entry, capture: state }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeTabId]);

  function appendLocal(kind: string, detail: unknown) {
    if (!activeTabId) return;
    logId.current += 1;
    const entry: LocalLogEntry = {
      id: logId.current,
      kind,
      detail: String(detail ?? ''),
    };
    updateTab(activeTabId, (current) => ({ ...current, log: [entry, ...current.log] }));
  }

  async function scanPage() {
    if (!activeTabId) return;
    const tabId = activeTabId;
    const result = await api.captureScan(tabId);
    if (!result || result.ok === false) {
      appendLocal('ui-error', result?.error || t('capture.scanFailed'));
      return;
    }
    const found = result.result?.candidates || [];
    updateTab(tabId, (current) => ({ ...current, candidates: found, selected: new Set() }));
    appendLocal('scan', `${found.length}/${result.result?.totalFound ?? 0} candidates`);
  }

  async function saveSelectedCandidates() {
    if (!activeTabId) return;
    const picked = [...selected]
      .sort((a, b) => a - b)
      .map((index) => candidates[index])
      .filter((candidate): candidate is MediaCandidate => Boolean(candidate));
    if (picked.length === 0) return;

    const tabId = activeTabId;
    const result = await api.captureSaveCandidates(picked, tabId);
    if (!result || result.ok === false) {
      appendLocal('ui-error', result?.error || t('capture.saveFailed'));
      return;
    }
    appendLocal('one-shot', JSON.stringify(result.result));
    updateTab(tabId, (current) => ({
      ...current,
      candidates: [],
      selected: new Set(),
    }));
  }

  const disabledByTab = activeTabIsApp || !activeTabId;
  const sessionActive = capture?.status === 'active';
  const counters = capture?.counters;
  const counterEntries: Array<[MessageKey, number]> = [
    ['capture.counter.saved', counters?.saved ?? 0],
    ['capture.counter.duplicate', counters?.duplicate ?? 0],
    ['capture.counter.skipped', counters?.skipped ?? 0],
    ['capture.counter.failed', counters?.failed ?? 0],
    ['capture.counter.images', counters?.imagesSaved ?? 0],
    ['capture.counter.videos', counters?.videosSaved ?? 0],
    ['capture.counter.muxed', counters?.videosMuxed ?? 0],
  ];
  const events = Array.isArray(capture?.events) ? capture.events.slice(0, 60) : [];
  const statusText = disabledByTab
    ? t('capture.notWebPage')
    : !capture
      ? t('capture.notStarted')
      : sessionActive
        ? t('capture.active', { target: capture.targetLabel || capture.pageUrl || '' })
        : capture.status === 'error'
          ? t('capture.interrupted', {
              reason: capture.errorReason || t('capture.unknownReason'),
            })
          : capture.status === 'stopped'
            ? t('capture.stopped')
            : t('capture.notStarted');

  return (
    <section id="capture">
      <h2>{t('capture.title')}</h2>
      <div className="capture-controls">
        <Button
          type="primary"
          disabled={disabledByTab || sessionActive}
          onClick={() => {
            void api.captureStart(activeTabId ?? undefined).then((result) => {
              if (result && result.ok === false) appendLocal('ui-error', result.error);
            });
          }}
        >
          {t('capture.start')}
        </Button>
        <Button
          disabled={disabledByTab || !sessionActive}
          onClick={() => {
            void api.captureStop(activeTabId ?? undefined).then((result) => {
              if (result && result.ok === false) appendLocal('ui-error', result.error);
            });
          }}
        >
          {t('capture.stop')}
        </Button>
      </div>
      <label className="field">
        <span>{t('capture.videoMode')}</span>
        <Select
          size="small"
          value={capture?.videoMode || 'off'}
          disabled={disabledByTab}
          onChange={(value) => void api.captureSetVideoMode(value, activeTabId ?? undefined)}
          options={[
            { value: 'off', label: t('capture.videoMode.off') },
            { value: 're-download', label: 're-download' },
            { value: 'buffer-only', label: 'buffer-only' },
          ]}
        />
      </label>
      <label className="check">
        <Checkbox
          checked={Boolean(capture?.gapFill)}
          disabled={disabledByTab}
          onChange={(event) =>
            void api.captureSetGapFill(event.target.checked, activeTabId ?? undefined)
          }
        />
        <span>{t('capture.gapFill')}</span>
      </label>
      <div className="muted">{statusText}</div>
      <div className="counters">
        {!disabledByTab &&
          counterEntries.map(([label, value]) => (
            <span key={label} className="counter">{`${t(label)} ${value}`}</span>
          ))}
      </div>
      <div className="capture-actions">
        <Button disabled={disabledByTab} onClick={() => void scanPage()}>
          {t('capture.scanPage')}
        </Button>
        <Button
          disabled={disabledByTab || selected.size === 0}
          onClick={() => void saveSelectedCandidates()}
        >
          {t('capture.saveSelected')}
        </Button>
      </div>
      <div className="candidates">
        {disabledByTab ? null : candidates.length === 0 ? (
          <div className="muted">{t('capture.notScanned')}</div>
        ) : (
          candidates.map((candidate, index) => {
            const size =
              candidate.width && candidate.height ? `${candidate.width}×${candidate.height} ` : '';
            return (
              <label key={`${candidate.url}-${index}`} className="candidate">
                <input
                  type="checkbox"
                  checked={selected.has(index)}
                  onChange={(event) => {
                    if (!activeTabId) return;
                    const checked = event.target.checked;
                    updateTab(activeTabId, (current) => {
                      const next = new Set(current.selected);
                      if (checked) next.add(index);
                      else next.delete(index);
                      return { ...current, selected: next };
                    });
                  }}
                />
                <span>{`${candidate.kind || 'media'} ${size}${candidate.url}`.slice(0, 240)}</span>
              </label>
            );
          })
        )}
      </div>
      <div className="capture-log">
        {!disabledByTab &&
          localLog.map((entry) => (
            <div key={entry.id} className="event">
              <span className="event-kind">{entry.kind}</span> {entry.detail}
            </div>
          ))}
        {!disabledByTab &&
          events.map((event, index) => {
            const details = formatEvent(event as CaptureEvent);
            return (
              <div key={index} className="event">
                <span className="event-kind">{String(event.kind || 'event')}</span>
                {details ? ` ${details}` : null}
              </div>
            );
          })}
      </div>
    </section>
  );
}
