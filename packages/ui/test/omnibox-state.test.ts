import { describe, expect, it } from 'vitest';
import { shouldApplyInlineCompletion, shouldKeepAddressDraft } from '../src/shell/omnibox-state';

describe('shouldKeepAddressDraft', () => {
  it('keeps a typed prefix that differs from the committed URL', () => {
    expect(shouldKeepAddressDraft('127', 'http://127.0.0.1:9453/')).toBe(true);
    expect(shouldKeepAddressDraft('google', 'https://google.com/search?q=x')).toBe(true);
  });

  it('does not keep empty values or the URL itself', () => {
    expect(shouldKeepAddressDraft('', 'https://example.com/')).toBe(false);
    expect(shouldKeepAddressDraft('https://example.com/', 'https://example.com/')).toBe(false);
    expect(shouldKeepAddressDraft('example.com', 'https://example.com/')).toBe(false);
  });
});

describe('shouldApplyInlineCompletion', () => {
  const base = {
    inline: 'mple.com',
    value: 'exa',
    base: 'exa',
    selectionStart: 3,
    suppressed: false,
  };

  it('applies only when the field is unchanged and the caret is at the end', () => {
    expect(shouldApplyInlineCompletion(base)).toBe(true);
    expect(shouldApplyInlineCompletion({ ...base, inline: null })).toBe(false);
    expect(shouldApplyInlineCompletion({ ...base, value: 'exa!' })).toBe(false);
    expect(shouldApplyInlineCompletion({ ...base, selectionStart: 1 })).toBe(false);
    expect(shouldApplyInlineCompletion({ ...base, suppressed: true })).toBe(false);
  });

  it('stays disabled after backspace until the next typed character', () => {
    expect(shouldApplyInlineCompletion({ ...base, suppressed: true })).toBe(false);
    expect(shouldApplyInlineCompletion({ ...base, suppressed: false })).toBe(true);
  });
});
