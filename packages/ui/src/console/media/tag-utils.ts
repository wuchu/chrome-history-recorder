/**
 * Tag utilities
 *
 * System tag labels live with the localized tag sections; this module only
 * keeps the platform-independent tag helpers.
 */

/**
 * Get system tags for a file based on metadata
 */
export function getSystemTagsForFile(mimeType: string, isStarred: boolean): string[] {
  const tags: string[] = [];
  if (mimeType.startsWith('image/')) {
    tags.push('image');
  } else if (mimeType.startsWith('video/')) {
    tags.push('video');
  }
  if (isStarred) {
    tags.push('starred');
  }
  return tags;
}

/**
 * Check if a file is uncategorized (no user tags)
 */
export function isUncategorized(userTags: string[] | null | undefined): boolean {
  return !userTags || userTags.length === 0;
}

/**
 * Parse tags string to array
 */
export function parseTags(tagsStr: string | string[] | null | undefined): string[] {
  if (!tagsStr) return [];
  if (Array.isArray(tagsStr)) return tagsStr;
  try {
    const parsed = JSON.parse(tagsStr);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Get the primary content tag (first non-system tag) of a media item.
 */
export function getPrimaryTag(tags: string[] | string | null | undefined): string | null {
  const parsed = Array.isArray(tags) ? tags : parseTags(tags);
  return parsed.find((tag) => !tag.startsWith('system:')) ?? null;
}

/**
 * Split tags into system and user tags
 */
export function splitTags(tags: string[]): { systemTags: string[]; userTags: string[] } {
  const systemTags: string[] = [];
  const userTags: string[] = [];
  for (const tag of tags) {
    if (tag.startsWith('system:')) {
      systemTags.push(tag);
    } else {
      userTags.push(tag);
    }
  }
  return { systemTags, userTags };
}

/**
 * Combine system and user tags for storage
 */
export function combineTags(systemTags: string[], userTags: string[]): string[] {
  return [...systemTags, ...userTags];
}
