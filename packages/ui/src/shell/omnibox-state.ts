import { elideUrl } from './url-display';

/**
 * A focus bounce from the omnibox overlay must not overwrite text the user is
 * already editing. Treat the typed prefix as a draft only when it differs from
 * both the committed URL and its compact display form.
 */
export function shouldKeepAddressDraft(draft: string, url: string): boolean {
  return Boolean(draft) && draft !== url && draft !== elideUrl(url);
}

export interface InlineCompletionState {
  inline: string | null;
  value: string;
  base: string;
  selectionStart: number | null;
  suppressed: boolean;
}

/**
 * Inline completion is only safe when the field still contains exactly the
 * typed prefix, the caret is at the end, and the user has not just deleted.
 */
export function shouldApplyInlineCompletion(state: InlineCompletionState): boolean {
  return (
    !state.suppressed &&
    Boolean(state.inline) &&
    state.value === state.base &&
    state.selectionStart === state.value.length
  );
}
