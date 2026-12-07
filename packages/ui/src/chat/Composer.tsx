import React from 'react';
import type { ChatPermissionMode, CopilotModelOption } from 'desktop/ipc/contract';
import { useI18n } from '../i18n';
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

interface SelectItem {
  value: string;
  label: string;
  group?: string;
}

interface SelectProps {
  testId: string;
  label: string;
  items: SelectItem[];
  value: string | null;
  onSelect: (value: string) => void;
  disabled?: boolean;
  emptyLabel?: string;
}

function UpSelect({ testId, label, items, value, onSelect, disabled, emptyLabel }: SelectProps) {
  const { t } = useI18n();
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
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      </button>
      {open && (
        <div className="chat-select-menu" role="menu">
          {items.length === 0 ? (
            <div className="chat-select-empty">{emptyLabel ?? t('chat.composer.noOptions')}</div>
          ) : (
            items.map((item, index) => (
              <React.Fragment key={item.value}>
                {item.group && item.group !== items[index - 1]?.group && (
                  <div className="chat-select-group">{item.group}</div>
                )}
                <button
                  type="button"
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
              </React.Fragment>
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
  busy: boolean;
  available: boolean;
  permissionMode: ChatPermissionMode;
  onPermissionMode: (mode: ChatPermissionMode) => void;
  providerId: string | null;
  modelId: string | null;
  models: CopilotModelOption[];
  modelsLoading: boolean;
  onModel: (providerId: string, modelId: string) => void;
}

export function Composer({
  draft,
  onDraft,
  onSend,
  onStop,
  busy,
  available,
  permissionMode,
  onPermissionMode,
  providerId,
  modelId,
  models,
  modelsLoading,
  onModel,
}: ComposerProps) {
  const { t } = useI18n();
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
          placeholder={available ? t('chat.composer.placeholder') : t('chat.composer.unavailable')}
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
            label={t('chat.composer.mode')}
            items={PERMISSION_OPTIONS.map((mode) => ({
              value: mode,
              label: PERMISSION_LABELS[mode] ? t(PERMISSION_LABELS[mode]) : mode,
            }))}
            value={permissionMode}
            onSelect={(value) => onPermissionMode(value as ChatPermissionMode)}
          />
          <div className="chat-composer-right">
            <UpSelect
              testId="chat-model"
              label={modelsLoading ? t('chat.composer.loadingModels') : t('chat.composer.model')}
              items={models.map((model) => ({
                value: `${model.providerId}::${model.modelId}`,
                label: model.label,
                group: model.providerName,
              }))}
              value={
                providerId &&
                modelId &&
                models.some((model) => model.providerId === providerId && model.modelId === modelId)
                  ? `${providerId}::${modelId}`
                  : null
              }
              onSelect={(value) => {
                const separator = value.indexOf('::');
                if (separator <= 0) return;
                onModel(value.slice(0, separator), value.slice(separator + 2));
              }}
              disabled={!available || modelsLoading || models.length === 0}
              emptyLabel={
                modelsLoading ? t('chat.composer.loadingModels') : t('chat.composer.noModel')
              }
            />
            {busy ? (
              <button
                type="button"
                className="chat-send-button stopping"
                data-testid="chat-stop"
                aria-label={t('chat.composer.stop')}
                onClick={onStop}
              >
                <StopIcon />
              </button>
            ) : (
              <button
                type="button"
                className="chat-send-button"
                data-testid="chat-send"
                aria-label={t('chat.composer.send')}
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
