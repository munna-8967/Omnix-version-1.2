import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";

export type ChatTimingFields = Record<
  string,
  string | number | boolean | undefined
>;

type ChatTimingWriter = (
  fields: Record<string, unknown>,
  message: string,
) => void;

export interface ChatTiming {
  readonly requestId: string;
  now(): number;
  durationMs(startedAt: number): number;
  nextOpenRouterHttpAttempt(): number;
  mark(event: string, fields?: ChatTimingFields): void;
}

const timingContext = new AsyncLocalStorage<ChatTiming>();

export function createChatTiming(
  write: ChatTimingWriter,
  suppliedRequestId?: string,
): ChatTiming {
  const requestId = suppliedRequestId ?? randomUUID();
  const startedAt = performance.now();
  let openRouterHttpAttempt = 0;

  return {
    requestId,
    now: () => performance.now(),
    durationMs: (time) => Math.max(0, Math.round(performance.now() - time)),
    nextOpenRouterHttpAttempt: () => ++openRouterHttpAttempt,
    mark(event, fields = {}) {
      write(
        {
          ...fields,
          timingId: requestId,
          elapsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
          event,
          tag: "[CHAT-TIMING]",
        },
        `[CHAT-TIMING] ${event}`,
      );
    },
  };
}

export function runWithChatTiming<T>(
  timing: ChatTiming,
  callback: () => T,
): T {
  return timingContext.run(timing, callback);
}

export function markCurrentChatTiming(
  event: string,
  fields?: ChatTimingFields,
): void {
  timingContext.getStore()?.mark(event, fields);
}

export function nextOpenRouterHttpAttempt(): number | undefined {
  return timingContext.getStore()?.nextOpenRouterHttpAttempt();
}
