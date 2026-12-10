import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fromWork, systemPath } from '../support/work.js';

const plan = 'projects/o/p/tasks/O-1/plan.md';

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'mypi-home-commit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const bin = join(dir, 'bin'), engine = join(dir, 'engine'), home = join(engine, 'home');
  const origin = join(dir, 'origin.git'), other = join(dir, 'other');
  mkdirSync(bin); mkdirSync(join(engine, 'projects'), { recursive: true }); mkdirSync(home);
  writeFileSync(join(engine, 'package.json'), '{}\n');
  cpSync(fromWork('scripts/pipeline/mp-home-commit'), join(bin, 'mp-home-commit'));
  chmodSync(join(bin, 'mp-home-commit'), 0o755);
  writeFileSync(join(bin, 'mp-task'), `#!/bin/sh\necho '{"home":"${home}/projects/o/p"}'\n`, { mode: 0o755 });
  const env = { ...process.env, HOME: join(dir, 'user'), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
    PATH: systemPath, GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.org',
    GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.org' };
  mkdirSync(env.HOME);
  function git(cwd: string, ...args: string[]) {
    const result = spawnSync('git', args, { cwd, env, encoding: 'utf8', timeout: 8000 });
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trimEnd();
  }
  git(dir, 'init', '--bare', '-q', '-b', 'main', origin);
  git(home, 'init', '-q', '-b', 'main');
  git(home, 'remote', 'add', 'origin', origin);
  git(home, 'config', 'pull.rebase', 'true');
  mkdirSync(join(home, 'projects/o/p/tasks/O-1'), { recursive: true });
  writeFileSync(join(home, 'INDEX.md'), 'index\n');
  writeFileSync(join(home, plan), 'line one\nline two\n');
  git(home, 'add', '.'); git(home, 'commit', '-q', '-m', 'Base');
  git(home, 'push', '-q', '-u', 'origin', 'main');
  git(dir, 'clone', '-q', origin, other);
  function run(msg: string) {
    const result = spawnSync(join(bin, 'mp-home-commit'), ['O-1', msg],
      { env: { ...env, MYPI_ENGINE_ROOT: engine }, encoding: 'utf8', timeout: 8000 });
    assert.equal(result.error, undefined);
    return { status: result.status, json: JSON.parse(result.stdout), stderr: result.stderr };
  }
  const mergeHead = () => existsSync(join(home, git(home, 'rev-parse', '--git-path', 'MERGE_HEAD')));
  return { home, origin, other, git, run, mergeHead };
}

test('home commit pushes without merging when origin has nothing new', t => {
  const { home, origin, git, run } = fixture(t);
  writeFileSync(join(home, plan), 'line one\nline two changed\n');
  const result = run('Update the plan');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.committed, true);
  assert.equal(result.json.merged, false);
  assert.equal(git(origin, 'rev-parse', 'main'), git(home, 'rev-parse', 'HEAD'));
});

test('home commit merges a rejected push from another machine and keeps unrelated changes', t => {
  const { home, origin, other, git, run, mergeHead } = fixture(t);
  writeFileSync(join(other, 'notes.md'), 'from the other machine\n');
  git(other, 'add', 'notes.md'); git(other, 'commit', '-q', '-m', 'Other machine');
  git(other, 'push', '-q', 'origin', 'main');
  const otherSha = git(other, 'rev-parse', 'HEAD');
  writeFileSync(join(home, plan), 'line one\nline two changed\n');
  writeFileSync(join(home, 'INDEX.md'), 'index edited\n');
  writeFileSync(join(home, 'scratch.md'), 'scratch\n');
  const result = run('Update the plan');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json.committed, true);
  assert.equal(result.json.merged, true);
  const scriptSha = git(home, 'log', '--format=%H', '--grep', '^Update the plan$', '-1');
  assert.notEqual(scriptSha, '');
  git(origin, 'merge-base', '--is-ancestor', otherSha, 'main');
  git(origin, 'merge-base', '--is-ancestor', scriptSha, 'main');
  const status = git(home, 'status', '--porcelain').split('\n');
  assert.ok(status.includes(' M INDEX.md'), status.join('\n'));
  assert.ok(status.includes('?? scratch.md'), status.join('\n'));
  assert.equal(readFileSync(join(home, 'INDEX.md'), 'utf8'), 'index edited\n');
  assert.equal(mergeHead(), false);
});

test('home commit aborts a conflicting merge, lists the files and loses nothing', t => {
  const { home, origin, other, git, run, mergeHead } = fixture(t);
  writeFileSync(join(other, plan), 'line one\nline two from other\n');
  git(other, 'commit', '-q', '-am', 'Other machine');
  git(other, 'push', '-q', 'origin', 'main');
  const otherSha = git(other, 'rev-parse', 'HEAD');
  writeFileSync(join(home, plan), 'line one\nline two from home\n');
  writeFileSync(join(home, 'INDEX.md'), 'index edited\n');
  writeFileSync(join(home, 'scratch.md'), 'scratch\n');
  const result = run('Update the plan');
  assert.equal(result.status, 1);
  assert.equal(result.json.error, 'merge conflict');
  assert.deepEqual(result.json.files, [plan]);
  assert.equal(result.json.committed, true);
  assert.equal(mergeHead(), false);
  assert.equal(git(home, 'log', '-1', '--format=%s'), 'Update the plan');
  assert.equal(readFileSync(join(home, plan), 'utf8'), 'line one\nline two from home\n');
  assert.equal(git(origin, 'rev-parse', 'main'), otherSha);
  assert.equal(readFileSync(join(home, 'INDEX.md'), 'utf8'), 'index edited\n');
  assert.ok(existsSync(join(home, 'scratch.md')));
  assert.ok(git(home, 'status', '--porcelain').split('\n').includes('?? scratch.md'));
});
