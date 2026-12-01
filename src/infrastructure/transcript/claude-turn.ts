import { EXPLAIN_OPTION } from '../../shared/turn-actions.js';
import type { Published, TurnAction, TurnActionReader, TurnDecision } from '../../shared/turn-actions.js';
import { claudeTurnTail } from './claude-transcript.js';

function action(name: unknown, input: Record<string, unknown>, cwd: string | undefined): TurnAction | undefined {
  const at = cwd === undefined ? {} : { cwd };
  const text = (field: string) => typeof input[field] === 'string' ? input[field] as string : undefined;
  const path = text('file_path'), content = text('content'), title = text('title'), command = text('command');
  if (name === 'Write' && path !== undefined) return { kind: 'write', path, ...at, ...(content === undefined ? {} : { content }) };
  if (name === 'Edit' && path !== undefined) return { kind: 'write', path, ...at };
  if (name === 'Bash' && command !== undefined) return { kind: 'bash', command, ...at };
  if (name === 'mcp__derive__publish') return { kind: 'publish', ...(content === undefined ? {} : { content }), ...(title === undefined ? {} : { title }) };
  const paths = input['paths'];
  if (name === 'mcp__mypi__context_write' && Array.isArray(paths) && paths.every(p => typeof p === 'string')) return { kind: 'context_write', paths };
  return undefined;
}

function toolUses(records: Record<string, unknown>[]): { record: Record<string, unknown>; part: Record<string, unknown> }[] {
  const uses: { record: Record<string, unknown>; part: Record<string, unknown> }[] = [];
  for (const record of records) {
    if (record['type'] !== 'assistant') continue;
    const message = record['message'];
    const content = typeof message === 'object' && message !== null ? (message as { content?: unknown }).content : undefined;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (typeof part !== 'object' || part === null || part.type !== 'tool_use') continue;
      const input = part.input;
      if (typeof input !== 'object' || input === null || Array.isArray(input)) continue;
      uses.push({ record, part });
    }
  }
  return uses;
}

function actionsOf(records: Record<string, unknown>[]): TurnAction[] {
  const actions: TurnAction[] = [];
  for (const { record, part } of toolUses(records)) {
    const cwd = typeof record['cwd'] === 'string' ? record['cwd'] : undefined;
    const found = action(part['name'], part['input'] as Record<string, unknown>, cwd);
    if (found !== undefined) actions.push(found);
  }
  return actions;
}

function toolResults(records: Record<string, unknown>[]): Map<string, { content: unknown; record: Record<string, unknown> }> {
  const results = new Map<string, { content: unknown; record: Record<string, unknown> }>();
  for (const record of records) {
    if (record['type'] !== 'user') continue;
    const message = record['message'];
    const content = typeof message === 'object' && message !== null ? (message as { content?: unknown }).content : undefined;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (typeof part === 'object' && part !== null && part.type === 'tool_result' && typeof part.tool_use_id === 'string') {
        results.set(part.tool_use_id, { content: part.content, record });
      }
    }
  }
  return results;
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter(part => typeof part === 'object' && part !== null && part.type === 'text' && typeof part.text === 'string')
    .map(part => part.text as string).join('\n');
}

function resultUrl(text: string): string | undefined {
  try {
    const value = JSON.parse(text) as unknown;
    const url = typeof value === 'object' && value !== null ? (value as { url?: unknown }).url : undefined;
    return typeof url === 'string' && /^https?:\/\//.test(url) ? url : undefined;
  } catch { return undefined; }
}

function answersOf(result: { content: unknown; record: Record<string, unknown> }): Map<string, string> {
  const answers = new Map<string, string>();
  const use = result.record['toolUseResult'];
  const given = typeof use === 'object' && use !== null ? (use as { answers?: unknown }).answers : undefined;
  if (typeof given === 'object' && given !== null && !Array.isArray(given)) {
    for (const [question, answer] of Object.entries(given)) if (typeof answer === 'string') answers.set(question, answer);
    return answers;
  }
  const unescape = (text: string) => text.replace(/\\(.)/g, '$1');
  for (const match of resultText(result.content).matchAll(/"((?:[^"\\]|\\.)*)"="((?:[^"\\]|\\.)*)"/g)) {
    answers.set(unescape(match[1]!), unescape(match[2]!));
  }
  return answers;
}

export const claudeTurnActions: TurnActionReader = path => {
  const tail = claudeTurnTail(path);
  return tail === undefined ? undefined : actionsOf(tail.records);
};

export function claudeTurnJournal(path: string): { actions: TurnAction[]; published: Published[]; decisions: TurnDecision[] } | undefined {
  const tail = claudeTurnTail(path);
  if (tail === undefined) return undefined;
  const results = toolResults(tail.turn);
  const published: Published[] = [], decisions: TurnDecision[] = [];
  for (const { part } of toolUses(tail.turn)) {
    const id = part['id'], input = part['input'] as Record<string, unknown>;
    const result = typeof id === 'string' ? results.get(id) : undefined;
    if (result === undefined) continue;
    if (part['name'] === 'mcp__derive__publish') {
      const url = resultUrl(resultText(result.content));
      if (url !== undefined) published.push({ url, ...(typeof input['title'] === 'string' ? { title: input['title'] } : {}) });
    }
    if (part['name'] === 'AskUserQuestion' && Array.isArray(input['questions'])) {
      const answers = answersOf(result);
      input['questions'].forEach((q: unknown, index: number) => {
        if (typeof q !== 'object' || q === null) return;
        const { question, options } = q as { question?: unknown; options?: unknown };
        if (typeof question !== 'string') return;
        const chosen = answers.get(question);
        if (chosen === undefined || chosen === EXPLAIN_OPTION) return;
        const labels = Array.isArray(options) ? options.flatMap(o => typeof o === 'object' && o !== null && typeof o.label === 'string' ? [o.label as string] : []) : [];
        decisions.push({ call: id + '#' + index, question, options: labels, chosen });
      });
    }
  }
  return { actions: actionsOf(tail.turn), published, decisions };
}

export function claudeQuestionContext(path: string): { engineer: string; agentText: string; explained: boolean } | undefined {
  const tail = claudeTurnTail(path);
  if (tail === undefined) return undefined;
  const results = toolResults(tail.turn);
  let explained = false;
  for (const { part } of toolUses(tail.turn)) {
    const id = part['id'];
    const result = typeof id === 'string' ? results.get(id) : undefined;
    if (part['name'] === 'AskUserQuestion' && result !== undefined) explained = [...answersOf(result).values()].includes(EXPLAIN_OPTION);
  }
  const agentText = tail.turn.flatMap(record => {
    if (record['type'] !== 'assistant') return [];
    const message = record['message'];
    const content = typeof message === 'object' && message !== null ? (message as { content?: unknown }).content : undefined;
    return Array.isArray(content) ? content.filter(part => typeof part === 'object' && part !== null && part.type === 'text' && typeof part.text === 'string')
      .map(part => part.text as string) : [];
  }).join('\n');
  return { engineer: tail.prompt?.text ?? '', agentText, explained };
}
