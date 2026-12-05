import React from 'react';
import type { ChatPermissionMode } from 'desktop/ipc/contract';
import { PERMISSION_LABELS } from './view-model';

const PERMISSION_OPTIONS: ChatPermissionMode[] = ['auto', 'ask', 'full'];

function useClickAway(
  ref: React.RefObject<HTMLElement>,
  onAway: () => void,
  enabled: boolean
): void {
  React.useEffect(() => {
    if (!enabled) return;
    const handler = (event: MouseEvent): void => {
      if (ref.current && !ref.current.contains(event.target as Node)) onAway();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [enabled, onAway, ref]);
}

interface SelectProps {
  testId: string;
  label: string;
  items: Array<{ value: string; label: string }>;
  value: string | null;
  onSelect: (value: string) => void;
  disabled?: boolean;
  emptyLabel?: string;
}

function UpSelect({ testId, label, items, value, onSelect, disabled, emptyLabel }: SelectProps) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  useClickAway(ref, () => setOpen(false), open);
  const current = items.find((item) => item.value === value)?.label ?? label;
  return (
    <div className="chat-select" ref={ref}>
      <button
        type="button"
        className="chat-select-trigger"
        data-testid={testId}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{current}</span>
        <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      </button>
      {open && (
        <div className="chat-select-menu" role="menu">
          {items.length === 0 ? (
            <div className="chat-select-empty">{emptyLabel ?? '暂无可选项'}</div>
          ) : (
            items.map((item) => (
              <button
                type="button"
                key={item.value}
                role="menuitemradio"
                aria-checked={item.value === value}
                className={item.value === value ? 'active' : undefined}
                onClick={() => {
                  setOpen(false);
                  onSelect(item.value);
                }}
              >
                <span>{item.label}</span>
                {item.value === value && <span className="chat-check">✓</span>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function SendIcon() {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      <path
        d="M6 10V2.2M3 5.2 6 2.2l3 3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
      <rect x="2.5" y="2.5" width="7" height="7" rx="1.2" fill="currentColor" />
    </svg>
  );
}

export interface ComposerProps {
  draft: string;
  onDraft: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  sending: boolean;
  available: boolean;
  permissionMode: ChatPermissionMode;
  onPermissionMode: (mode: ChatPermissionMode) => void;
  modelId: string | null;
  models: string[];
  modelsLoading: boolean;
  onModel: (modelId: string) => void;
}

export function Composer({
  draft,
  onDraft,
  onSend,
  onStop,
  sending,
  available,
  permissionMode,
  onPermissionMode,
  modelId,
  models,
  modelsLoading,
  onModel,
}: ComposerProps) {
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
  }, [draft]);

  return (
    <div className="chat-composer" data-testid="chat-composer">
      <div className="chat-composer-card">
        <textarea
          ref={textareaRef}
          className="chat-input"
          data-testid="chat-input"
          rows={1}
          value={draft}
          disabled={!available}
          placeholder={available ? '输入消息（Enter 发送，Shift+Enter 换行）' : 'Copilot 不可用'}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              onSend();
            }
          }}
        />
        <div className="chat-composer-row">
          <UpSelect
            testId="chat-mode"
            label="模式"
            items={PERMISSION_OPTIONS.map((mode) => ({
              value: mode,
              label: PERMISSION_LABELS[mode],
            }))}
            value={permissionMode}
            onSelect={(value) => onPermissionMode(value as ChatPermissionMode)}
          />
          <div className="chat-composer-right">
            <UpSelect
              testId="chat-model"
              label={modelsLoading ? '加载模型…' : '模型'}
              items={models.map((model) => ({ value: model, label: model }))}
              value={modelId}
              onSelect={onModel}
              disabled={!available || modelsLoading}
              emptyLabel="未发现模型"
            />
            {sending ? (
              <button
                type="button"
                className="chat-send-button stopping"
                data-testid="chat-stop"
                aria-label="停止"
                onClick={onStop}
              >
                <StopIcon />
              </button>
            ) : (
              <button
                type="button"
                className="chat-send-button"
                data-testid="chat-send"
                aria-label="发送"
                disabled={!available || !draft.trim()}
                onClick={onSend}
              >
                <SendIcon />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default Composer;
