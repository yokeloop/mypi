import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { state } from '../support/state.js';
import { legacyTask } from '../support/legacy-task.js';
import { seedRepository } from '../support/repository.js';
import { createApp } from '../../src/app/create-app.js';
import { createJournal } from '../../src/modules/knowledge/public.js';
import { sameScope } from '../../src/shared/scope.js';
import { prepareCheckout } from '../../src/app/project-checkout.js';
import { localSessionRunner } from '../../src/app/session-operations.js';
import { run } from '../../src/cli/run.js';
import { parseCommand } from '../../src/cli/command.js';

function git(...args: string[]): string {
  const result = spawnSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', ...args], { encoding: 'utf8', timeout: 5000 });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function gitStatus(...args: string[]): number | null {
  return spawnSync('git', args, { encoding: 'utf8', timeout: 5000 }).status;
}

function push(seed: string, text: string): string {
  writeFileSync(join(seed, 'README.md'), text);
  git('-C', seed, 'commit', '--quiet', '-am', text);
  git('-C', seed, 'push', '--quiet', 'origin', 'main');
  return git('-C', seed, 'rev-parse', 'HEAD');
}

function fixture(t: TestContext, slugs: string[]) {
  const { dir, filename } = state(t);
  const bare = join(dir, 'remote.git'), seed = join(dir, 'seed'), clone = join(dir, 'projects', 'one', 'project');
  git('init', '--bare', '--quiet', '--initial-branch=main', bare);
  git('init', '--quiet', '--initial-branch=main', seed);
  writeFileSync(join(seed, 'README.md'), 'seed');
  git('-C', seed, 'add', 'README.md');
  git('-C', seed, 'commit', '--quiet', '-m', 'seed');
  git('-C', seed, 'remote', 'add', 'origin', bare);
  git('-C', seed, 'push', '--quiet', 'origin', 'main');
  mkdirSync(dirname(clone), { recursive: true });
  git('clone', '--quiet', bare, clone);
  const app = createApp(filename, false);
  try {
    const projectId = app.projects.add('one/project', 'MP', clone, bare).id;
    app.projects.add('one/noclone', 'NC', undefined, 'file:///nonexistent/one/noclone.git');
    for (const slug of slugs) app.tasks.create({ projectId, slug, title: slug, status: 'new' }, () => {});
  } finally { app.close(); }
  const base = realpathSync(clone);
  return { dir, filename, root: join(dir, 'home'), bare, seed, clone: base, expected: (key: string) => base + '--' + key };
}

function worktree(filename: string, key: string): Promise<unknown> {
  return run(parseCommand(['task', 'worktree', key]), filename, join(dirname(filename), 'home'));
}

function writeFlow(root: string, text: string): void {
  mkdirSync(join(root, 'projects', 'one', 'project'), { recursive: true });
  writeFileSync(join(root, 'projects', 'one', 'project', 'flow.json'), text);
}

function paths(filename: string): (string | null)[] {
  const app = createApp(filename, true);
  try { return app.tasks.list().map(card => card.worktreePath); } finally { app.close(); }
}

function journal(filename: string): (string | null)[][] {
  const app = createApp(filename, true);
  try {
    return createJournal(app.journalStore, () => {}, () => ({ resolve: () => {}, contains: sameScope }), () => '').read('all').map(e => [e.scope.type === 'global' ? null : e.scope.key, e.event_type, e.text]);
  } finally { app.close(); }
}

function untouched(clone: string, branch = 'main'): void {
  assert.equal(git('-C', clone, 'branch', '--show-current'), branch);
  assert.equal(git('-C', clone, 'status', '--porcelain'), '');
}

test('task worktree fast-forwards main, creates the branch beside the base clone, records the path and returns it again', async t => {
  const { filename, seed, clone, expected } = fixture(t, ['task-worktree']);
  const head = push(seed, 'two');
  const path = expected('MP-1-task-worktree');
  assert.deepEqual(await worktree(filename, 'MP-1'), { key: 'MP-1', branch: 'task/MP-1-task-worktree', worktreePath: path, created: true, createdBranch: true });
  assert.ok(existsSync(path));
  assert.equal(git('-C', path, 'branch', '--show-current'), 'task/MP-1-task-worktree');
  const list = git('-C', clone, 'worktree', 'list', '--porcelain');
  assert.match(list, new RegExp('worktree ' + path + '\\nHEAD [0-9a-f]+\\nbranch refs/heads/task/MP-1-task-worktree'));
  assert.deepEqual(paths(filename), [path]);
  assert.deepEqual(journal(filename), [['MP-1', 'worktree_created', 'worktree ' + path + ', branch task/MP-1-task-worktree, base main']]);
  assert.equal(git('-C', clone, 'rev-parse', 'main'), head);
  assert.equal(git('-C', clone, 'rev-parse', 'origin/main'), head);
  assert.equal(git('-C', path, 'rev-parse', 'HEAD'), head);
  untouched(clone);
  const count = (text: string) => text.split('\n').filter(line => line.startsWith('worktree ')).length;
  assert.deepEqual(await worktree(filename, 'MP-1'), { key: 'MP-1', branch: 'task/MP-1-task-worktree', worktreePath: path, created: false, createdBranch: false });
  assert.equal(count(git('-C', clone, 'worktree', 'list', '--porcelain')), count(list));
  assert.deepEqual(journal(filename), [['MP-1', 'worktree_created', 'worktree ' + path + ', branch task/MP-1-task-worktree, base main']]);

  git('-C', clone, 'switch', '--quiet', '-c', 'side');
  const app = createApp(filename, false);
  try { app.tasks.create({ projectId: app.projects.list().find(p => p.code === 'MP')!.id, slug: 'second', title: 'second', status: 'new' }, () => {}); }
  finally { app.close(); }
  const next = push(seed, 'three');
  const second = expected('MP-2-second');
  assert.deepEqual(await worktree(filename, 'MP-2'), { key: 'MP-2', branch: 'task/MP-2-second', worktreePath: second, created: true, createdBranch: true });
  assert.equal(git('-C', clone, 'rev-parse', 'main'), next);
  assert.equal(git('-C', second, 'rev-parse', 'HEAD'), next);
  assert.deepEqual(journal(filename), [['MP-1', 'worktree_created', 'worktree ' + path + ', branch task/MP-1-task-worktree, base main'],
    ['MP-2', 'worktree_created', 'worktree ' + second + ', branch task/MP-2-second, base main']]);
  untouched(clone, 'side');
  git('-C', clone, 'switch', '--quiet', 'main');
});

test('a local project gets task worktrees from its local main without origin', async t => {
  const { dir, filename } = state(t);
  const app = createApp(filename, false);
  try { app.projects.add('one/local', 'LO', undefined, 'file:///nonexistent/one/local.git'); } finally { app.close(); }
  const project = seedRepository(filename, 'LO', 'local');
  const clone = (await prepareCheckout(localSessionRunner(filename), project, join(realpathSync(dir), 'projects'))).checkoutPath;
  const setup = createApp(filename, false);
  try { setup.tasks.create({ projectId: project.id, slug: 'local', title: 'local', status: 'new' }, () => {}); } finally { setup.close(); }
  const path = clone + '--LO-1-local';
  assert.deepEqual(await worktree(filename, 'LO-1'), { key: 'LO-1', branch: 'task/LO-1-local', worktreePath: path, created: true, createdBranch: true });
  assert.equal(git('-C', path, 'rev-parse', 'HEAD'), git('-C', clone, 'rev-parse', 'main'));
  const expected = [['LO', 'clone_prepared', 'clone prepared: initialized ' + clone],
    ['LO-1', 'worktree_created', 'worktree ' + path + ', branch task/LO-1-local, base main']];
  assert.deepEqual(journal(filename), expected);
  assert.equal((await worktree(filename, 'LO-1') as { created: boolean }).created, false);
  assert.deepEqual(journal(filename), expected);
});

test('task worktree refuses unknown and projectless tasks, projects without a clone, an occupied branch and a foreign directory, recording nothing', async t => {
  const { dir, filename, clone, expected } = fixture(t, ['one', 'two', 'three']);
  const app = createApp(filename, false);
  try {
    const projectId = app.projects.list().find(p => p.code === 'NC')!.id;
    app.tasks.create({ projectId, slug: 'none', title: 'none', status: 'new' }, () => {});
  } finally { app.close(); }
  legacyTask(filename, join(dir, 'home'), 1, 'legacy');
  await assert.rejects(worktree(filename, 'MP-99'), /Unknown task: MP-99/);
  await assert.rejects(worktree(filename, 'REQ-1'), /Task REQ-1 has no project/);
  await assert.rejects(worktree(filename, 'NC-1'), /Project one\/noclone \(NC\) has no clone/);
  await assert.rejects(worktree(filename, 'mp-1'), /Invalid task key/);
  git('-C', clone, 'worktree', 'add', '--quiet', '-b', 'task/MP-1-one', join(dir, 'elsewhere'), 'main');
  await assert.rejects(worktree(filename, 'MP-1'), /is checked out in another worktree: .*elsewhere/);
  git('-C', clone, 'switch', '--quiet', '-c', 'task/MP-2-two');
  await assert.rejects(worktree(filename, 'MP-2'), new RegExp('is checked out in another worktree: ' + clone + ';'));
  git('-C', clone, 'switch', '--quiet', 'main');
  mkdirSync(expected('MP-3-three'));
  await assert.rejects(worktree(filename, 'MP-3'), /Worktree path exists and is not the worktree of task\/MP-3-/);
  assert.deepEqual(paths(filename), [null, null, null, null, null]);
  untouched(clone);
  assert.deepEqual(journal(filename), []);
});

test('a main branch that cannot be updated refuses the worktree and records nothing', async t => {
  const { dir, filename, bare, seed, clone, expected } = fixture(t, ['blocked']);
  const absent = () => {
    assert.notEqual(gitStatus('-C', clone, 'rev-parse', '--verify', '--quiet', 'refs/heads/task/MP-1-blocked'), 0);
    assert.ok(!existsSync(expected('MP-1-blocked')));
    assert.deepEqual(paths(filename), [null]);
  };
  git('-C', clone, 'remote', 'set-url', 'origin', join(dir, 'missing.git'));
  await assert.rejects(worktree(filename, 'MP-1'), /Integration branch .* cannot be updated in /);
  absent();
  git('-C', clone, 'remote', 'set-url', 'origin', bare);
  git('-C', clone, 'commit', '--quiet', '--allow-empty', '-m', 'local');
  const local = git('-C', clone, 'rev-parse', 'HEAD');
  push(seed, 'remote');
  await assert.rejects(worktree(filename, 'MP-1'), /Integration branch .* cannot be updated in /);
  assert.equal(git('-C', clone, 'rev-parse', 'HEAD'), local);
  untouched(clone);
  absent();
  assert.deepEqual(journal(filename), []);
});

test('a develop flow creates feature/<KEY>-<slug> from origin/develop', async t => {
  const { filename, root, seed, clone, expected } = fixture(t, ['gitflow']);
  git('-C', seed, 'switch', '--quiet', '-c', 'develop');
  writeFileSync(join(seed, 'README.md'), 'develop');
  git('-C', seed, 'commit', '--quiet', '-am', 'develop');
  git('-C', seed, 'push', '--quiet', 'origin', 'develop');
  const develop = git('-C', seed, 'rev-parse', 'HEAD');
  writeFlow(root, '{"integration":"develop","taskBranch":"feature/{KEY}-{slug}"}');
  const path = expected('MP-1-gitflow');
  assert.deepEqual(await worktree(filename, 'MP-1'), { key: 'MP-1', branch: 'feature/MP-1-gitflow', worktreePath: path, created: true, createdBranch: true });
  assert.equal(git('-C', path, 'branch', '--show-current'), 'feature/MP-1-gitflow');
  assert.equal(git('-C', path, 'rev-parse', 'HEAD'), develop);
  assert.equal(git('-C', clone, 'rev-parse', 'origin/develop'), develop);
  assert.deepEqual(paths(filename), [path]);
  assert.deepEqual(journal(filename), [['MP-1', 'worktree_created', 'worktree ' + path + ', branch feature/MP-1-gitflow, base develop']]);
  untouched(clone);
});

test('an invalid flow refuses the worktree and records nothing', async t => {
  const { filename, root, clone, expected } = fixture(t, ['invalid']);
  for (const [text, field] of [['{"integration":"bad..name"}', 'integration'], ['{"taskBranch":"task/{slug}"}', 'taskBranch']]) {
    writeFlow(root, text!);
    await assert.rejects(worktree(filename, 'MP-1'), new RegExp('Invalid flow .*flow\\.json: ' + field));
    assert.notEqual(gitStatus('-C', clone, 'rev-parse', '--verify', '--quiet', 'refs/heads/task/MP-1-invalid'), 0);
    assert.ok(!existsSync(expected('MP-1-invalid')));
    assert.deepEqual(paths(filename), [null]);
  }
  untouched(clone);
  assert.deepEqual(journal(filename), []);
});

test('a recorded worktree is returned after the flow changed', async t => {
  const { filename, root, clone, expected } = fixture(t, ['kept']);
  const path = expected('MP-1-kept');
  assert.deepEqual(await worktree(filename, 'MP-1'), { key: 'MP-1', branch: 'task/MP-1-kept', worktreePath: path, created: true, createdBranch: true });
  writeFlow(root, '{"taskBranch":"feature/{KEY}-{slug}"}');
  assert.deepEqual(await worktree(filename, 'MP-1'), { key: 'MP-1', branch: 'task/MP-1-kept', worktreePath: path, created: false, createdBranch: false });
  assert.notEqual(gitStatus('-C', clone, 'rev-parse', '--verify', '--quiet', 'refs/heads/feature/MP-1-kept'), 0);
  assert.deepEqual(paths(filename), [path]);
  untouched(clone);
});

test('project flow reports defaults, the file and refuses an invalid file', async t => {
  const { filename, root } = fixture(t, []);
  const flow = (reference: string) => run(parseCommand(['project', 'flow', reference]), filename, root);
  const file = join(root, 'projects', 'one', 'project', 'flow.json');
  assert.deepEqual(await flow('MP'), { project: 'one/project', code: 'MP', source: 'default', file, integration: 'main',
    taskBranch: 'task/{KEY}-{slug}', prTarget: 'main', mergeMethod: 'merge', release: null, questionCheckThreshold: 0.7 });
  assert.equal((await flow('one/noclone') as { integration: string }).integration, 'main');
  writeFlow(root, '{"integration":"develop","taskBranch":"feature/{KEY}-{slug}","mergeMethod":"squash","release":"docs/RELEASE.md"}');
  assert.deepEqual(await flow('one/project'), { project: 'one/project', code: 'MP', source: 'file', file, integration: 'develop',
    taskBranch: 'feature/{KEY}-{slug}', prTarget: 'develop', mergeMethod: 'squash', release: 'docs/RELEASE.md', questionCheckThreshold: 0.7 });
  writeFlow(root, '{"preset":"gitflow"}');
  await assert.rejects(flow('MP'), /Invalid flow .*flow\.json: unknown field preset/);
  await assert.rejects(flow('XX'), /Unknown project: XX/);
});

test('project flow --question-check-threshold writes that field into flow.json and commits home', async t => {
  const { filename, root } = fixture(t, []);
  git('init', '--quiet', '--initial-branch=main', root);
  const set = (reference: string, value: string) => run(parseCommand(['project', 'flow', reference, '--question-check-threshold', value]), filename, root);
  const file = join(root, 'projects', 'one', 'project', 'flow.json');
  assert.equal((await set('MP', '0.8') as { questionCheckThreshold: number }).questionCheckThreshold, 0.8);
  assert.equal(readFileSync(file, 'utf8'), '{\n  "questionCheckThreshold": 0.8\n}\n');
  assert.equal(git('-C', root, 'log', '-1', '--format=%s'), 'Set questionCheckThreshold of MP to 0.8');
  assert.equal(git('-C', root, 'status', '--porcelain'), '');
  writeFileSync(file, '{"release":"docs/RELEASE.md","mergeMethod":"squash"}');
  git('-C', root, 'add', '-A');
  git('-C', root, 'commit', '--quiet', '-m', 'flow');
  const written = await set('one/project', '0.5') as { questionCheckThreshold: number; mergeMethod: string; release: string };
  assert.deepEqual([written.questionCheckThreshold, written.mergeMethod, written.release], [0.5, 'squash', 'docs/RELEASE.md']);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { release: 'docs/RELEASE.md', mergeMethod: 'squash', questionCheckThreshold: 0.5 });
  assert.equal(git('-C', root, 'log', '-1', '--format=%s'), 'Set questionCheckThreshold of MP to 0.5');
  const kept = readFileSync(file, 'utf8');
  await assert.rejects(set('MP', '1.5'), /questionCheckThreshold must be a number from 0 to 1/);
  await assert.rejects(set('MP', 'x'), /--question-check-threshold must be a number from 0 to 1/);
  assert.equal(readFileSync(file, 'utf8'), kept);
  writeFlow(root, '{"preset":"gitflow"}');
  await assert.rejects(set('MP', '0.8'), /Invalid flow .*flow\.json: unknown field preset/);
  assert.equal(readFileSync(file, 'utf8'), '{"preset":"gitflow"}');
  writeFlow(root, kept);
  assert.equal((await run(parseCommand(['project', 'flow', 'MP']), filename, root) as { questionCheckThreshold: number }).questionCheckThreshold, 0.5);
});
