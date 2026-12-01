export type TurnAction =
  | { kind: 'write'; path: string; cwd?: string; content?: string }
  | { kind: 'bash'; command: string; cwd?: string }
  | { kind: 'publish'; content?: string; title?: string }
  | { kind: 'context_write'; paths: string[] };
export type Published = { url: string; title?: string };
export type TurnDecision = { call: string; question: string; options: string[]; chosen: string };
export const EXPLAIN_OPTION = 'Не понимаю вопрос — поясни';
export type TurnActionReader = (transcriptPath: string) => TurnAction[] | undefined;
