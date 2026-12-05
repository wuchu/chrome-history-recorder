import { describe, expect, it } from 'vitest';
import { isChatSenderTrusted } from '../src/ipc/sender-gate';

describe('isChatSenderTrusted', () => {
  const chrome = {};
  const capture = {};
  const chat = {};
  const stranger = {};
  const base = (sender: unknown): boolean => sender === chrome || sender === capture;

  it('keeps every base-trusted sender trusted for chat', () => {
    expect(isChatSenderTrusted(chrome, base, chat)).toBe(true);
    expect(isChatSenderTrusted(capture, base, chat)).toBe(true);
  });

  it('adds only the live chat view on top of the base list', () => {
    expect(isChatSenderTrusted(chat, base, chat)).toBe(true);
    expect(isChatSenderTrusted(stranger, base, chat)).toBe(false);
    expect(base(chat)).toBe(false);
  });

  it('rejects everything when the chat view is gone', () => {
    expect(isChatSenderTrusted(chat, base, null)).toBe(false);
    expect(isChatSenderTrusted(chat, base, undefined)).toBe(false);
    expect(isChatSenderTrusted(stranger, base, null)).toBe(false);
  });
});
