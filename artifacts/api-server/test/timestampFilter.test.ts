import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTimestampedChatHistory,
  createTimestampFilter,
} from "../src/lib/timestampFilter.ts";

test("removes a timestamp marker split across chunks", () => {
  const filter = createTimestampFilter();

  assert.equal(filter.push("A response [Sent a"), "A response ");
  assert.equal(
    filter.push("t: 2026-10-16T08:30:00.000Z]\ncontinues."),
    "continues.",
  );
  assert.equal(filter.flush(), "");
});

test("removes multiple timestamp markers from one stream", () => {
  const filter = createTimestampFilter();
  const result =
    filter.push("First[Sent at: 2026-10-16T08:30:00.000Z]\nSecond") +
    filter.push("[Sent at: 2026-10-16T08:31:00.000Z] \nThird") +
    filter.flush();

  assert.equal(result, "FirstSecondThird");
});

test("preserves malformed markers as ordinary response text", () => {
  const filter = createTimestampFilter();
  const malformed = "Literal [Sent at:] and [Sent at malformed] text.";

  assert.equal(filter.push(malformed), malformed);
  assert.equal(filter.flush(), "");
});

test("does not leak an incomplete marker when a stream ends", () => {
  const filter = createTimestampFilter();

  assert.equal(filter.push("Safe response [Sent at: 2026-10-16T08:"), "Safe response ");
  assert.equal(filter.flush(), "");
});

test("prefixes historical and current user messages, not assistant messages", () => {
  const history = buildTimestampedChatHistory(
    [
      {
        role: "user",
        content: "Earlier question",
        createdAt: new Date("2026-10-16T08:00:00.000Z"),
      },
      {
        role: "assistant",
        content: "Earlier answer",
        createdAt: new Date("2026-10-16T08:01:00.000Z"),
      },
    ],
    "2026-10-16T08:30:00.000Z",
    "Current question",
  );

  assert.deepEqual(history, [
    {
      role: "user",
      content: "[Sent at: 2026-10-16T08:00:00.000Z]\nEarlier question",
    },
    { role: "assistant", content: "Earlier answer" },
    {
      role: "user",
      content: "[Sent at: 2026-10-16T08:30:00.000Z]\nCurrent question",
    },
  ]);
});

test("removes leaked assistant markers from copies without mutating stored messages", () => {
  const storedHistory = [
    {
      role: "assistant" as const,
      content: "[Sent at: 2026-10-16T08:01:00.000Z]\nStored answer",
      createdAt: new Date("2026-10-16T08:01:00.000Z"),
    },
  ];
  const originalContent = storedHistory[0].content;

  const modelHistory = buildTimestampedChatHistory(
    storedHistory,
    "2026-10-16T08:30:00.000Z",
    "Current question",
  );

  assert.equal(modelHistory[0].content, "Stored answer");
  assert.equal(storedHistory[0].content, originalContent);
  assert.notEqual(modelHistory[0], storedHistory[0]);
});
