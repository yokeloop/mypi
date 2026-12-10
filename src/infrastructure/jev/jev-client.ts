const JEV_URL = 'https://openrouter.ai/api/v1/systemone';

export interface JevOptions { fetch?: typeof globalThis.fetch; apiKey: string; timeoutMs?: number; signal?: AbortSignal }

export async function askJev({ fetch = globalThis.fetch, apiKey, timeoutMs = 15_000, signal }: JevOptions, model: string,
  state: Record<string, unknown>, questions: Record<string, string>): Promise<Record<string, number | undefined>> {
  let response: Response;
  try {
    response = await fetch(JEV_URL, { method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, state,
        questions: Object.fromEntries(Object.entries(questions).map(([k, instructions]) => [k, { type: 'noul', instructions }])) }),
      signal: signal === undefined ? AbortSignal.timeout(timeoutMs) : AbortSignal.any([AbortSignal.timeout(timeoutMs), signal]) });
  } catch (error) { throw new Error('Jev request failed: ' + (error instanceof Error ? error.name : 'error')); }
  if (!response.ok) throw new Error('Jev answered HTTP ' + response.status);
  let body: unknown;
  try { body = await response.json(); } catch { throw new Error('Jev answered no JSON'); }
  const answers = (body as { answers?: unknown } | null)?.answers;
  if (typeof answers !== 'object' || answers === null) throw new Error('Jev answered without answers');
  return Object.fromEntries(Object.keys(questions).map(k => {
    const value = (answers as Record<string, { noul?: unknown } | undefined>)[k]?.noul;
    return [k, typeof value === 'number' && Number.isFinite(value) ? value : undefined];
  }));
}
