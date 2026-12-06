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
      'chrome',
      'media-library',
      'workspace',
      'capture',
      'runtime',
    ]);
    const names = PRESET_TOOL_MANIFESTS.map((tool) => tool.name);
    expect(names).toHaveLength(29);
    expect(new Set(names).size).toBe(names.length);
    expect(new Set(names)).toEqual(PRESET_TOOL_NAMES);
  });

  it('covers the expected tools per category', () => {
    const byId = Object.fromEntries(
      PRESET_TOOL_GROUPS.map((group) => [group.id, group.tools.map((tool) => tool.name)])
    );
    expect(byId.browser).toContain('navigate');
    expect(byId.browser).toContain('tabs_close');
    expect(byId.chrome).toEqual([
      'chrome_tabs_list',
      'chrome_tab_activate',
      'chrome_capture_start',
      'chrome_capture_stop',
      'chrome_scan_page',
      'chrome_save_media',
    ]);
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

  it('classifies write tools and filters disabled names', () => {
    expect(toolAccess('write_file')).toBe('write');
    expect(toolAccess('rename_media')).toBe('write');
    expect(toolAccess('chrome_scan_page')).toBe('write');
    expect(toolAccess('chrome_save_media')).toBe('write');
    expect(toolAccess('chrome_capture_start')).toBe('write');
    expect(toolAccess('chrome_capture_stop')).toBe('write');
    expect(toolAccess('chrome_tabs_list')).toBe('read');
    expect(toolAccess('chrome_tab_activate')).toBe('read');
    expect(toolAccess('read_file')).toBe('read');
    expect(isPresetToolName('navigate')).toBe(true);
    expect(isPresetToolName('bash')).toBe(false);

    const filtered = filterEnabledTools(PRESET_TOOL_MANIFESTS, new Set(['navigate', 'write_file']));
    expect(filtered).toHaveLength(27);
    expect(filtered.some((tool) => tool.name === 'navigate')).toBe(false);
    expect(filterEnabledTools(PRESET_TOOL_MANIFESTS, new Set())).toHaveLength(29);
  });
});
