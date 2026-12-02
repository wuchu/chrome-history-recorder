import { useEffect, useState } from 'react';
import { Space, Spin, message } from 'antd';
import { ConsolePage, ConsoleSectionHeader } from '../../console/ConsolePage';
import { useConsoleData } from '../../console/hooks/useConsoleData';
import { useTaskQueue, type AiTaskType } from '../../console/hooks/useTaskQueue';
import TaskConsole from '../../console/components/TaskConsole';
import MediaArchiveCard from '../../console/components/MediaArchiveCard';
import {
  DEFAULT_PROMPT_TEMPLATES,
  type ExtensionConfig,
  type PromptTemplates,
} from '../../console/types';

const AI_TASK_LABELS: Record<AiTaskType, string> = {
  classify: 'AI 分类',
  rename: 'AI 重命名',
};

export function TasksPage() {
  return (
    <ConsolePage>
      <TasksSurface />
    </ConsolePage>
  );
}

function TasksSurface() {
  const [messageApi, contextHolder] = message.useMessage();
  const {
    config,
    loading,
    saving,
    error,
    mediaArchiveStatus,
    refreshMediaArchiveStatus,
    saveMediaArchiveConfig,
    runMediaArchive,
    saveConfig,
    savePromptTemplate,
    resetPromptTemplate,
  } = useConsoleData();
  const taskQueue = useTaskQueue();

  const [templateDrafts, setTemplateDrafts] = useState<Record<keyof PromptTemplates, string>>(
    () => ({
      classify: config.promptTemplates?.classify ?? DEFAULT_PROMPT_TEMPLATES.classify,
      rename: config.promptTemplates?.rename ?? DEFAULT_PROMPT_TEMPLATES.rename,
    })
  );

  useEffect(() => {
    setTemplateDrafts({
      classify: config.promptTemplates?.classify ?? DEFAULT_PROMPT_TEMPLATES.classify,
      rename: config.promptTemplates?.rename ?? DEFAULT_PROMPT_TEMPLATES.rename,
    });
  }, [config.promptTemplates]);

  useEffect(() => {
    if (error) messageApi.error(error);
  }, [error, messageApi]);

  const saveSetting = async (
    updates: Partial<ExtensionConfig>,
    key: string,
    successText: string
  ) => {
    await saveConfig(updates, key);
    messageApi.success(successText);
  };

  const handleStart = async (taskType: AiTaskType) => {
    await taskQueue.start(taskType);
    messageApi.success(`${AI_TASK_LABELS[taskType]}已开始`);
  };

  const handlePause = async (taskType: AiTaskType) => {
    await taskQueue.pause(taskType);
    messageApi.success(`${AI_TASK_LABELS[taskType]}已暂停`);
  };

  const handleRetryFailed = async (taskType: AiTaskType) => {
    await taskQueue.retryFailed(taskType);
    messageApi.success(`${AI_TASK_LABELS[taskType]}失败任务已重新入队`);
  };

  const handleClearQueue = async (taskType: AiTaskType) => {
    await taskQueue.clearQueue(taskType);
    messageApi.success(`${AI_TASK_LABELS[taskType]}队列已清空`);
  };

  const handleRescan = async (taskType: AiTaskType) => {
    const count = await taskQueue.requeueAll([taskType]);
    messageApi.success(`已重新入队 ${count} 个${AI_TASK_LABELS[taskType]}任务`);
  };

  const handleTaskConcurrencyChange = (taskType: AiTaskType, value: number) => {
    void saveSetting(
      taskType === 'classify' ? { classifyConcurrency: value } : { renameConcurrency: value },
      taskType === 'classify' ? 'classifyConcurrency' : 'renameConcurrency',
      `${AI_TASK_LABELS[taskType]}并发数已保存`
    );
  };

  const handleTemplateSave = async (key: keyof PromptTemplates) => {
    const value = templateDrafts[key].trim();
    const current = (config.promptTemplates?.[key] ?? DEFAULT_PROMPT_TEMPLATES[key]).trim();
    if (current === value) return;
    await savePromptTemplate(key, value || undefined);
    messageApi.success('提示词模板已保存');
  };

  const handleTemplateReset = async (key: keyof PromptTemplates) => {
    await resetPromptTemplate(key);
    messageApi.success('已恢复默认提示词');
  };

  const handleMediaArchiveToggle = async (
    enabled: boolean,
    targetPath: string,
    intervalMinutes: number,
    concurrency: number
  ) => {
    try {
      await saveMediaArchiveConfig({
        enabled,
        targetPath: enabled ? targetPath : (mediaArchiveStatus?.targetPath ?? targetPath),
        intervalMinutes,
        concurrency,
      });
      messageApi.success(enabled ? '媒体归档已启用' : '媒体归档已停用');
    } catch (toggleError) {
      messageApi.error(toggleError instanceof Error ? toggleError.message : '保存归档设置失败');
    }
  };

  const handleMediaArchiveSave = async (
    targetPath: string,
    intervalMinutes: number,
    concurrency: number
  ) => {
    if (!targetPath) {
      messageApi.error('请输入归档目标目录');
      return;
    }

    try {
      await saveMediaArchiveConfig({ targetPath, intervalMinutes, concurrency });
      messageApi.success('媒体归档设置已保存');
    } catch (saveError) {
      messageApi.error(saveError instanceof Error ? saveError.message : '保存归档设置失败');
    }
  };

  const handleMediaArchiveRun = async () => {
    try {
      await runMediaArchive();
      messageApi.success('已触发媒体归档');
    } catch (runError) {
      messageApi.error(runError instanceof Error ? runError.message : '触发归档失败');
    }
  };

  const handleRefreshMediaArchive = async () => {
    try {
      await refreshMediaArchiveStatus();
      messageApi.success('归档状态已刷新');
    } catch (refreshError) {
      messageApi.error(refreshError instanceof Error ? refreshError.message : '刷新归档状态失败');
    }
  };

  return (
    <>
      {contextHolder}
      <ConsoleSectionHeader title="任务" description="媒体归档与 AI 分类/重命名队列。" />
      <Spin spinning={loading} tip="加载配置中...">
        <Space direction="vertical" size="large" className="full-width">
          <MediaArchiveCard
            status={mediaArchiveStatus}
            summary={taskQueue.status.byType?.archive}
            savingSave={saving.mediaArchive}
            savingRun={saving.mediaArchiveRun}
            onRefresh={() => void handleRefreshMediaArchive()}
            onToggle={(enabled, targetPath, intervalMinutes, concurrency) =>
              void handleMediaArchiveToggle(enabled, targetPath, intervalMinutes, concurrency)
            }
            onSave={(targetPath, intervalMinutes, concurrency) =>
              void handleMediaArchiveSave(targetPath, intervalMinutes, concurrency)
            }
            onRun={() => void handleMediaArchiveRun()}
          />
          <TaskConsole
            status={taskQueue.status}
            loading={taskQueue.loading}
            busy={taskQueue.busy}
            concurrency={{
              classify: config.classifyConcurrency,
              rename: config.renameConcurrency,
            }}
            templateDrafts={templateDrafts}
            onStart={handleStart}
            onPause={handlePause}
            onRetryFailed={handleRetryFailed}
            onClearQueue={handleClearQueue}
            onRescan={handleRescan}
            onConcurrencyChange={handleTaskConcurrencyChange}
            onTemplateChange={(key, value) =>
              setTemplateDrafts((prev) => ({ ...prev, [key]: value }))
            }
            onTemplateSave={(key) => void handleTemplateSave(key)}
            onTemplateReset={(key) => void handleTemplateReset(key)}
          />
        </Space>
      </Spin>
    </>
  );
}
