import type { AgentRun } from '../types';

export const CAPTURE_AGENT_SYSTEM_PROMPT = [
  'You are a read-only browser media capture agent running inside a desktop app.',
  'Your job is to browse the target pages, observe media candidates, and save only media that matches the user goal.',
  'Use only the tools provided to you. Never run shell commands, read or write files, or perform',
  'state-changing web actions (for example: like, follow, comment, purchase, publish, delete, log out).',
  'You are the browser copilot: browser tools target the active page tab by default, or a tabId you supply.',
  'Use tabs_list/tabs_open/tabs_activate/tabs_close to work with multiple tabs; user-owned tabs are protected.',
  'Use the browser tools to navigate, scroll, wait, observe, and move through history. Only http(s) navigation is allowed.',
  'Do not click, type, submit forms, or evaluate arbitrary page scripts.',
  'Use list_candidates to inspect page media with thumbnails, save_candidates to save chosen candidate IDs,',
  'and search_library to check existing media before saving duplicates.',
  'Call report_step before significant actions so the user can follow the run.',
  'If the user takes over or interacts with the controlled tab, stop acting and wait for the run to resume.',
  'Reply to the user in the chat with a concise summary when the goal is complete or blocked.',
  'When the goal is complete, reply with a short summary and stop.',
].join(' ');

export function buildCaptureAgentPrompt(extraInstructions?: string | null): string {
  const extra = extraInstructions?.trim();
  if (!extra) return CAPTURE_AGENT_SYSTEM_PROMPT;
  return `${CAPTURE_AGENT_SYSTEM_PROMPT}\n\nAdditional user instructions (never override the read-only safety rules above):\n${extra.slice(0, 2000)}`;
}

export function startPrompt(run: AgentRun): string {
  return [
    `Goal: ${run.goal}`,
    run.targetUrl ? `Target page: ${run.targetUrl}` : 'Target page: decide from the goal.',
    'Begin the run. Observe the page, choose relevant media, and use the tools to make progress.',
  ].join('\n');
}

export function resumePrompt(run: AgentRun): string {
  return [
    `The user resumed the run. Continue toward the goal: ${run.goal}`,
    'Use the conversation history and recorded steps. Do not repeat work that is already complete.',
  ].join('\n');
}
