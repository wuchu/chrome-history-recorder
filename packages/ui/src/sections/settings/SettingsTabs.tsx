import type { ReactNode } from 'react';
import { Tabs } from 'antd';
import { useI18n } from '../../i18n';
import type { MessageKey } from 'i18n';

export const SETTINGS_TAB_KEYS = ['general', 'ai', 'capture', 'storage', 'diagnostics'] as const;

type SettingsTabKey = (typeof SETTINGS_TAB_KEYS)[number];

export const SETTINGS_TAB_LABELS: Record<SettingsTabKey, MessageKey> = {
  general: 'settings.tab.general',
  ai: 'settings.tab.ai',
  capture: 'settings.tab.capture',
  storage: 'settings.tab.storage',
  diagnostics: 'settings.tab.diagnostics',
};

interface SettingsTabsProps {
  general: ReactNode;
  ai: ReactNode;
  capture: ReactNode;
  storage: ReactNode;
  diagnostics: ReactNode;
}

function SettingsPane({ tab, children }: { tab: SettingsTabKey; children: ReactNode }) {
  return (
    <div className="options-tab-pane" data-testid={`settings-pane-${tab}`}>
      {children}
    </div>
  );
}

export function SettingsTabs(props: SettingsTabsProps) {
  const { t } = useI18n();
  return (
    <div className="options-tabs" data-testid="settings-tabs">
      <Tabs
        defaultActiveKey="general"
        items={SETTINGS_TAB_KEYS.map((key) => ({
          key,
          label: <span data-testid={`settings-tab-${key}`}>{t(SETTINGS_TAB_LABELS[key])}</span>,
          children: <SettingsPane tab={key}>{props[key]}</SettingsPane>,
        }))}
      />
    </div>
  );
}
