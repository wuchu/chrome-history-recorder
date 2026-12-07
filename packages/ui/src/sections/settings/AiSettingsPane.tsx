import type { ReactNode } from 'react';
import { Tabs } from 'antd';
import { AiAssistantSettingsCard, AiProviderSettingsCard } from './AiChatSettingsCard';
import { SkillsSettingsCard } from './SkillsSettingsCard';
import { ToolsSettingsCard } from './ToolsSettingsCard';
import { useI18n } from '../../i18n';
import type { MessageKey } from 'i18n';

type AiSettingsTabKey = 'providers' | 'assistant' | 'tools' | 'skills';

const AI_SETTINGS_TAB_KEYS_BY_TAB: Record<AiSettingsTabKey, MessageKey> = {
  providers: 'settings.aiTab.providers',
  assistant: 'settings.aiTab.assistant',
  tools: 'settings.aiTab.tools',
  skills: 'settings.aiTab.skills',
};

function AiSubPane({ tab, children }: { tab: AiSettingsTabKey; children: ReactNode }) {
  return (
    <div className="options-tab-pane" data-testid={`ai-subpane-${tab}`}>
      {children}
    </div>
  );
}

export function AiSettingsPane() {
  const { t } = useI18n();
  return (
    <div className="options-tabs ai-subtabs" data-testid="ai-subtabs">
      <Tabs
        defaultActiveKey="providers"
        items={[
          {
            key: 'providers',
            label: (
              <span data-testid="ai-subtab-providers">
                {t(AI_SETTINGS_TAB_KEYS_BY_TAB.providers)}
              </span>
            ),
            children: (
              <AiSubPane tab="providers">
                <AiProviderSettingsCard />
              </AiSubPane>
            ),
          },
          {
            key: 'assistant',
            label: (
              <span data-testid="ai-subtab-assistant">
                {t(AI_SETTINGS_TAB_KEYS_BY_TAB.assistant)}
              </span>
            ),
            children: (
              <AiSubPane tab="assistant">
                <AiAssistantSettingsCard />
              </AiSubPane>
            ),
          },
          {
            key: 'tools',
            label: (
              <span data-testid="ai-subtab-tools">{t(AI_SETTINGS_TAB_KEYS_BY_TAB.tools)}</span>
            ),
            children: (
              <AiSubPane tab="tools">
                <ToolsSettingsCard />
              </AiSubPane>
            ),
          },
          {
            key: 'skills',
            label: (
              <span data-testid="ai-subtab-skills">{t(AI_SETTINGS_TAB_KEYS_BY_TAB.skills)}</span>
            ),
            children: (
              <AiSubPane tab="skills">
                <SkillsSettingsCard />
              </AiSubPane>
            ),
          },
        ]}
      />
    </div>
  );
}
