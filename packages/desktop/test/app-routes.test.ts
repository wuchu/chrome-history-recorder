import { describe, expect, it } from 'vitest';
import {
  NAV_SECTION_IDS,
  SECTION_DEFINITIONS,
  SECTION_IDS,
  isSectionId,
} from '../src/browser/app-routes';

describe('navigation sections', () => {
  it('defines the rail destinations in order', () => {
    expect(SECTION_IDS).toEqual(['home', 'library', 'downloads', 'tags', 'tasks', 'settings']);
    expect(NAV_SECTION_IDS).toEqual(['library', 'downloads', 'tags', 'tasks', 'settings']);
  });

  it('declares trusted definitions for each section', () => {
    for (const id of SECTION_IDS) {
      const definition = SECTION_DEFINITIONS[id];
      expect(definition.id).toBe(id);
      expect(definition.title.length).toBeGreaterThan(0);
      if (id === 'home') {
        expect(definition.preload).toBeNull();
        expect(definition.optionsHash).toBeNull();
      } else {
        expect(definition.preload).toBe('main');
        expect(definition.optionsHash).toBeNull();
      }
    }
  });

  it('loads every console section from a UI-owned page', () => {
    expect(SECTION_DEFINITIONS.library.localFile).toBe('library.html');
    expect(SECTION_DEFINITIONS.downloads.localFile).toBe('downloads.html');
    expect(SECTION_DEFINITIONS.tags.localFile).toBe('tags.html');
    expect(SECTION_DEFINITIONS.tasks.localFile).toBe('tasks.html');
    expect(SECTION_DEFINITIONS.settings.localFile).toBe('desktop-settings.html');
    for (const id of NAV_SECTION_IDS) {
      expect(SECTION_DEFINITIONS[id].contextIsolation).toBe(true);
    }
  });

  it('rejects arbitrary section ids', () => {
    expect(isSectionId('tags')).toBe(true);
    expect(isSectionId('tasks')).toBe(true);
    expect(isSectionId('library')).toBe(true);
    expect(isSectionId('settings')).toBe(true);
    expect(isSectionId('https://example.com')).toBe(false);
    expect(isSectionId('ai-settings')).toBe(false);
    expect(isSectionId(null)).toBe(false);
  });
});
