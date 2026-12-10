import type { Scope } from '../../shared/scope.js';
import { scopeValue } from '../../shared/scope.js';
import { InputError } from '../../shared/errors.js';
import { entryValue, utc, EVENT_TYPES } from './model.js';
import type { ArtifactRef, Entry, EventType, RecordKind } from './model.js';
import { recordData, recordText } from './records.js';
import { redactData } from './redact.js';
import type { JournalBrowseStore, JournalStore } from './ports.js';
export type { JournalSummaryStore } from './ports.js';
import { matchesQuery, takePage } from '../../shared/page.js';
import type { Page } from '../../shared/page.js';
export { createNotes } from './notes.js';
export type { ArtifactRef, Entry, EventType, RecordKind } from './model.js';
export { EVENT_TYPES, RECORD_KINDS } from './model.js';
export { recordData, recordText } from './records.js';
export { redact, redactData } from './redact.js';
export { artifactRefPath } from './model.js';
export { sqliteJournalStore } from './adapters/sqlite-journal.js';
export type { FileFingerprint, JournalImport } from './adapters/sqlite-journal.js';

export type ScopeIndex = { resolve(scope: Scope): void; contains(filter: Scope, scope: Scope): boolean };

export function frozenArtifacts(store: JournalStore): Set<string> {
  const result = new Set<string>();
  for (const raw of store.entries(undefined, undefined, { artifacts: true })) for (const ref of entryValue(raw).artifacts ?? []) if (typeof ref === 'string') result.add(ref);
  return result;
}

function historyFilter(options: { from?: string; to?: string; type?: EventType; limit?: number }): { from: number; to: number } {
  const from = options.from === undefined ? -Infinity : utc(options.from);
  const to = options.to === undefined ? Infinity : utc(options.to);
  if (from > to || (options.limit !== undefined && (!Number.isSafeInteger(options.limit) || options.limit < 1))
    || (options.type !== undefined && !(EVENT_TYPES as readonly string[]).includes(options.type))) {
    throw new InputError('Invalid history filters');
  }
  return { from, to };
}

export function createJournalBrowser(store: JournalBrowseStore, scopes: () => ScopeIndex) {
  return {
    page(filter: Scope | 'all', options: { from?: string; to?: string; type?: EventType; q?: string; before?: number; limit: number }): Page<{ id: number; entry: Entry }> {
      const index = scopes();
      const { from, to } = historyFilter(options);
      if (filter !== 'all') index.resolve(scopeValue(filter));
      function* rows() {
        for (const { id, raw } of store.recent(options.before, options.from?.slice(0, 7), options.to?.slice(0, 7), options.type)) {
          const entry = entryValue(raw);
          index.resolve(entry.scope);
          const at = utc(entry.at);
          if (at < from || at > to || (options.type && entry.event_type !== options.type)
            || (filter !== 'all' && !index.contains(filter, entry.scope)) || !matchesQuery(options.q, entry.text)) continue;
          yield { id, entry };
        }
      }
      return takePage(rows(), options.limit, x => x.id);
    },
  };
}

export function createJournal(store: JournalStore, resolve: (scope: Scope) => void,
  scopes: () => ScopeIndex, clock: () => string) {
  return {
    frozen: () => frozenArtifacts(store),
    record(scope: Scope, text: string, type: EventType = 'note', artifacts?: ArtifactRef[]): Entry {
      const entry = entryValue({ at: clock(), scope, event_type: type, text, ...(artifacts?.length ? { artifacts } : {}) });
      resolve(entry.scope);
      return entry;
    },
    recordKind(scope: Scope, kind: RecordKind, data: unknown): Entry {
      const valid = recordData(kind, redactData(data));
      const commit = kind === 'artifact' && typeof valid['commit'] === 'string' ? valid['commit'] : undefined;
      const entry = entryValue({ at: clock(), scope, event_type: kind, text: recordText(kind, valid), data: valid,
        ...(commit === undefined ? {} : { artifacts: [{ path: valid['path'], commit }] }) });
      resolve(entry.scope);
      return entry;
    },
    append(entry: Entry) { const valid = entryValue(entry); resolve(valid.scope); return store.append(valid); },
    read(filter: Scope | 'all', options: { from?: string; to?: string; type?: EventType; limit?: number } = {}): Entry[] {
      const index = scopes();
      if (filter !== 'all') index.resolve(scopeValue(filter));
      const { from, to } = historyFilter(options);
      const result: Entry[] = [];
      const query = { ...(options.type === undefined ? {} : { type: options.type }), newestFirst: options.limit !== undefined };
      for (const raw of store.entries(options.from?.slice(0, 7), options.to?.slice(0, 7), query)) {
        const entry = entryValue(raw);
        index.resolve(entry.scope);
        const at = utc(entry.at);
        if (at < from || at > to || (options.type && entry.event_type !== options.type)
          || (filter !== 'all' && !index.contains(filter, entry.scope))) continue;
        result.push(entry);
        if (options.limit !== undefined && result.length === options.limit) break;
      }
      if (options.limit !== undefined) result.reverse();
      return result.sort((a, b) => utc(a.at) - utc(b.at));
    },
  };
}
