import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Select } from 'antd';
import type { CaptureSessionSnapshot, MediaCandidate, TabsState } from '../bridge/types';
import { useDesktopEvent } from '../bridge/hooks';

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
  const [capture, setCapture] = useState<CaptureSessionSnapshot | null>(null);
  const [candidates, setCandidates] = useState<MediaCandidate[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [activeTabIsApp, setActiveTabIsApp] = useState(false);
  const [localLog, setLocalLog] = useState<LocalLogEntry[]>([]);
  const logId = useRef(0);

  useDesktopEvent(api.onCaptureState, setCapture);
  useDesktopEvent(api.onTabs, (state: TabsState) => {
    if (!state || !Array.isArray(state.tabs)) return;
    setActiveTabIsApp(hasAppTab(state));
  });

  useEffect(() => {
    let active = true;
    api
      .captureGetState()
      .then((state) => {
        if (active) setCapture(state);
      })
      .catch(() => undefined);
    api
      .tabsGetState()
      .then((state) => {
        if (!active || !state || !Array.isArray(state.tabs)) return;
        setActiveTabIsApp(hasAppTab(state));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  function appendLocal(kind: string, detail: unknown) {
    logId.current += 1;
    setLocalLog((current) => [
      { id: logId.current, kind, detail: String(detail ?? '') },
      ...current,
    ]);
  }

  async function scanPage() {
    const result = await api.captureScan();
    if (!result || result.ok === false) {
      appendLocal('ui-error', result?.error || '扫描失败');
      return;
    }
    const found = result.result?.candidates || [];
    setCandidates(found);
    setSelected(new Set());
    appendLocal('scan', `${found.length}/${result.result?.totalFound ?? 0} candidates`);
  }

  async function saveSelectedCandidates() {
    const picked = [...selected]
      .sort((a, b) => a - b)
      .map((index) => candidates[index])
      .filter((candidate): candidate is MediaCandidate => Boolean(candidate));
    if (picked.length === 0) return;

    const result = await api.captureSaveCandidates(picked);
    if (!result || result.ok === false) {
      appendLocal('ui-error', result?.error || '保存失败');
      return;
    }
    appendLocal('one-shot', JSON.stringify(result.result));
    setCandidates([]);
    setSelected(new Set());
  }

  const disabledByTab = activeTabIsApp;
  const active = capture?.status === 'active';
  const counters = capture?.counters;
  const counterEntries: Array<[string, number]> = [
    ['保存', counters?.saved ?? 0],
    ['重复', counters?.duplicate ?? 0],
    ['跳过', counters?.skipped ?? 0],
    ['失败', counters?.failed ?? 0],
    ['图片', counters?.imagesSaved ?? 0],
    ['视频', counters?.videosSaved ?? 0],
    ['合并', counters?.videosMuxed ?? 0],
  ];
  const events = Array.isArray(capture?.events) ? capture.events.slice(0, 60) : [];
  const statusText = disabledByTab
    ? '当前标签不是网页'
    : !capture
      ? '未开始'
      : active
        ? `捕获中 · ${capture.pageUrl || ''}`
        : capture.status === 'stopped'
          ? '已停止'
          : '未开始';

  return (
    <section id="capture">
      <h2>捕获</h2>
      <div className="capture-controls">
        <Button
          type="primary"
          disabled={disabledByTab || active}
          onClick={() => {
            void api.captureStart().then((result) => {
              if (result && result.ok === false) appendLocal('ui-error', result.error);
            });
          }}
        >
          开始捕获
        </Button>
        <Button
          disabled={disabledByTab || !active}
          onClick={() => {
            void api.captureStop().then((result) => {
              if (result && result.ok === false) appendLocal('ui-error', result.error);
            });
          }}
        >
          停止
        </Button>
      </div>
      <label className="field">
        <span>视频模式</span>
        <Select
          size="small"
          value={capture?.videoMode || 'off'}
          disabled={disabledByTab}
          onChange={(value) => void api.captureSetVideoMode(value)}
          options={[
            { value: 'off', label: '关闭' },
            { value: 're-download', label: 're-download' },
            { value: 'buffer-only', label: 'buffer-only' },
          ]}
        />
      </label>
      <label className="check">
        <Checkbox
          checked={Boolean(capture?.gapFill)}
          disabled={disabledByTab}
          onChange={(event) => void api.captureSetGapFill(event.target.checked)}
        />
        <span>补齐缺失区间</span>
      </label>
      <div className="muted">{statusText}</div>
      <div className="counters">
        {!disabledByTab &&
          counterEntries.map(([label, value]) => (
            <span key={label} className="counter">{`${label} ${value}`}</span>
          ))}
      </div>
      <div className="capture-actions">
        <Button disabled={disabledByTab} onClick={() => void scanPage()}>
          抓取本页
        </Button>
        <Button
          disabled={disabledByTab || selected.size === 0}
          onClick={() => void saveSelectedCandidates()}
        >
          保存选中
        </Button>
      </div>
      <div className="candidates">
        {disabledByTab ? null : candidates.length === 0 ? (
          <div className="muted">未扫描</div>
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
                    setSelected((current) => {
                      const next = new Set(current);
                      if (event.target.checked) next.add(index);
                      else next.delete(index);
                      return next;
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
