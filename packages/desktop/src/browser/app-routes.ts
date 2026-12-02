import type { SectionId } from '../window/layout';

export interface SectionDefinition {
  id: SectionId;
  title: string;
  /** Navigation order in the rail. */
  order: number;
  /** Trusted preload used to create the section view (Home has none). */
  preload: 'options' | 'main' | null;
  contextIsolation: boolean;
  /** Options route hash when the section reuses the built Options console. */
  optionsHash: string | null;
  /** Local renderer file when the section is a small trusted page. */
  localFile: string | null;
}

/**
 * Trusted application destinations. Home is the browser shell and has no
 * standalone WebContentsView; the others are singleton section views.
 */
export const SECTION_DEFINITIONS: Record<SectionId, SectionDefinition> = {
  home: {
    id: 'home',
    title: '首页',
    order: 0,
    preload: null,
    contextIsolation: true,
    optionsHash: null,
    localFile: null,
  },
  library: {
    id: 'library',
    title: '媒体库',
    order: 1,
    preload: 'main',
    contextIsolation: true,
    optionsHash: null,
    localFile: 'library.html',
  },
  downloads: {
    id: 'downloads',
    title: '下载',
    order: 2,
    preload: 'main',
    contextIsolation: true,
    optionsHash: null,
    localFile: 'downloads.html',
  },
  tags: {
    id: 'tags',
    title: '标签',
    order: 3,
    preload: 'main',
    contextIsolation: true,
    optionsHash: null,
    localFile: 'tags.html',
  },
  tasks: {
    id: 'tasks',
    title: '任务',
    order: 4,
    preload: 'main',
    contextIsolation: true,
    optionsHash: null,
    localFile: 'tasks.html',
  },
  settings: {
    id: 'settings',
    title: '设置',
    order: 5,
    preload: 'main',
    contextIsolation: true,
    optionsHash: null,
    localFile: 'desktop-settings.html',
  },
};

export const SECTION_IDS: SectionId[] = (Object.keys(SECTION_DEFINITIONS) as SectionId[]).sort(
  (a, b) => SECTION_DEFINITIONS[a].order - SECTION_DEFINITIONS[b].order
);

export const NAV_SECTION_IDS: SectionId[] = SECTION_IDS.filter((id) => id !== 'home');

export function isSectionId(value: unknown): value is SectionId {
  return typeof value === 'string' && value in SECTION_DEFINITIONS;
}
