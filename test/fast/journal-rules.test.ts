import test from 'node:test';
import assert from 'node:assert/strict';
import { createJournal, recordData, recordText } from '../../src/modules/knowledge/public.js';
import type { Entry } from '../../src/modules/knowledge/public.js';
import { sameScope } from '../../src/shared/scope.js';

const RECORDS = {
  decision: { by: 'engineer', question: 'Which?', options: ['A', 'B'], chosen: 'B, because it is whole', reason: 'cheaper' },
  command: { text: '/plan MP-1', agent: 'claude', session: 's1' },
  stop: { text: 'Done.\nAll of it.', agent: 'pi', session: 's2' },
  artifact: { path: 'projects/one/a.md', commit: 'a'.repeat(40), title: 'Plan' },
  milestone: { what: 'PR opened', link: 'https://example.test/pr/1' },
} as const;

test('journal validates envelope and applies overall ordering/limit even for unordered input', () => {
  const rows = [3, 1, 2].map(day => ({ at: '2026-10-0' + day + 'T00:00:00Z', scope: { type: 'global' }, event_type: 'note', text: String(day) }));
  const entries = (_from?: string, _to?: string, filter?: { newestFirst?: boolean }) => filter?.newestFirst ? [...rows].sort((a, b) => b.at.localeCompare(a.at)) : rows;
  const journal = createJournal({ append: () => '', entries }, () => {}, () => ({ resolve: () => {}, contains: sameScope }), () => '2026-10-02T00:00:00Z');
  assert.deepEqual(journal.read({ type: 'global' }, { limit: 2 }).map(e => e.text), ['2', '3']);
  assert.deepEqual(journal.read({ type: 'global' }).map(e => e.text), ['1', '2', '3']);
  for (const scope of [{ type: 'global', key: null }, { type: 'all' }, [], { type: 'task', key: 'REQ-0' }]) {
    assert.throws(() => journal.record(scope as never, 'bad'));
  }
  assert.throws(() => journal.record({ type: 'global' }, ' '));
  assert.throws(() => journal.record({ type: 'global' }, 'text', 'note', ['../escape']));
  const commit = 'a'.repeat(40);
  assert.deepEqual(journal.record({ type: 'global' }, 't', 'note', [{ path: 'a.md', commit }]).artifacts, [{ path: 'a.md', commit }]);
  assert.throws(() => journal.record({ type: 'global' }, 't', 'note', [{ path: 'a.md', commit, extra: 1 } as never]), /Invalid artifact/);
  assert.throws(() => journal.record({ type: 'global' }, 't', 'note', [{ path: 'a.md', commit: 'abc' }]), /Invalid artifact/);
  assert.throws(() => journal.record({ type: 'global' }, 't', 'note', [{ path: '../x', commit }]), /Invalid artifact path/);
  assert.throws(() => journal.read('all', { from: '2026-02-30T00:00:00Z' }));
});

test('journal accepts each event type only in the scopes of its fact', () => {
  const journal = createJournal({ append: () => '', entries: () => [] }, () => {}, () => ({ resolve: () => {}, contains: sameScope }), () => '2026-10-02T00:00:00Z');
  const global = { type: 'global' } as const, org = { type: 'org', key: 'one' } as const;
  const project = { type: 'project', key: 'MP' } as const, task = { type: 'task', key: 'MP-1' } as const;
  const accepted = [
    [global, 'note'], [org, 'note'], [task, 'task_created'], [task, 'status_changed'], [task, 'title_changed'], [task, 'worktree_created'],
    [project, 'clone_prepared'], [task, 'session_opened'], [project, 'session_opened'], [org, 'session_opened'],
    [task, 'message_sent'], [project, 'message_sent'], [org, 'message_sent'],
  ] as const;
  for (const [scope, type] of accepted) assert.equal(journal.record(scope, 't', type).event_type, type);
  for (const scope of [global, org, project, task]) {
    for (const [type, data] of Object.entries(RECORDS)) {
      assert.doesNotThrow(() => journal.append({ at: '2026-10-02T00:00:00Z', scope, event_type: type, text: 't', data } as Entry), type);
    }
  }
  const rejected = [
    [project, 'task_created'], [project, 'title_changed'], [project, 'worktree_created'], [task, 'clone_prepared'], [org, 'clone_prepared'],
    [global, 'session_opened'], [global, 'message_sent'], [global, 'clone_prepared'], [task, 'bogus' as never],
  ] as const;
  for (const [scope, type] of rejected) assert.throws(() => journal.record(scope, 't', type), /Invalid event type\/scope/);
  assert.throws(() => journal.read('all', { type: 'bogus' as never }), /Invalid history filters/);
  assert.doesNotThrow(() => journal.read('all', { type: 'worktree_created' }));
});

test('record data is checked per kind and renders the entry text', () => {
  const expected = {
    decision: 'decision (engineer): Which?\noptions: A | B\nchosen: B, because it is whole\nreason: cheaper',
    command: 'command (claude s1): /plan MP-1',
    stop: 'stop (pi s2):\nDone.\nAll of it.',
    artifact: `artifact: projects/one/a.md @${'a'.repeat(40)} "Plan"`,
    milestone: 'milestone: PR opened — https://example.test/pr/1',
  };
  for (const [kind, data] of Object.entries(RECORDS)) {
    const k = kind as keyof typeof RECORDS;
    assert.equal(recordText(k, recordData(k, data)), expected[k]);
  }
  assert.equal(recordText('artifact', recordData('artifact', { url: 'https://derive.test/a/1' })), 'artifact: https://derive.test/a/1');
  assert.equal(recordText('decision', recordData('decision', { by: 'lead', question: 'Q', options: [], chosen: 'C' })), 'decision (lead): Q\nchosen: C');
  const bad = [
    ['decision', { ...RECORDS.decision, extra: 1 }],
    ['decision', { ...RECORDS.decision, chosen: ' ' }],
    ['decision', { ...RECORDS.decision, by: 'someone' }],
    ['command', { ...RECORDS.command, agent: 'codex' }],
    ['artifact', { url: 'https://derive.test/a/1', path: 'a.md' }],
    ['artifact', { url: 'https://derive.test/a/1', commit: 'a'.repeat(40) }],
    ['artifact', { path: '../a.md' }],
    ['artifact', {}],
    ['milestone', { link: 'x' }],
  ] as const;
  for (const [kind, data] of bad) assert.throws(() => recordData(kind, data), /Invalid journal data|Invalid artifact path/);
  const journal = createJournal({ append: () => '', entries: () => [] }, () => {}, () => ({ resolve: () => {}, contains: sameScope }), () => '2026-10-02T00:00:00Z');
  const at = '2026-10-02T00:00:00Z', scope = { type: 'global' } as const;
  assert.throws(() => journal.append({ at, scope, event_type: 'note', text: 't', data: RECORDS.milestone }), /Invalid journal data/);
  assert.throws(() => journal.append({ at, scope, event_type: 'stop', text: 't' }), /Invalid journal data/);
});

test('a limited read by kind returns the newest entries of that kind in time order', () => {
  const at = (h: number) => '2026-10-02T0' + h + ':00:00Z';
  const rows = [
    { at: at(1), scope: { type: 'global' }, event_type: 'stop', text: 's1', data: { text: 's1', agent: 'pi', session: 'p' } },
    { at: at(2), scope: { type: 'global' }, event_type: 'note', text: 'n' },
    { at: at(3), scope: { type: 'global' }, event_type: 'stop', text: 's2', data: { text: 's2', agent: 'pi', session: 'p' } },
    { at: at(4), scope: { type: 'global' }, event_type: 'stop', text: 's3', data: { text: 's3', agent: 'pi', session: 'p' } },
    { at: at(5), scope: { type: 'global' }, event_type: 'note', text: 'n2' },
  ];
  const seen: unknown[] = [];
  const entries = (_from?: string, _to?: string, filter?: { type?: string; newestFirst?: boolean }) => {
    seen.push(filter);
    return filter?.newestFirst ? [...rows].reverse() : rows;
  };
  const journal = createJournal({ append: () => '', entries }, () => {}, () => ({ resolve: () => {}, contains: sameScope }), () => at(6));
  assert.deepEqual(journal.read('all', { type: 'stop', limit: 2 }).map(e => e.text), ['s2', 's3']);
  assert.deepEqual(journal.read('all', { type: 'stop' }).map(e => e.text), ['s1', 's2', 's3']);
  assert.deepEqual(seen, [{ type: 'stop', newestFirst: true }, { type: 'stop', newestFirst: false }]);
});
