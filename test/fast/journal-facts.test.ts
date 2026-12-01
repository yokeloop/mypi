import test from 'node:test';
import assert from 'node:assert/strict';
import { keyScope, messageText } from '../../src/app/journal-facts.js';
import { runOperation } from '../../src/app/operations.js';
import { createApp } from '../../src/app/create-app.js';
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
  const { dir, filename } = state(t);
  const app = createApp(filename, false);
  try { app.projects.add('one/project', 'MP', undefined, 'file:///nonexistent/one/project.git'); } finally { app.close(); }
  const target = { filename, root: dir + '/root' };
  const secret = 'ghp_' + 'a'.repeat(36), commit = 'c'.repeat(40);
  const decision = runOperation(target, 'journal_record', { scope: { type: 'project', key: 'MP' }, kind: 'decision',
    data: { by: 'engineer', question: 'Which token?', options: ['A', 'B'], chosen: 'B', reason: 'use ' + secret } }) as { saved: string };
  assert.match(decision.saved, /^\d+$/);
  const artifact = runOperation(target, 'journal_record', { scope: { type: 'project', key: 'MP' }, kind: 'artifact',
    data: { path: 'projects/one/project/plan.md', commit } }) as { saved: string };
  assert.equal(Number(artifact.saved), Number(decision.saved) + 1);
  const read = createApp(filename, true);
  try {
    const [first, second] = read.journalStore.last({ type: 'project', key: 'MP' }, 5);
    assert.deepEqual(first!.data, { by: 'engineer', question: 'Which token?', options: ['A', 'B'], chosen: 'B', reason: 'use [redacted]' });
    assert.equal(first!.text, 'decision (engineer): Which token?\noptions: A | B\nchosen: B\nreason: use [redacted]');
    assert.deepEqual(second!.artifacts, [{ path: 'projects/one/project/plan.md', commit }]);
    assert.equal(second!.text, 'artifact: projects/one/project/plan.md @' + commit);
  } finally { read.close(); }
  const frozen = runOperation(target, 'context_guard', {}) as { frozen: string[] };
  assert.deepEqual(frozen.frozen, []);
  assert.throws(() => runOperation(target, 'journal_record', { scope: { type: 'project', key: 'MP' }, kind: 'milestone', data: { what: ' ' } }), /Invalid journal data/);
});
