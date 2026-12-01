import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseFlow, taskBranchName, validBranchName, DEFAULT_TASK_BRANCH } from '../../src/modules/projects/public.js';
import { projectFlow, setQuestionCheckThreshold } from '../../src/app/project-flow-command.js';

const file = '/home/projects/one/project/flow.json';

test('a flow parses its explicit fields as given, without defaults', () => {
  assert.deepEqual(parseFlow('{}', file), {});
  const full = { integration: 'develop', taskBranch: 'feature/{KEY}-{slug}', prTarget: 'develop', mergeMethod: 'squash', release: 'docs/RELEASE.md', questionCheckThreshold: 0.8 };
  assert.deepEqual(parseFlow(JSON.stringify(full), file), full);
  assert.deepEqual(parseFlow('{"release":"https://example.test/release"}', file), { release: 'https://example.test/release' });
  assert.equal(DEFAULT_TASK_BRANCH, 'task/{KEY}-{slug}');
  assert.equal(taskBranchName('feature/{KEY}-{slug}', 'MP-1', 'a'), 'feature/MP-1-a');
  assert.equal(taskBranchName('{KEY}/{KEY}-{slug}{slug}', 'MP-1', 'a'), 'MP-1/MP-1-aa');
});

test('an invalid flow is refused with the file and the field', () => {
  const cases: [string, string][] = [
    ['{', 'not valid JSON'],
    ['[]', 'must be a JSON object'],
    ['null', 'must be a JSON object'],
    ['"develop"', 'must be a JSON object'],
    ['{"preset":"gitflow"}', 'unknown field preset'],
    ['{"integration":7}', 'integration must be a valid branch name'],
    ['{"integration":"bad..name"}', 'integration must be a valid branch name'],
    ['{"prTarget":"-x"}', 'prTarget must be a valid branch name'],
    ['{"taskBranch":["task/{KEY}"]}', 'taskBranch must be a string'],
    ['{"taskBranch":"task/{slug}"}', 'taskBranch must contain {KEY}'],
    ['{"taskBranch":"task/{KEY}-{title}"}', 'taskBranch may use only the placeholders {KEY} and {slug}'],
    ['{"taskBranch":"task/{KEY}}"}', 'taskBranch may use only the placeholders {KEY} and {slug}'],
    ['{"taskBranch":"task/{KEY}.lock"}', 'taskBranch must give a valid branch name'],
    ['{"taskBranch":"task//{KEY}"}', 'taskBranch must give a valid branch name'],
    ['{"mergeMethod":"fast-forward"}', 'mergeMethod must be merge, squash or rebase'],
    ['{"mergeMethod":1}', 'mergeMethod must be merge, squash or rebase'],
  ];
  for (const value of ['"0.7"', '-0.1', '1.5']) {
    cases.push(['{"questionCheckThreshold":' + value + '}', 'questionCheckThreshold must be a number from 0 to 1']);
  }
  const release = 'release must be an https URL or a path relative to the project\'s clone';
  for (const value of [1, '', '  ', 'docs/\u0007.md', '/etc/release.md', 'docs/../RELEASE.md', 'http://example.test/release', 'ftp://example.test/r', 'https://']) {
    cases.push([JSON.stringify({ release: value }), release]);
  }
  for (const [text, message] of cases) {
    assert.throws(() => parseFlow(text, file), (error: Error) => error.name === 'InputError'
      && error.message === 'Invalid flow ' + file + ': ' + message, text);
  }
});

test('branch names follow git check-ref-format --branch', () => {
  for (const name of ['main', 'develop', 'feature/MP-1-a', 'release/1.2', 'a@b', 'x.y/z']) assert.equal(validBranchName(name), true, name);
  for (const name of ['', '@', '-x', 'a\u0001b', 'a\u007fb', 'a b', 'a~b', 'a^b', 'a:b', 'a?b', 'a*b', 'a[b', 'a\\b',
    'a..b', 'a@{b', 'a//b', '/a', 'a/', 'a.', '.a', 'a/.b', 'a.lock', 'a/b.lock/c']) {
    assert.equal(validBranchName(name), false, JSON.stringify(name));
  }
});

test('the question check threshold defaults to 0.7 and an invalid write leaves flow.json unchanged', t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'mypi-flow-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const projects = [{ id: 1, org: 'one', slug: 'project', code: 'MP', checkoutPath: null, repository: null }];
  const path = join(root, 'projects', 'one', 'project', 'flow.json');
  assert.equal(projectFlow(projects, root, 'MP').questionCheckThreshold, 0.7);
  assert.throws(() => setQuestionCheckThreshold(projects, root, 'MP', 1.5), /questionCheckThreshold must be a number from 0 to 1/);
  assert.throws(() => readFileSync(path), /ENOENT/);
  mkdirSync(join(root, 'projects', 'one', 'project'), { recursive: true });
  writeFileSync(path, '{"release":"docs/RELEASE.md"}');
  assert.throws(() => setQuestionCheckThreshold(projects, root, 'MP', 1.5), /questionCheckThreshold must be a number from 0 to 1/);
  assert.equal(readFileSync(path, 'utf8'), '{"release":"docs/RELEASE.md"}');
  writeFileSync(path, '{"preset":"gitflow"}');
  assert.throws(() => setQuestionCheckThreshold(projects, root, 'MP', 0.8), /unknown field preset/);
  assert.equal(readFileSync(path, 'utf8'), '{"preset":"gitflow"}');
  writeFileSync(path, '{"questionCheckThreshold":0.9}');
  assert.equal(projectFlow(projects, root, 'one/project').questionCheckThreshold, 0.9);
});
