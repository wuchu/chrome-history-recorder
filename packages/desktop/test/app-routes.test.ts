import { describe, expect, it } from 'vitest';
import {
  NAV_SECTION_IDS,
  SECTION_DEFINITIONS,
  SECTION_IDS,
  isSectionId,
} from '../src/browser/app-routes';

describe('navigation sections', () => {
  it('defines the rail destinations in order', () => {
    expect(SECTION_IDS).toEqual(['home', 'library', 'downloads', 'settings']);
    expect(NAV_SECTION_IDS).toEqual(['library', 'downloads', 'settings']);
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
        expect(definition.preload === 'options' || definition.preload === 'main').toBe(true);
      }
    }
  });

  it('routes the library and settings through the Options console', () => {
    expect(SECTION_DEFINITIONS.library.optionsHash).toBe('#library');
    expect(SECTION_DEFINITIONS.library.preload).toBe('options');
    expect(SECTION_DEFINITIONS.settings.optionsHash).toBe('#settings');
    expect(SECTION_DEFINITIONS.settings.preload).toBe('options');
  });

  it('routes downloads to a local trusted page', () => {
    expect(SECTION_DEFINITIONS.downloads.optionsHash).toBeNull();
    expect(SECTION_DEFINITIONS.downloads.localFile).toBe('downloads.html');
    expect(SECTION_DEFINITIONS.downloads.preload).toBe('main');
  });

  it('rejects arbitrary section ids', () => {
    expect(isSectionId('library')).toBe(true);
    expect(isSectionId('settings')).toBe(true);
    expect(isSectionId('https://example.com')).toBe(false);
    expect(isSectionId('ai-settings')).toBe(false);
    expect(isSectionId(null)).toBe(false);
  });
});
