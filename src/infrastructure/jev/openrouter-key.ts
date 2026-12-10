import { homedir } from 'node:os';
import { join } from 'node:path';

export function openRouterKey(env: Readonly<Record<string, string | undefined>>, readFile: (path: string) => string | undefined,
  run: (command: string) => string | undefined): string | undefined {
  if (env.OPENROUTER_API_KEY) return env.OPENROUTER_API_KEY;
  try {
    const text = readFile(join(env.PI_CODING_AGENT_DIR ?? join(homedir(), '.pi', 'agent'), 'auth.json'));
    if (text === undefined) return undefined;
    const value = (JSON.parse(text) as { openrouter?: { key?: unknown } } | null)?.openrouter?.key;
    if (typeof value !== 'string') return undefined;
    const key = (value.startsWith('!') ? run(value.slice(1)) ?? '' : value).trim();
    return key === '' ? undefined : key;
  } catch { return undefined; }
}
