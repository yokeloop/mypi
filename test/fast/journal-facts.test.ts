import test from 'node:test';
import assert from 'node:assert/strict';
import { appendRecord, keyScope, messageText } from '../../src/app/journal-facts.js';
import { createApp } from '../../src/app/create-app.js';
import { frozenArtifacts } from '../../src/modules/knowledge/public.js';
import { state } from '../support/state.js';

test('journal facts map a key to its scope and keep the first message line within 120 characters', () => {
  assert.deepEqual(keyScope('MP'), { type: 'project', key: 'MP' });
  assert.deepEqual(keyScope('MP-12'), { type: 'task', key: 'MP-12' });
  assert.deepEqual(keyScope('tb-ff'), { type: 'org', key: 'tb-ff' });
  assert.equal(messageText(1, 'MP', 'go'), 'message 1 from MP: go');
  assert.equal(messageText(2, 'one', 'первая\r\nвторая'), 'message 2 from one: первая');
  assert.equal(messageText(3, 'MP', 'a'.repeat(130) + '\nnext'), 'message 3 from MP: ' + 'a'.repeat(120) + '…');
  assert.equal(messageText(4, 'MP', 'a'.repeat(120)), 'message 4 from MP: ' + 'a'.repeat(120));
  const emoji = messageText(5, 'MP', 'a'.repeat(119) + '😀' + 'b');
  assert.equal(emoji, 'message 5 from MP: ' + 'a'.repeat(119) + '😀…');
  assert.equal([...emoji.slice('message 5 from MP: '.length)].length, 121);
  assert.doesNotMatch(emoji, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
});

test('journal_record redacts, renders text from data and returns the id', t => {
  const { filename } = state(t);
  const app = createApp(filename, false);
  try {
    const scope = { type: 'project', key: 'MP' } as const;
    const secret = 'ghp_' + 'a'.repeat(36), commit = 'c'.repeat(40);
    const decision = appendRecord(app, scope, 'decision', { by: 'engineer', question: 'Which token?', options: ['A', 'B'], chosen: 'B', reason: 'use ' + secret });
    assert.match(decision, /^\d+$/);
    const artifact = appendRecord(app, scope, 'artifact', { path: 'projects/one/project/plan.md', commit });
    assert.equal(Number(artifact), Number(decision) + 1);
    const [first, second] = app.journalStore.last(scope, 5);
    assert.deepEqual(first!.data, { by: 'engineer', question: 'Which token?', options: ['A', 'B'], chosen: 'B', reason: 'use [redacted]' });
    assert.equal(first!.text, 'decision (engineer): Which token?\noptions: A | B\nchosen: B\nreason: use [redacted]');
    assert.deepEqual(second!.artifacts, [{ path: 'projects/one/project/plan.md', commit }]);
    assert.equal(second!.text, 'artifact: projects/one/project/plan.md @' + commit);
    assert.deepEqual([...frozenArtifacts(app.journalStore)], []);
    assert.throws(() => appendRecord(app, scope, 'milestone', { what: ' ' }), /Invalid journal data/);
  } finally { app.close(); }
});
