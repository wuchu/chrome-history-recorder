import { describe, expect, it } from 'vitest';
import {
  PRESET_TOOL_GROUPS,
  PRESET_TOOL_MANIFESTS,
  PRESET_TOOL_NAMES,
  filterEnabledTools,
  isPresetToolName,
  toolAccess,
} from '../src/agent/tools/catalog';

describe('preset tool catalog', () => {
  it('groups every preset once in a stable order', () => {
    expect(PRESET_TOOL_GROUPS.map((group) => group.id)).toEqual([
      'browser',
      'media-library',
      'workspace',
      'capture',
      'runtime',
    ]);
    const names = PRESET_TOOL_MANIFESTS.map((tool) => tool.name);
    expect(names).toHaveLength(23);
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(names)).toEqual(PRESET_TOOL_NAMES);
  });

  it('covers the expected tools per category', () => {
    const byId = Object.fromEntries(
      PRESET_TOOL_GROUPS.map((group) => [group.id, group.tools.map((tool) => tool.name)])
    );
    expect(byId.browser).toContain('navigate');
    expect(byId.browser).toContain('tabs_close');
    expect(byId['media-library']).toEqual([
      'search_library',
      'rename_media',
      'tag_media',
      'star_media',
      'note_media',
    ]);
    expect(byId.workspace).toEqual(['list_dir', 'read_file', 'write_file', 'make_dir']);
    expect(byId.capture).toEqual(['list_candidates', 'save_candidates']);
    expect(byId.runtime).toEqual(['report_step']);
  });

  it('no longer registers Chrome bridge tools', () => {
    expect(isPresetToolName('chrome_capture_start')).toBe(false);
    expect(isPresetToolName('chrome_tabs_list')).toBe(false);
  });

  it('classifies write tools and filters disabled names', () => {
    expect(toolAccess('write_file')).toBe('write');
    expect(toolAccess('rename_media')).toBe('write');
    expect(toolAccess('read_file')).toBe('read');
    expect(isPresetToolName('navigate')).toBe(true);
    expect(isPresetToolName('bash')).toBe(false);

    const filtered = filterEnabledTools(PRESET_TOOL_MANIFESTS, new Set(['navigate', 'write_file']));
    expect(filtered).toHaveLength(21);
    expect(filtered.some((tool) => tool.name === 'navigate')).toBe(false);
    expect(filterEnabledTools(PRESET_TOOL_MANIFESTS, new Set())).toHaveLength(23);
  });
});
