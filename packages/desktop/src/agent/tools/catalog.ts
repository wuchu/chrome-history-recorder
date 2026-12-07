import type { PiToolManifest } from '../pi/protocol';
import { DEFAULT_PI_TOOLS } from '../pi/tools';
import { READ_ONLY_WORKSPACE_TOOL_MANIFESTS, WORKSPACE_TOOL_MANIFESTS } from '../workspace';
import { BROWSER_TOOL_MANIFESTS } from './browser-tools';
import { MEDIA_TOOL_MANIFESTS } from './media-tools';
import { TAB_TOOL_MANIFESTS } from './tab-tools';
import type { MessageKey } from 'i18n';

export type ToolCategoryId = 'browser' | 'media-library' | 'workspace' | 'capture' | 'runtime';

interface ToolCatalogGroup {
  id: ToolCategoryId;
  labelKey: MessageKey;
  descriptionKey: MessageKey;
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
]);

const manifestByName = new Map<string, PiToolManifest>();
for (const manifest of [
  ...BROWSER_TOOL_MANIFESTS,
  ...TAB_TOOL_MANIFESTS,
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
    labelKey: 'tools.category.browser.label',
    descriptionKey: 'tools.category.browser.description',
    tools: pick(BROWSER_NAMES),
  },
  {
    id: 'media-library',
    labelKey: 'tools.category.media.label',
    descriptionKey: 'tools.category.media.description',
    tools: pick(MEDIA_LIBRARY_NAMES),
  },
  {
    id: 'workspace',
    labelKey: 'tools.category.workspace.label',
    descriptionKey: 'tools.category.workspace.description',
    tools: pick(WORKSPACE_TOOL_MANIFESTS.map((tool) => tool.name)),
  },
  {
    id: 'capture',
    labelKey: 'tools.category.capture.label',
    descriptionKey: 'tools.category.capture.description',
    tools: pick(CAPTURE_NAMES),
  },
  {
    id: 'runtime',
    labelKey: 'tools.category.runtime.label',
    descriptionKey: 'tools.category.runtime.description',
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
