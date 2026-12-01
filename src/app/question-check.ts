import { join } from 'node:path';
import { askJev } from '../infrastructure/jev/jev-client.js';
import { contextFiles } from '../infrastructure/filesystem/context-files.js';
import { claudeQuestionContext } from '../infrastructure/transcript/claude-turn.js';
import { piQuestionContext } from '../infrastructure/transcript/pi-turn.js';
import { DEFAULT_QUESTION_CHECK_THRESHOLD } from '../modules/projects/public.js';
import type { Project } from '../modules/projects/public.js';
import type { AppCommand } from './commands.js';
import { readProjectFlow } from './project-flow.js';
import type { SessionRunner } from './session-operations.js';

export const JEV_MODEL = 'typesafe/jev-1.14';

export const QUESTIONS: Record<string, string> = {
  answered: 'the task card, the engineer\'s last message or the agent\'s text already states or implies the answer',
  continue: 'the question only asks whether to continue, retry, repeat or launch a step that is already agreed, or only confirms the agent\'s own recommendation',
  implementation: 'the options differ only in technical implementation; the engineer or the users would get the same result whichever is taken',
  obvious: 'one option clearly follows the principles and normal engineering practice, and the others break them or differ only in small things',
  product_fork: 'the options lead to a materially different result for the engineer: scope, what users see, the concept or approach of the solution, which service or model carries it, where it runs, cost or limits, or an irreversible or outward action',
};

export const HARD = new RegExp(String.raw`релиз|release|миграц|migrat|удал\w* (данн|баз|истор)|секрет|secret|деньг|оплат|бюджет закуп|чуж\w* (машин|хост)`, 'i');

export const SECRET = new RegExp([
  String.raw`\bsk-[A-Za-z0-9_\-]{16,}`, String.raw`gh[pousr]_[A-Za-z0-9]{20,}`, String.raw`github_pat_`, String.raw`xox[abpr]-`, String.raw`AKIA[0-9A-Z]{16}`,
  String.raw`-----BEGIN`, String.raw`eyJ[A-Za-z0-9_\-]{20,}\.`, String.raw`(?i:password|passwd|пароль|api[_ -]?key|token|токен|secret)\s*[:=]\s*\S{6,}`,
  String.raw`\b[A-Fa-f0-9]{40,}\b`, String.raw`\b[A-Za-z0-9+]{48,}={0,2}`,
].join('|'));

const CARD = 6000;
const ENGINEER = 1500;
const AGENT_TEXT = 3000;
const NOISE = ['answered', 'continue', 'implementation', 'obvious'];

export interface QuestionInput { t: number; principles: string; card: string; engineer: string; agentText: string; question: string; options: string[] }
export interface JevDeps { fetch?: typeof globalThis.fetch; apiKey(): string | undefined; signal?: AbortSignal }

const number = (value: number) => String(Math.round(value * 1000) / 1000);

export function decide(p: Record<string, number | undefined>, t: number): { ask: boolean; reason: string } {
  const fork = p.product_fork ?? 0;
  const [noise, value] = NOISE.map(k => [k, p[k] ?? 0] as const).reduce((a, b) => b[1] > a[1] ? b : a);
  if (fork > 1 - t) return { ask: true, reason: 'jev: product_fork ' + number(fork) + ' > ' + number(1 - t) };
  if (!NOISE.some(k => (p[k] ?? 0) > t)) return { ask: true, reason: 'jev: no noise above t ' + number(t) + ' (strongest ' + noise + ' ' + number(value) + ')' };
  return { ask: false, reason: 'jev: ' + noise + ' ' + number(value) + ' > t ' + number(t) + '; product_fork ' + number(fork) + ' ≤ ' + number(1 - t) };
}

export async function checkQuestion(deps: JevDeps, input: QuestionInput): Promise<{ ask: boolean; reason: string }> {
  if (input.t >= 1) return { ask: true, reason: 'threshold 1: the check is off' };
  if (HARD.test([input.question, ...input.options].join(' '))) return { ask: true, reason: 'a hard word: always the engineer\'s' };
  const card = input.card.slice(0, CARD);
  const engineer = input.engineer.slice(0, ENGINEER);
  const agentText = input.agentText.slice(-AGENT_TEXT);
  if (SECRET.test([agentText, engineer, input.question, ...input.options].join(' '))) return { ask: true, reason: 'the input looks like a secret' };
  try {
    const apiKey = deps.apiKey();
    if (!apiKey) return { ask: true, reason: 'no OpenRouter key' };
    const p = await askJev({ apiKey, ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }), ...(deps.signal === undefined ? {} : { signal: deps.signal }) }, JEV_MODEL,
      { task_card: SECRET.test(card) ? '' : card, engineer_last_message: engineer, agent_text_before_question: agentText,
        question: input.question, options: input.options, principles: input.principles }, QUESTIONS);
    if (p.product_fork === undefined) return { ask: true, reason: 'jev gave no product_fork' };
    return decide(p, input.t);
  } catch { return { ask: true, reason: 'jev failed' }; }
}

export interface AskCheckDeps extends JevDeps { readFile(path: string): string | undefined }

const DEADLINE = 20_000;
type Lookup = { run(name: 'project_list', input: Record<string, never>): Promise<unknown>; run(name: 'task_show', input: { key: string }): Promise<unknown> };

const REASON_TAIL = 'Record it as «решено без вас» in the plan\'s «Решения плана» when planning, otherwise in the «принято без вас» list of the run\'s report'
  + ' (docs/PIPELINE.md, «Where /flow waits for the engineer»). It is journaled already.';

export async function askCheck(runner: SessionRunner, backend: Lookup, root: string, c: Extract<AppCommand, { name: 'ask_check' }>,
  deps: AskCheckDeps): Promise<unknown> {
  const asked = c.hook === undefined ? { ask: true } : '';
  try {
    const agent = c.hook === undefined ? c.agent : 'claude';
    const nativeId = c.hook === undefined ? c.nativeId : c.hook.nativeId;
    if (agent === undefined || nativeId === undefined) return asked;
    const questions = c.hook === undefined
      ? c.question === undefined || c.options === undefined ? [] : [{ question: c.question, options: c.options, call: c.call }]
      : c.hook.questions.map((q, index) => ({ ...q, call: c.hook!.call + '#' + index }));
    if (questions.length === 0 || questions.some(q => q.options.length < 2)) return asked;
    const { key } = await runner.run('session_key', { agent, nativeId });
    if (key === null) return asked;
    const code = /^([A-Z]+)(?:-\d+)?$/.exec(key)?.[1];
    const project = code === undefined ? undefined
      : (await backend.run('project_list', {}) as { projects: Project[] }).projects.find(p => p.code === code);
    const t = project === undefined ? DEFAULT_QUESTION_CHECK_THRESHOLD
      : readProjectFlow(contextFiles(root), project).flow.questionCheckThreshold ?? DEFAULT_QUESTION_CHECK_THRESHOLD;
    const principles = [join(root, 'vision.md'), ...(project === undefined ? [] : [join(root, 'projects', project.org, project.slug, 'vision.md')])]
      .flatMap(path => deps.readFile(path) ?? []).join('\n\n');
    const card = /^[A-Z]+-\d+$/.test(key)
      ? deps.readFile(join(root, (await backend.run('task_show', { key }) as { contextDir: string }).contextDir, 'source.md')) ?? '' : '';
    let context: { engineer: string; agentText: string } | undefined;
    if (agent === 'claude') {
      const transcript = c.hook?.transcript;
      const found = transcript === undefined ? undefined : claudeQuestionContext(transcript);
      if (c.hook !== undefined && found === undefined) return asked;
      if (found?.explained) return asked;
      context = found;
    } else context = c.file === undefined ? undefined : piQuestionContext(c.file);
    const apiKey = t >= 1 ? undefined : deps.apiKey();
    const shared = { ...deps, apiKey: () => apiKey, signal: deps.signal ?? AbortSignal.timeout(DEADLINE) };
    const verdicts = await Promise.all(questions.map(q => checkQuestion(shared, { t, principles, card, engineer: context?.engineer ?? '',
      agentText: context?.agentText ?? '', question: q.question, options: q.options })));
    if (verdicts.some(verdict => verdict.ask)) return asked;
    const reasons = verdicts.map(verdict => verdict.reason);
    const { rejected } = await runner.run('journal_turn', { agent, nativeId, entries: questions.map((q, index) => ({ kind: 'decision' as const,
      data: { by: 'question_check', question: q.question, options: q.options, chosen: q.options[0]!, reason: reasons[index]!, session: nativeId,
        ...(q.call === undefined ? {} : { call: q.call }) } })) });
    if (rejected.length > 0) return asked;
    if (c.hook === undefined) return { ask: false, chosen: questions[0]!.options[0]!, reason: reasons[0]! };
    const reason = 'mypi question check: not asked — noise (' + reasons.join('; ') + '). Proceed with the recommended option:\n'
      + questions.map(q => '«' + q.question + '» → «' + q.options[0] + '»').join('\n') + '\n' + REASON_TAIL;
    return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }) + '\n';
  } catch { return asked; }
}
