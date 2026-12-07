import { useEffect, useState, type ReactNode } from 'react';
import {
  AppstoreOutlined,
  ClockCircleOutlined,
  GlobalOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import type { MessageKey } from 'i18n';
import type { OmniboxSuggestion, OmniboxSuggestionKind } from '../bridge/types';
import { useI18n } from '../i18n';

const api = window.desktop;

const KIND_LABELS: Record<OmniboxSuggestionKind, MessageKey> = {
  search: 'omnibox.kind.search',
  url: 'omnibox.kind.url',
  tab: 'omnibox.kind.tab',
  history: 'omnibox.kind.history',
};

function iconFor(kind: OmniboxSuggestionKind): ReactNode {
  switch (kind) {
    case 'search':
      return <SearchOutlined aria-hidden="true" />;
    case 'tab':
      return <AppstoreOutlined aria-hidden="true" />;
    case 'history':
      return <ClockCircleOutlined aria-hidden="true" />;
    default:
      return <GlobalOutlined aria-hidden="true" />;
  }
}

function highlight(text: string, query: string): ReactNode {
  const tokens = query.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return text;
  const lower = text.toLowerCase();
  for (const token of tokens) {
    const index = lower.indexOf(token.toLowerCase());
    if (index < 0) continue;
    const end = index + token.length;
    return (
      <>
        {text.slice(0, index)}
        <mark>{text.slice(index, end)}</mark>
        {text.slice(end)}
      </>
    );
  }
  return text;
}

export function OmniboxPanel() {
  const { t } = useI18n();
  const [suggestions, setSuggestions] = useState<OmniboxSuggestion[]>([]);
  const [selected, setSelected] = useState(-1);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    const applyResults = (
      results: {
        suggestions?: OmniboxSuggestion[];
        query?: string;
      } | null
    ) => {
      setSuggestions(Array.isArray(results?.suggestions) ? results.suggestions : []);
      setQuery(typeof results?.query === 'string' ? results.query : '');
    };
    const offResults = api.onOmniboxResults(applyResults);
    const offHighlight = api.onOmniboxHighlight((index) => {
      setSelected(Number.isInteger(index) ? index : -1);
    });
    const offClosed = api.onOmniboxClosed(() => {
      setSuggestions([]);
      setSelected(-1);
    });
    void api
      .omniboxSnapshot()
      .then((snapshot) => {
        if (!active || !snapshot?.ok) return;
        applyResults(snapshot);
        setSelected(Number.isInteger(snapshot.selectedIndex) ? snapshot.selectedIndex : -1);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      offResults();
      offHighlight();
      offClosed();
    };
  }, []);

  if (suggestions.length === 0) return null;

  return (
    <div className="omnibox-panel" role="listbox" aria-label={t('omnibox.suggestions')}>
      {suggestions.map((suggestion, index) => (
        <div
          key={suggestion.id}
          role="option"
          aria-selected={index === selected}
          className={`omnibox-row${index === selected ? ' selected' : ''}`}
          onMouseDown={(event) => {
            event.preventDefault();
            void api.omniboxAccept({ id: suggestion.id }).catch(() => undefined);
          }}
        >
          <span className="omnibox-icon">{iconFor(suggestion.kind)}</span>
          <span className="omnibox-text">
            <span className="omnibox-title">{highlight(suggestion.title, query)}</span>
            {suggestion.subtitle && (
              <span className="omnibox-subtitle">{highlight(suggestion.subtitle, query)}</span>
            )}
          </span>
          <span className="omnibox-kind">{t(KIND_LABELS[suggestion.kind])}</span>
        </div>
      ))}
    </div>
  );
}
