import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { askCheck, checkQuestion, decide } from '../../src/app/question-check.js';
import type { AppCommand } from '../../src/app/commands.js';
import { questionInput } from '../../src/app/session-input.js';
import type { SessionRunner } from '../../src/app/session-operations.js';
import { claudeQuestionContext, claudeTurnJournal } from '../../src/infrastructure/transcript/claude-turn.js';
import type { QuestionInput } from '../../src/app/question-check.js';
import { openRouterKey } from '../../src/infrastructure/jev/openrouter-key.js';

type Call = { url: string; init: RequestInit };

function jev(answer: Record<string, number> | (() => Response | Promise<Response>)) {
  const calls: Call[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (typeof answer === 'function') return answer();
    return new Response(JSON.stringify({ answers: Object.fromEntries(Object.entries(answer).map(([k, noul]) => [k, { noul }])) }));
  }) as unknown as typeof globalThis.fetch;
  return { calls, deps: { fetch, apiKey: () => 'fake-key' } };
}

const input: QuestionInput = { t: 0.7, principles: 'P', card: 'card', engineer: 'go on', agentText: 'step 2 done',
  question: 'Продолжить со следующим шагом?', options: ['Продолжить', 'Остановиться'] };

test('the rule at t 0.7 is MP-184 «jev fork>.3 or no noise>.7»', () => {
  assert.equal(decide({ product_fork: 0.31, answered: 0.95 }, 0.7).ask, true);
  assert.equal(decide({ product_fork: 0.29, answered: 0.71 }, 0.7).ask, false);
  assert.equal(decide({ product_fork: 0.1, answered: 0.7, continue: 0.6, implementation: 0.5, obvious: 0.2 }, 0.7).ask, true);
  assert.equal(decide({ product_fork: 0.29, answered: 0.75 }, 0.8).ask, true);
  assert.equal(decide({ product_fork: 0.29, answered: 0.75 }, 0.7).ask, false);
  assert.equal(decide({ product_fork: 0.99, obvious: 0.01 }, 0).ask, false);
  assert.equal(decide({ product_fork: 0.99 }, 0).ask, true);
  const { reason } = decide({ product_fork: 0.29, answered: 0.71, continue: 0.9 }, 0.7);
  assert.equal(reason, 'jev: continue 0.9 > t 0.7; product_fork 0.29 ≤ 0.3');
  assert.doesNotMatch(reason, /"[^"]*"="[^"]*"/);
});

test('a noise question is not asked and a fork is', async () => {
  const noise = jev({ answered: 0.2, continue: 0.95, implementation: 0.1, obvious: 0.3, product_fork: 0.05 });
  assert.deepEqual(await checkQuestion(noise.deps, input), { ask: false, reason: 'jev: continue 0.95 > t 0.7; product_fork 0.05 ≤ 0.3' });
  assert.equal(noise.calls.length, 1);
  const fork = jev({ answered: 0.9, continue: 0.1, implementation: 0.1, obvious: 0.1, product_fork: 0.8 });
  assert.equal((await checkQuestion(fork.deps, input)).ask, true);
});

test('threshold 1, hard words and secrets ask without calling Jev', async () => {
  const noise = { answered: 0.99, continue: 0.99, implementation: 0.99, obvious: 0.99, product_fork: 0 };
  for (const changed of [{ t: 1 }, { question: 'Готовить релиз?' }, { options: ['Миграция', 'Ничего'] },
    { agentText: 'key sk-abcdefghijklmnopqrstuvwxyz' }, { engineer: 'token: abcdefgh123' }]) {
    const { calls, deps } = jev(noise);
    assert.equal((await checkQuestion(deps, { ...input, ...changed })).ask, true, JSON.stringify(changed));
    assert.equal(calls.length, 0);
  }
  const t0 = jev({ answered: 0.01, product_fork: 0.99 });
  assert.equal((await checkQuestion(t0.deps, { ...input, t: 0 })).ask, false);
});

test('a secret only in the card drops the card from the state', async () => {
  const { calls, deps } = jev({ continue: 0.9, product_fork: 0 });
  assert.equal((await checkQuestion(deps, { ...input, card: 'github_pat_x' })).ask, false);
  assert.equal(JSON.parse(calls[0]!.init.body as string).state.task_card, '');
});

test('any Jev failure asks', async () => {
  const failures: (() => Response | Promise<Response>)[] = [
    () => { throw new TypeError('fetch failed'); },
    () => { throw new DOMException('timed out', 'TimeoutError'); },
    () => new Response('{}', { status: 500 }),
    () => new Response('{"usage":{}}'),
    () => new Response('not json'),
    () => new Response('{"answers":{"continue":{"noul":0.9}}}'),
  ];
  for (const failure of failures) {
    const { calls, deps } = jev(failure);
    assert.equal((await checkQuestion(deps, input)).ask, true);
    assert.equal(calls.length, 1);
  }
  const { calls, deps } = jev({ continue: 0.9, product_fork: 0 });
  assert.equal((await checkQuestion({ ...deps, apiKey: () => undefined }, input)).ask, true);
  assert.equal(calls.length, 0);
});

test('the Jev request is one POST to System One with the key, the model, the state and five noul questions', async () => {
  const { calls, deps } = jev({ continue: 0.9, product_fork: 0 });
  await checkQuestion(deps, input);
  assert.equal(calls.length, 1);
  const { url, init } = calls[0]!;
  assert.equal(url, 'https://openrouter.ai/api/v1/systemone');
  assert.equal(init.method, 'POST');
  assert.deepEqual(init.headers, { Authorization: 'Bearer fake-key', 'Content-Type': 'application/json' });
  assert.ok(init.signal instanceof AbortSignal);
  const body = JSON.parse(init.body as string);
  assert.equal(body.model, 'typesafe/jev-1.14');
  assert.deepEqual(body.state, { task_card: 'card', engineer_last_message: 'go on', agent_text_before_question: 'step 2 done',
    question: 'Продолжить со следующим шагом?', options: ['Продолжить', 'Остановиться'], principles: 'P' });
  assert.deepEqual(Object.keys(body.questions), ['answered', 'continue', 'implementation', 'obvious', 'product_fork']);
  for (const question of Object.values(body.questions) as { type: string; instructions: string }[]) {
    assert.equal(question.type, 'noul');
    assert.ok(question.instructions.length > 0);
  }
});

test('the OpenRouter key comes from the environment, else from Pi auth.json as a string or a !command', () => {
  const files: Record<string, string> = {};
  const read = (path: string) => files[path];
  const runs: string[] = [];
  const run = (command: string) => { runs.push(command); return command === 'printf fake' ? 'fake\n' : undefined; };
  assert.equal(openRouterKey({ OPENROUTER_API_KEY: 'env-fake', PI_CODING_AGENT_DIR: '/pi' }, read, run), 'env-fake');
  assert.equal(openRouterKey({ PI_CODING_AGENT_DIR: '/pi' }, read, run), undefined);
  files['/pi/auth.json'] = '{"openrouter":{"type":"api_key","key":"file-fake"}}';
  assert.equal(openRouterKey({ PI_CODING_AGENT_DIR: '/pi' }, read, run), 'file-fake');
  files['/pi/auth.json'] = '{"openrouter":{"key":"!printf fake"}}';
  assert.equal(openRouterKey({ PI_CODING_AGENT_DIR: '/pi' }, read, run), 'fake');
  assert.deepEqual(runs, ['printf fake']);
  for (const text of ['{"openrouter":{"key":"!false"}}', '{"anthropic":{"key":"x"}}', '{"openrouter":{"key":""}}', 'not json', 'null']) {
    files['/pi/auth.json'] = text;
    assert.equal(openRouterKey({ PI_CODING_AGENT_DIR: '/pi' }, read, run), undefined, text);
  }
  assert.equal(openRouterKey({ PI_CODING_AGENT_DIR: '/pi' }, () => { throw new Error('EACCES'); }, run), undefined);
});

const NOISE = { answered: 0.1, continue: 0.95, implementation: 0.1, obvious: 0.1, product_fork: 0.05 };
const FORK = { answered: 0.9, continue: 0.1, implementation: 0.1, obvious: 0.1, product_fork: 0.8 };

function home(t: TestContext, flow?: string) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'mypi-ask-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'projects', 'one', 'project', 'tasks', 'MP-7-x'), { recursive: true });
  writeFileSync(join(root, 'vision.md'), 'home vision');
  writeFileSync(join(root, 'claude.jsonl'), JSON.stringify({ type: 'user', turnOrigin: 'human', message: { role: 'user', content: 'сделай' } }) + '\n');
  writeFileSync(join(root, 'projects', 'one', 'project', 'vision.md'), 'project vision');
  writeFileSync(join(root, 'projects', 'one', 'project', 'tasks', 'MP-7-x', 'source.md'), 'task card');
  if (flow !== undefined) writeFileSync(join(root, 'projects', 'one', 'project', 'flow.json'), flow);
  return root;
}

function session(key: string | null, rejected: { index: number; error: string }[] = []) {
  const journal: unknown[] = [], lookups: string[] = [];
  const runner = { remote: false, device: 'd', run: async (name: string, input: { entries?: unknown[] }) => {
    if (name === 'session_key') return { key };
    journal.push(...input.entries!);
    return { key, saved: [], rejected };
  } } as unknown as SessionRunner;
  const backend = { run: async (name: string) => (lookups.push(name), name) === 'project_list'
    ? { projects: [{ id: 1, org: 'one', slug: 'project', code: 'MP', checkoutPath: null, repository: null }] }
    : { contextDir: 'projects/one/project/tasks/MP-7-x' } };
  return { runner, backend, journal, lookups };
}

const readFile = (path: string) => { try { return readFileSync(path, 'utf8'); } catch { return undefined; } };

function hookText(questions: { question: string; options: { label: string }[] }[], transcript?: string): string {
  return JSON.stringify({ hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'AskUserQuestion', tool_use_id: 'q9',
    ...(transcript === undefined ? {} : { transcript_path: transcript }), tool_input: { questions } });
}

const labels = [{ label: 'A (рекомендую)' }, { label: 'B' }, { label: 'Не понимаю вопрос — поясни' }];
const hook = (text: string): Extract<AppCommand, { name: 'ask_check' }> => ({ name: 'ask_check', hook: questionInput(text) });

test('the hook input drops the explain option and the recommendation mark from the labels', () => {
  assert.deepEqual(questionInput(hookText([{ question: 'Q?', options: labels }], '/t.jsonl')),
    { nativeId: 's1', transcript: '/t.jsonl', call: 'q9', questions: [{ question: 'Q?', options: ['A', 'B'] }] });
  assert.throws(() => questionInput(JSON.stringify({ hook_event_name: 'PreToolUse', session_id: 's1', tool_name: 'Bash', tool_use_id: 'x', tool_input: {} })),
    /Invalid PreToolUse hook input/);
});

test('ask check --hook denies a noise question with the recommended option and journals it', async t => {
  const root = home(t);
  const { runner, backend, journal } = session('MP-7');
  const { calls, deps } = jev(NOISE);
  const output = await askCheck(runner, backend, root, hook(hookText([{ question: 'Continue?', options: labels }], join(root, 'claude.jsonl'))), { ...deps, readFile }) as string;
  const parsed = JSON.parse(output);
  assert.equal(parsed.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(parsed.hookSpecificOutput.permissionDecision, 'deny');
  const reason = parsed.hookSpecificOutput.permissionDecisionReason as string;
  assert.match(reason, /^mypi question check: not asked — noise \(jev: continue 0\.95 > t 0\.7; product_fork 0\.05 ≤ 0\.3\)/);
  assert.match(reason, /«Continue\?» → «A»/);
  assert.match(reason, /«решено без вас».*«принято без вас».*It is journaled already\.$/s);
  assert.doesNotMatch(reason, /"[^"]*"="[^"]*"/);
  const state = JSON.parse(calls[0]!.init.body as string).state;
  assert.deepEqual([state.options, state.task_card, state.principles], [['A', 'B'], 'task card', 'home vision\n\nproject vision']);
  assert.deepEqual(journal, [{ kind: 'decision', data: { by: 'question_check', question: 'Continue?', options: ['A', 'B'], chosen: 'A',
    reason: 'jev: continue 0.95 > t 0.7; product_fork 0.05 ≤ 0.3', session: 's1', call: 'q9#0' } }]);
});

test('a fork, a mixed call, no session key, threshold 1 from flow.json or a rejected journal write asks', async t => {
  const cases: [string, Record<string, number>, string | null, string | undefined, { question: string; options: { label: string }[] }[], number, { index: number; error: string }[]][] = [
    ['fork', FORK, 'MP-7', undefined, [{ question: 'Where?', options: labels }], 1, []],
    ['mixed', NOISE, 'MP-7', undefined, [{ question: 'Continue?', options: labels }, { question: 'Release now?', options: labels }], 1, []],
    ['no key', NOISE, null, undefined, [{ question: 'Continue?', options: labels }], 0, []],
    ['threshold 1', NOISE, 'MP', '{"questionCheckThreshold":1}', [{ question: 'Continue?', options: labels }], 0, []],
    ['one option', NOISE, 'MP', undefined, [{ question: 'Continue?', options: [{ label: 'A' }, { label: 'Не понимаю вопрос — поясни' }] }], 0, []],
    ['rejected', NOISE, 'MP-7', undefined, [{ question: 'Continue?', options: labels }], 1, [{ index: 0, error: 'invalid' }]],
  ];
  for (const [name, answer, key, flow, questions, fetched, rejected] of cases) {
    const root = home(t, flow);
    const { runner, backend, journal } = session(key, rejected);
    const { calls, deps } = jev(answer);
    assert.equal(await askCheck(runner, backend, root, hook(hookText(questions, join(root, 'claude.jsonl'))), { ...deps, readFile }), '', name);
    assert.equal(calls.length, fetched, name);
    assert.equal(journal.length, name === 'rejected' ? 1 : 0, name);
  }
});

test('the re-ask after «Не понимаю вопрос — поясни» is always asked', async t => {
  const root = home(t);
  const path = join(root, 'claude.jsonl');
  const records = [
    { type: 'user', turnOrigin: 'human', message: { role: 'user', content: 'сделай' } },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Шаг готов.' },
      { type: 'tool_use', id: 'q1', name: 'AskUserQuestion', input: { questions: [{ question: 'Continue?', options: labels }] } }] } },
    { type: 'user', toolUseResult: { answers: { 'Continue?': 'Не понимаю вопрос — поясни' } }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'q1', content: 'answered' }] } },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'q9', name: 'AskUserQuestion', input: { questions: [{ question: 'Go on?', options: labels }] } }] } },
  ];
  writeFileSync(path, records.map(r => JSON.stringify(r) + '\n').join(''));
  assert.deepEqual(claudeQuestionContext(path), { engineer: 'сделай', agentText: 'Шаг готов.', explained: true });
  const { runner, backend, journal } = session('MP-7');
  const { calls, deps } = jev(NOISE);
  assert.equal(await askCheck(runner, backend, root, hook(hookText([{ question: 'Go on?', options: labels }], path)), { ...deps, readFile }), '');
  assert.deepEqual([calls.length, journal.length], [0, 0]);
  writeFileSync(path, records.slice(0, 2).map(r => JSON.stringify(r) + '\n').join(''));
  assert.equal(claudeQuestionContext(path)!.explained, false);
});

test('a deny reason in a tool_result yields no decision (MP-138 skips at src/app/session-input.ts:83 and claude-turn.ts:116 drop only the explain answer)', t => {
  const root = home(t);
  const path = join(root, 'claude.jsonl');
  const reason = 'mypi question check: not asked — noise (jev: continue 0.95 > t 0.7; product_fork 0.05 ≤ 0.3). Proceed with the recommended option:\n«Continue?» → «A»';
  writeFileSync(path, [
    { type: 'user', turnOrigin: 'human', message: { role: 'user', content: 'сделай' } },
    { type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'q1', name: 'AskUserQuestion', input: { questions: [{ question: 'Continue?', options: labels }] } }] } },
    { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'q1', is_error: true, content: reason }] } },
  ].map(r => JSON.stringify(r) + '\n').join(''));
  assert.deepEqual(claudeTurnJournal(path)!.decisions, []);
  assert.equal(claudeQuestionContext(path)!.explained, false);
});

test('ask check for Pi prints the taken option and reads the engineer and agent text from the session file', async t => {
  const root = home(t);
  const file = join(root, 'pi.jsonl');
  writeFileSync(file, [
    { type: 'session', cwd: root },
    { type: 'message', id: 'm1', message: { role: 'user', content: [{ type: 'text', text: 'давай дальше' }] } },
    { type: 'message', id: 'm2', message: { role: 'assistant', content: [{ type: 'text', text: 'Сделал шаг 1.' }] } },
  ].map(r => JSON.stringify(r) + '\n').join(''));
  const { runner, backend, journal } = session('MP-7');
  const { calls, deps } = jev(NOISE);
  const output = await askCheck(runner, backend, root, { name: 'ask_check', agent: 'pi', nativeId: 'p1', file, call: 'c1', question: 'Continue?', options: ['A', 'B'] },
    { ...deps, readFile });
  assert.deepEqual(output, { ask: false, chosen: 'A', reason: 'jev: continue 0.95 > t 0.7; product_fork 0.05 ≤ 0.3' });
  const state = JSON.parse(calls[0]!.init.body as string).state;
  assert.deepEqual([state.engineer_last_message, state.agent_text_before_question], ['давай дальше', 'Сделал шаг 1.']);
  assert.equal((journal[0] as { data: { call: string; session: string } }).data.call, 'c1');
  const fork = jev(FORK);
  assert.deepEqual(await askCheck(runner, backend, root, { name: 'ask_check', agent: 'pi', nativeId: 'p1', question: 'Where?', options: ['A', 'B'] },
    { ...fork.deps, readFile }), { ask: true });
});

test('the hook asks without a readable transcript: the re-ask after explain could not be seen', async t => {
  const root = home(t);
  for (const transcript of [undefined, join(root, 'missing.jsonl')]) {
    const { runner, backend, journal } = session('MP-7');
    const { calls, deps } = jev(NOISE);
    assert.equal(await askCheck(runner, backend, root, hook(hookText([{ question: 'Continue?', options: labels }], transcript)), { ...deps, readFile }), '');
    assert.deepEqual([calls.length, journal.length], [0, 0]);
  }
});

test('an organization chat with a hyphen is checked with t 0.7 and no task card', async t => {
  const root = home(t);
  const { runner, backend, journal, lookups } = session('tb-ff');
  const { calls, deps } = jev(NOISE);
  const output = await askCheck(runner, backend, root, hook(hookText([{ question: 'Continue?', options: labels }], join(root, 'claude.jsonl'))),
    { ...deps, readFile }) as string;
  assert.match(JSON.parse(output).hookSpecificOutput.permissionDecisionReason, /continue 0\.95 > t 0\.7/);
  assert.deepEqual(lookups, []);
  const state = JSON.parse(calls[0]!.init.body as string).state;
  assert.deepEqual([state.task_card, state.principles], ['', 'home vision']);
  assert.equal(journal.length, 1);
});

test('the questions of one call share one key lookup and one deadline', async t => {
  const root = home(t);
  const { runner, backend, journal } = session('MP-7');
  const deadline = new AbortController();
  const signals: AbortSignal[] = [];
  const fetch = (async (_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
    const signal = init.signal!;
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    signals.push(signal);
    if (signals.length === 2) deadline.abort();
  })) as unknown as typeof globalThis.fetch;
  let lookups = 0;
  const output = await askCheck(runner, backend, root,
    hook(hookText([{ question: 'Continue?', options: labels }, { question: 'Go on?', options: labels }], join(root, 'claude.jsonl'))),
    { fetch, apiKey: () => { lookups++; return 'fake-key'; }, signal: deadline.signal, readFile });
  assert.equal(output, '');
  assert.deepEqual([signals.length, signals.every(signal => signal.aborted), lookups, journal.length], [2, true, 1, 0]);
});
