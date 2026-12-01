import { InputError } from '../shared/errors.js';
import { EXPLAIN_OPTION } from '../shared/turn-actions.js';
import type { TurnDecision } from '../shared/turn-actions.js';

export type SessionHint = { agent: 'claude' | 'pi'; nativeId: string; pid: number; runtime?: string };

export function sessionHint(env: Readonly<Record<string, string | undefined>>, pid: number): SessionHint | undefined {
  const runtime = env['XDG_RUNTIME_DIR'] ? { runtime: env['XDG_RUNTIME_DIR'] } : {};
  if (env['CLAUDE_CODE_SESSION_ID']) return { agent: 'claude', nativeId: env['CLAUDE_CODE_SESSION_ID'], pid, ...runtime };
  if (env['PI_SESSION_ID']) return { agent: 'pi', nativeId: env['PI_SESSION_ID'], pid, ...runtime };
  return undefined;
}

export function hookInput(text: string): { nativeId: string; name?: string; fork: boolean } {
  let input: unknown;
  try { input = JSON.parse(text); } catch { throw new InputError('Invalid SessionStart hook input'); }
  const value = input as Record<string, unknown>;
  if (typeof input !== 'object' || input === null || Array.isArray(input) || typeof value['session_id'] !== 'string' || value['session_id'] === ''
    || !['startup', 'resume', 'clear', 'compact', 'fork'].includes(value['source'] as string)
    || (value['session_title'] !== undefined && typeof value['session_title'] !== 'string')) throw new InputError('Invalid SessionStart hook input');
  return { nativeId: value['session_id'], ...(value['session_title'] ? { name: value['session_title'] as string } : {}), fork: value['source'] === 'fork' };
}

export const WAITING_NOTIFICATIONS = ['permission_prompt', 'elicitation_dialog'] as const;

function hookObject(text: string, events: readonly string[]): Record<string, unknown> {
  let input: unknown;
  try { input = JSON.parse(text); } catch { throw new InputError('Invalid ' + events.join(' or ') + ' hook input'); }
  const value = input as Record<string, unknown>;
  if (typeof input !== 'object' || input === null || Array.isArray(input) || !events.includes(value['hook_event_name'] as string)
    || typeof value['session_id'] !== 'string' || value['session_id'] === '') throw new InputError('Invalid ' + events.join(' or ') + ' hook input');
  return value;
}

function transcript(value: Record<string, unknown>): { transcript?: string } {
  return typeof value['transcript_path'] === 'string' && value['transcript_path'] !== '' ? { transcript: value['transcript_path'] } : {};
}

function mypiFrame(text: string): boolean {
  if (text.trimStart().startsWith('[mypi: ')) return true;
  const newline = text.indexOf('\n');
  return newline !== -1 && text.slice(0, newline) === 'Another Claude session sent a message:' && text.slice(newline + 1).trimStart().startsWith('[mypi: ');
}

export function commandText(prompt: string): string | undefined {
  const text = prompt.trim();
  return text.startsWith('/') || text.toLowerCase() === 'принято' ? text : undefined;
}

export function promptInput(text: string): { nativeId: string; counted: boolean; command?: string } {
  const value = hookObject(text, ['UserPromptSubmit']);
  const source = value['source'];
  if (typeof value['prompt'] !== 'string' || (source !== undefined && typeof source !== 'string')) throw new InputError('Invalid UserPromptSubmit hook input');
  const counted = (source === undefined || source === 'user') && !mypiFrame(value['prompt']);
  const command = counted ? commandText(value['prompt']) : undefined;
  return { nativeId: value['session_id'] as string, counted, ...(command === undefined ? {} : { command }) };
}

export function stopInput(text: string): { nativeId: string; active: boolean; message: string; transcript?: string; cwd?: string; scratchpad?: string } {
  const value = hookObject(text, ['Stop']);
  const optional = (field: string) => value[field] !== undefined && typeof value[field] !== 'string';
  if (typeof value['stop_hook_active'] !== 'boolean' || optional('last_assistant_message') || optional('cwd') || optional('scratchpad_dir')) {
    throw new InputError('Invalid Stop hook input');
  }
  const cwd = value['cwd'] as string | undefined, scratchpad = value['scratchpad_dir'] as string | undefined;
  return { nativeId: value['session_id'] as string, active: value['stop_hook_active'], message: (value['last_assistant_message'] as string | undefined) ?? '',
    ...transcript(value), ...(cwd ? { cwd } : {}), ...(scratchpad ? { scratchpad } : {}) };
}

export function decisionInput(text: string): { nativeId: string; decisions: TurnDecision[] } {
  const value = hookObject(text, ['PostToolUse']);
  const nativeId = value['session_id'] as string;
  const input = value['tool_input'], response = value['tool_response'], id = value['tool_use_id'];
  const questions = typeof input === 'object' && input !== null ? (input as { questions?: unknown }).questions : undefined;
  const answers = typeof response === 'object' && response !== null ? (response as { answers?: unknown }).answers : undefined;
  if (value['tool_name'] !== 'AskUserQuestion' || typeof id !== 'string' || !Array.isArray(questions)
    || typeof answers !== 'object' || answers === null || Array.isArray(answers)) return { nativeId, decisions: [] };
  const decisions: TurnDecision[] = [];
  questions.forEach((q: unknown, index: number) => {
    if (typeof q !== 'object' || q === null) return;
    const { question, options } = q as { question?: unknown; options?: unknown };
    const chosen = typeof question === 'string' ? (answers as Record<string, unknown>)[question] : undefined;
    if (typeof question !== 'string' || typeof chosen !== 'string' || chosen === EXPLAIN_OPTION) return;
    const labels = Array.isArray(options) ? options.flatMap(o => typeof o === 'object' && o !== null && typeof o.label === 'string' ? [o.label as string] : []) : [];
    decisions.push({ call: id + '#' + index, question, options: labels, chosen });
  });
  return { nativeId, decisions };
}

export function questionInput(text: string): { nativeId: string; transcript?: string; call: string; questions: { question: string; options: string[] }[] } {
  const value = hookObject(text, ['PreToolUse']);
  const input = value['tool_input'], id = value['tool_use_id'];
  const questions = typeof input === 'object' && input !== null ? (input as { questions?: unknown }).questions : undefined;
  if (value['tool_name'] !== 'AskUserQuestion' || typeof id !== 'string' || id === '' || !Array.isArray(questions)
    || questions.some(q => typeof q !== 'object' || q === null || typeof q.question !== 'string')) throw new InputError('Invalid PreToolUse hook input');
  return { nativeId: value['session_id'] as string, ...transcript(value), call: id, questions: questions.map((q: { question: string; options?: unknown }) => ({
    question: q.question,
    options: (Array.isArray(q.options) ? q.options : []).flatMap(o => typeof o === 'object' && o !== null && typeof o.label === 'string' ? [o.label as string] : [])
      .filter(label => label !== EXPLAIN_OPTION).map(label => label.replace(/\s*\(рекомендую\)\s*$/, '')),
  })) };
}

export function captureInput(text: string): { nativeId: string; transcript?: string } {
  const value = hookObject(text, ['Stop', 'SessionEnd']);
  return { nativeId: value['session_id'] as string, ...transcript(value) };
}

export function notificationInput(text: string): { nativeId: string; type: string; message: string; transcript?: string } {
  const value = hookObject(text, ['Notification']);
  if (typeof value['message'] !== 'string' || typeof value['notification_type'] !== 'string') throw new InputError('Invalid Notification hook input');
  return { nativeId: value['session_id'] as string, type: value['notification_type'], message: value['message'], ...transcript(value) };
}
