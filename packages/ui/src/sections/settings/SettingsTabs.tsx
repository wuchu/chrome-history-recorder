import type { ReactNode } from 'react';
import { Tabs } from 'antd';

export const SETTINGS_TAB_KEYS = ['general', 'ai', 'capture', 'storage', 'diagnostics'] as const;

export type SettingsTabKey = (typeof SETTINGS_TAB_KEYS)[number];

export const SETTINGS_TAB_LABELS: Record<SettingsTabKey, string> = {
  general: '通用',
  ai: 'AI',
  capture: '捕获',
  storage: '存储与数据',
  diagnostics: '诊断',
};

export interface SettingsTabsProps {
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
  return (
    <div className="options-tabs" data-testid="settings-tabs">
      <Tabs
        defaultActiveKey="general"
        items={SETTINGS_TAB_KEYS.map((key) => ({
          key,
          label: <span data-testid={`settings-tab-${key}`}>{SETTINGS_TAB_LABELS[key]}</span>,
          children: <SettingsPane tab={key}>{props[key]}</SettingsPane>,
        }))}
      />
    </div>
  );
}
