import type { PiToolManifest } from '../pi/protocol';
import { DEFAULT_PI_TOOLS } from '../pi/tools';
import { READ_ONLY_WORKSPACE_TOOL_MANIFESTS, WORKSPACE_TOOL_MANIFESTS } from '../workspace';
import { BROWSER_TOOL_MANIFESTS } from './browser-tools';
import { CHROME_TOOL_MANIFESTS } from './chrome-tools';
import { MEDIA_TOOL_MANIFESTS } from './media-tools';
import { TAB_TOOL_MANIFESTS } from './tab-tools';

export type ToolCategoryId =
  | 'browser'
  | 'chrome'
  | 'media-library'
  | 'workspace'
  | 'capture'
  | 'runtime';

export interface ToolCatalogGroup {
  id: ToolCategoryId;
  label: string;
  description: string;
  tools: PiToolManifest[];
}

const BROWSER_NAMES = [
  'navigate',
  'scroll',
  'wait',
  'observe',
  'browser_back',
  'browser_forward',
  'browser_reload',
  'tabs_list',
  'tabs_open',
  'tabs_activate',
  'tabs_close',
];

const CHROME_NAMES = [
  'chrome_tabs_list',
  'chrome_tab_activate',
  'chrome_capture_start',
  'chrome_capture_stop',
  'chrome_scan_page',
  'chrome_save_media',
];

const MEDIA_LIBRARY_NAMES = [
  'search_library',
  'rename_media',
  'tag_media',
  'star_media',
  'note_media',
];

const CAPTURE_NAMES = ['list_candidates', 'save_candidates'];

const RUNTIME_NAMES = ['report_step'];

const WRITE_TOOL_NAMES = new Set([
  'rename_media',
  'tag_media',
  'star_media',
  'note_media',
  'process_media',
  'write_file',
  'make_dir',
  'chrome_capture_start',
  'chrome_capture_stop',
  'chrome_scan_page',
  'chrome_save_media',
]);

const manifestByName = new Map<string, PiToolManifest>();
for (const manifest of [
  ...BROWSER_TOOL_MANIFESTS,
  ...TAB_TOOL_MANIFESTS,
  ...CHROME_TOOL_MANIFESTS,
  ...MEDIA_TOOL_MANIFESTS,
  ...WORKSPACE_TOOL_MANIFESTS,
  ...DEFAULT_PI_TOOLS,
]) {
  manifestByName.set(manifest.name, manifest);
}

function pick(names: string[]): PiToolManifest[] {
  return names.map((name) => {
    const manifest = manifestByName.get(name);
    if (!manifest) throw new Error(`Preset tool ${name} is not registered`);
    return manifest;
  });
}

export const PRESET_TOOL_GROUPS: ToolCatalogGroup[] = [
  {
    id: 'browser',
    label: '浏览器与 CDP',
    description: '控制当前网页、执行 CDP 观察与标签页操作。',
    tools: pick(BROWSER_NAMES),
  },
  {
    id: 'chrome',
    label: 'Chrome 桥',
    description: '通过本机桥接读取 Chrome 标签页并捕获其中的媒体。',
    tools: pick(CHROME_NAMES),
  },
  {
    id: 'media-library',
    label: '媒体库',
    description: '检索与整理已入库媒体的元数据。',
    tools: pick(MEDIA_LIBRARY_NAMES),
  },
  {
    id: 'workspace',
    label: 'AI 工作区',
    description: '读取和写入 AI 聊天使用的工作目录。',
    tools: pick(WORKSPACE_TOOL_MANIFESTS.map((tool) => tool.name)),
  },
  {
    id: 'capture',
    label: '媒体捕获',
    description: '扫描页面候选并保存媒体文件。',
    tools: pick(CAPTURE_NAMES),
  },
  {
    id: 'runtime',
    label: '运行辅助',
    description: '记录运行进度，供聊天时间线展示。',
    tools: pick(RUNTIME_NAMES),
  },
];

export const PRESET_TOOL_MANIFESTS: PiToolManifest[] = PRESET_TOOL_GROUPS.flatMap(
  (group) => group.tools
);

export const PRESET_TOOL_NAMES: ReadonlySet<string> = new Set(
  PRESET_TOOL_MANIFESTS.map((tool) => tool.name)
);

/**
 * Tools the agent policy admits. `process_media` is automation-only and is not
 * part of the preset chat groups, but must pass the policy guard.
 */
export const AGENT_TOOL_SURFACE_NAMES: ReadonlySet<string> = new Set([
  ...PRESET_TOOL_NAMES,
  'process_media',
]);

export const READ_ONLY_WORKSPACE_TOOL_NAMES: ReadonlySet<string> = new Set(
  READ_ONLY_WORKSPACE_TOOL_MANIFESTS.map((tool) => tool.name)
);

export function isPresetToolName(name: string): boolean {
  return PRESET_TOOL_NAMES.has(name);
}

export function toolAccess(name: string): 'read' | 'write' {
  return WRITE_TOOL_NAMES.has(name) ? 'write' : 'read';
}

export function filterEnabledTools(
  tools: readonly PiToolManifest[],
  disabled: ReadonlySet<string>
): PiToolManifest[] {
  if (disabled.size === 0) return [...tools];
  return tools.filter((tool) => !disabled.has(tool.name));
}

const duplicate = PRESET_TOOL_MANIFESTS.find(
  (tool, index) => PRESET_TOOL_MANIFESTS.findIndex((entry) => entry.name === tool.name) !== index
);
if (duplicate) throw new Error(`Preset tool ${duplicate.name} is registered more than once`);
