import { askJev } from '../infrastructure/jev/jev-client.js';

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
export interface JevDeps { fetch?: typeof globalThis.fetch; apiKey(): string | undefined }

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
    const p = await askJev({ apiKey, ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }) }, JEV_MODEL,
      { task_card: SECRET.test(card) ? '' : card, engineer_last_message: engineer, agent_text_before_question: agentText,
        question: input.question, options: input.options, principles: input.principles }, QUESTIONS);
    if (p.product_fork === undefined) return { ask: true, reason: 'jev gave no product_fork' };
    return decide(p, input.t);
  } catch { return { ask: true, reason: 'jev failed' }; }
}
