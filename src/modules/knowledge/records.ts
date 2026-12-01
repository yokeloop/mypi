import { InputError } from '../../shared/errors.js';

export const RECORD_KINDS = ['decision', 'command', 'stop', 'artifact', 'milestone'] as const;
export type RecordKind = typeof RECORD_KINDS[number];

const BY = ['engineer', 'lead', 'question_check', 'plan_gate'] as const;
const AGENTS = ['claude', 'pi'] as const;

export function artifactPath(path: string): void {
  if (!path || /[\\\x00-\x1f:]/.test(path) || path.split('/').some(x => !x || x === '..' || x === '.' || x === '.git')) {
    throw new InputError('Invalid artifact path');
  }
}

function invalid(): never {
  throw new InputError('Invalid journal data');
}
function object(value: unknown, required: readonly string[], optional: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const x = value as Record<string, unknown>;
  if (Object.keys(x).some(k => !required.includes(k) && !optional.includes(k)) || required.some(k => !(k in x))) invalid();
  return x;
}
function filled(x: Record<string, unknown>, key: string): void {
  if (typeof x[key] !== 'string' || !x[key].trim()) invalid();
}
function maybe(x: Record<string, unknown>, key: string): void {
  if (key in x) filled(x, key);
}
function oneOf(x: Record<string, unknown>, key: string, values: readonly string[]): void {
  if (typeof x[key] !== 'string' || !values.includes(x[key])) invalid();
}

export function recordData(kind: RecordKind, value: unknown): Record<string, unknown> {
  switch (kind) {
    case 'decision': {
      const x = object(value, ['by', 'question', 'options', 'chosen'], ['reason', 'session', 'call']);
      oneOf(x, 'by', BY);
      filled(x, 'question');
      filled(x, 'chosen');
      if (!Array.isArray(x['options']) || x['options'].some(o => typeof o !== 'string')) invalid();
      for (const key of ['reason', 'session', 'call']) maybe(x, key);
      return x;
    }
    case 'command':
    case 'stop': {
      const x = object(value, ['text', 'agent', 'session'], []);
      filled(x, 'text');
      oneOf(x, 'agent', AGENTS);
      filled(x, 'session');
      return x;
    }
    case 'artifact': {
      const x = object(value, [], ['url', 'path', 'commit', 'title', 'agent', 'session']);
      if (('url' in x) === ('path' in x)) invalid();
      if ('url' in x && (typeof x['url'] !== 'string' || !/^https?:\/\/\S+$/.test(x['url']))) invalid();
      if ('path' in x) {
        if (typeof x['path'] !== 'string') invalid();
        artifactPath(x['path']);
      }
      if ('commit' in x && (!('path' in x) || typeof x['commit'] !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(x['commit']))) invalid();
      maybe(x, 'title');
      if ('agent' in x) oneOf(x, 'agent', AGENTS);
      maybe(x, 'session');
      return x;
    }
    case 'milestone': {
      const x = object(value, ['what'], ['link']);
      filled(x, 'what');
      maybe(x, 'link');
      return x;
    }
  }
}

export function recordText(kind: RecordKind, data: Record<string, unknown>): string {
  const x = (key: string) => data[key] as string | undefined;
  const optional = (key: string, before: string, after = '') => x(key) === undefined ? '' : before + x(key) + after;
  switch (kind) {
    case 'decision': {
      const options = data['options'] as string[];
      return `decision (${x('by')}): ${x('question')}` + (options.length ? `\noptions: ${options.join(' | ')}` : '')
        + `\nchosen: ${x('chosen')}` + optional('reason', '\nreason: ');
    }
    case 'command':
      return `command (${x('agent')} ${x('session')}): ${x('text')}`;
    case 'stop':
      return `stop (${x('agent')} ${x('session')}):\n${x('text')}`;
    case 'artifact':
      return `artifact: ${x('url') ?? x('path')}` + optional('commit', ' @') + optional('title', ' "', '"');
    case 'milestone':
      return `milestone: ${x('what')}` + optional('link', ' — ');
  }
}
