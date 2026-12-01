import type { Entry, EventType } from './model.js';
import type { Scope } from '../../shared/scope.js';
export interface JournalStore {
  append(entry: Entry): string;
  entries(fromMonth?: string, toMonth?: string, filter?: { type?: EventType; artifacts?: boolean; newestFirst?: boolean }): Iterable<unknown>;
}
export interface JournalBrowseStore {
  recent(before: number | undefined, fromMonth?: string, toMonth?: string, type?: EventType): Iterable<{ id: number; raw: unknown }>;
}
export interface JournalSummaryStore {
  stats(project: string, tasks: readonly string[]): { count: number; lastAt: string | null };
  last(scope: Scope, limit: number): Entry[];
  countSince(scope: Scope, at: string): number;
}
