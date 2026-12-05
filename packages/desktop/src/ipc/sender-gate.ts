/**
 * IPC sender gates. The chat sidecar shares the Copilot handlers with the main
 * UI, but nothing else: a chat sender must be explicitly additive to the base
 * trust list rather than widening it for navigation or capture handlers.
 */
export function isChatSenderTrusted(
  sender: unknown,
  isBaseTrusted: (sender: unknown) => boolean,
  chatContents: unknown | null | undefined
): boolean {
  if (isBaseTrusted(sender)) return true;
  return chatContents != null && sender === chatContents;
}
