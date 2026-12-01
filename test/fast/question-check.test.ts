import test from 'node:test';
import assert from 'node:assert/strict';
import { checkQuestion, decide } from '../../src/app/question-check.js';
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
