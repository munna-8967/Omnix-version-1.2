export type ChatTimingUiFields = Record<
  string,
  string | number | boolean | undefined
>;

export function createChatTimingUi() {
  const timingId =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const startedAt = performance.now();

  return {
    timingId,
    now: () => performance.now(),
    durationMs: (time: number) =>
      Math.max(0, Math.round(performance.now() - time)),
    mark(event: string, fields: ChatTimingUiFields = {}) {
      console.info("CHAT-TIMING-UI", {
        ...fields,
        timingId,
        elapsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
        event,
      });
    },
  };
}
