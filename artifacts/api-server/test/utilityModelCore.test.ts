import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_UTILITY_MODELS,
  firstUsableCompletion,
  parseModelList,
} from "../src/lib/utilityModelCore.ts";

test("parseModelList uses the env list, ignores bad entries and falls back", () => {
  assert.deepEqual(parseModelList("a/b:free, c/d:free", ["x/y"]), ["a/b:free", "c/d:free"]);
  assert.deepEqual(parseModelList("a/b:free, bad entry!, ", ["x/y"]), ["a/b:free"]);
  assert.deepEqual(parseModelList("", ["x/y"]), ["x/y"]);
  assert.deepEqual(parseModelList(undefined, ["x/y"]), ["x/y"]);
  assert.ok(DEFAULT_UTILITY_MODELS.length >= 2);
});

test("firstUsableCompletion returns the first model that gives text", async () => {
  const calls: string[] = [];
  const result = await firstUsableCompletion(["m1", "m2", "m3"], async (model) => {
    calls.push(model);
    return model === "m2" ? "hello" : null;
  });
  assert.deepEqual(result, { text: "hello", model: "m2" });
  assert.deepEqual(calls, ["m1", "m2"]);
});

test("firstUsableCompletion skips errors and blank text, and reports them", async () => {
  const failed: string[] = [];
  const empty: string[] = [];
  const result = await firstUsableCompletion(
    ["boom", "blank", "ok"],
    async (model) => {
      if (model === "boom") throw new Error("429");
      if (model === "blank") return "   ";
      return "fine";
    },
    { onFailure: (m) => failed.push(m), onEmpty: (m) => empty.push(m) },
  );
  assert.equal(result?.model, "ok");
  assert.deepEqual(failed, ["boom"]);
  assert.deepEqual(empty, ["blank"]);
});

test("firstUsableCompletion returns null when nothing works", async () => {
  const result = await firstUsableCompletion(["a", "b"], async () => {
    throw new Error("down");
  });
  assert.equal(result, null);
  assert.equal(await firstUsableCompletion([], async () => "x"), null);
});

test("firstUsableCompletion stops trying new models after the time budget", async () => {
  let clock = 0;
  const calls: string[] = [];
  const result = await firstUsableCompletion(
    ["a", "b", "c"],
    async (model) => {
      calls.push(model);
      clock += 30_000;
      return null;
    },
    { budgetMs: 40_000, now: () => clock },
  );
  assert.equal(result, null);
  assert.deepEqual(calls, ["a", "b"]);
});
