import type { createApp } from './create-app.js';
import { createJournal } from '../modules/knowledge/public.js';
import type { Entry, EventType, RecordKind } from '../modules/knowledge/public.js';
import type { Scope } from '../shared/scope.js';

export function keyScope(key: string): Scope {
  if (/^[A-Z]+$/.test(key)) return { type: 'project', key };
  if (/^[A-Z]+-[1-9][0-9]*$/.test(key)) return { type: 'task', key };
  return { type: 'org', key };
}

export function keyJournalScope(key: string): Scope {
  return key === 'global' ? { type: 'global' } : keyScope(key);
}

export function appendFact(app: Pick<ReturnType<typeof createApp>, 'journalStore'>, scope: Scope, type: EventType, text: string): string {
  return app.journalStore.append({ at: new Date().toISOString(), scope, event_type: type, text });
}

function recordJournal(app: Pick<ReturnType<typeof createApp>, 'journalStore'>) {
  return createJournal(app.journalStore, () => {}, () => ({ resolve: () => {}, contains: () => false }), () => new Date().toISOString());
}

export function recordEntry(app: Pick<ReturnType<typeof createApp>, 'journalStore'>, scope: Scope, kind: RecordKind, data: unknown): Entry {
  return recordJournal(app).recordKind(scope, kind, data);
}

export function appendRecord(app: Pick<ReturnType<typeof createApp>, 'journalStore'>, scope: Scope, kind: RecordKind, data: unknown): string {
  return app.journalStore.append(recordEntry(app, scope, kind, data));
}

export function messageText(id: number, from: string, message: string): string {
  const line = message.split(/\r?\n/, 1)[0]!;
  const chars = [...line];
  return 'message ' + id + ' from ' + from + ': ' + (chars.length > 120 ? chars.slice(0, 120).join('') + '…' : line);
}

export function sendSessionMessage(app: ReturnType<typeof createApp>, input: { from: string; to: string; message: string }): number {
  return app.serialize(() => {
    const id = app.events.send(input);
    appendFact(app, keyJournalScope(input.to), 'message_sent', messageText(id, input.from, input.message));
    return id;
  });
}
