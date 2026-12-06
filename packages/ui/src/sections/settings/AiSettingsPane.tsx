import type { ReactNode } from 'react';
import { Tabs } from 'antd';
import { AiAssistantSettingsCard, AiProviderSettingsCard } from './AiChatSettingsCard';
import { SkillsSettingsCard } from './SkillsSettingsCard';
import { ToolsSettingsCard } from './ToolsSettingsCard';

export const AI_SETTINGS_TAB_KEYS = ['providers', 'assistant', 'tools', 'skills'] as const;

export type AiSettingsTabKey = (typeof AI_SETTINGS_TAB_KEYS)[number];

export const AI_SETTINGS_TAB_LABELS: Record<AiSettingsTabKey, string> = {
  providers: '提供商',
  assistant: '助手',
  tools: '工具',
  skills: '技能',
};

function AiSubPane({ tab, children }: { tab: AiSettingsTabKey; children: ReactNode }) {
  return (
    <div className="options-tab-pane" data-testid={`ai-subpane-${tab}`}>
      {children}
    </div>
  );
}

export function AiSettingsPane() {
  return (
    <div className="options-tabs ai-subtabs" data-testid="ai-subtabs">
      <Tabs
        defaultActiveKey="providers"
        items={[
          {
            key: 'providers',
            label: (
              <span data-testid="ai-subtab-providers">{AI_SETTINGS_TAB_LABELS.providers}</span>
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
              <span data-testid="ai-subtab-assistant">{AI_SETTINGS_TAB_LABELS.assistant}</span>
            ),
            children: (
              <AiSubPane tab="assistant">
                <AiAssistantSettingsCard />
              </AiSubPane>
            ),
          },
          {
            key: 'tools',
            label: <span data-testid="ai-subtab-tools">{AI_SETTINGS_TAB_LABELS.tools}</span>,
            children: (
              <AiSubPane tab="tools">
                <ToolsSettingsCard />
              </AiSubPane>
            ),
          },
          {
            key: 'skills',
            label: <span data-testid="ai-subtab-skills">{AI_SETTINGS_TAB_LABELS.skills}</span>,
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
