export type EventKind = 'turn_end' | 'waiting' | 'milestone' | 'message';
export type MessageRelation = 'parent' | 'child' | 'other';
export interface EventRow { id: number; fromKey: string; toKey: string; kind: EventKind; message: string; createdAt: string; deliveredAt: string | null; relation?: MessageRelation }
export interface EventStore {
  transaction<T>(fn: () => T): T;
  add(row: Omit<EventRow, 'id' | 'deliveredAt'>): number;
  pending(toKey: string | null): EventRow[];
  lastDelivered(toKey: string): EventRow[];
  lastMessageSender(toKey: string, fromKeys: string[]): string | undefined;
  claim(toKey: string, sessionId: number, at: string, options: { messagesOnly?: boolean; takeOver?: boolean }): EventRow[];
  release(ids: number[], sessionId: number): void;
  deliver(ids: number[], at: string, claimedBy?: number | null): void;
  browse(filter: { to?: string; from?: string; kind?: EventKind; delivered?: boolean; before?: number }): Iterable<EventRow>;
}
export type EventTransport = (socket: string, events: { id: number; text: string }[]) => Promise<number[]>;
export interface TurnPrompt { origin: string; text: string }
export type TurnPromptReader = (transcriptPath: string) => TurnPrompt | undefined;
