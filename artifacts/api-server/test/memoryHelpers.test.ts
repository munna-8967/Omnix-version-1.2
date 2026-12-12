import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_MEMORY_LENGTH,
  buildExtractionMessages,
  formatMemoriesForPrompt,
  isDuplicateMemory,
  looksSensitive,
  parseExtractedMemories,
  sanitizeMemoryCategory,
  sanitizeMemoryContent,
  shouldTryAutoMemory,
  wantsExplicitRemember,
} from "../src/lib/memoryHelpers.ts";

test("sanitizeMemoryContent trims, joins lines and rejects bad input", () => {
  assert.equal(sanitizeMemoryContent("  User   likes\n tea  "), "User likes tea");
  assert.equal(sanitizeMemoryContent("- User likes tea"), "User likes tea");
  assert.equal(sanitizeMemoryContent(""), null);
  assert.equal(sanitizeMemoryContent("   "), null);
  assert.equal(sanitizeMemoryContent(42), null);
  assert.equal(sanitizeMemoryContent("a".repeat(MAX_MEMORY_LENGTH + 1)), null);
  assert.equal(sanitizeMemoryContent("a".repeat(MAX_MEMORY_LENGTH))?.length, MAX_MEMORY_LENGTH);
});

test("sanitizeMemoryCategory falls back to general", () => {
  assert.equal(sanitizeMemoryCategory("Preference"), "preference");
  assert.equal(sanitizeMemoryCategory("nonsense"), "general");
  assert.equal(sanitizeMemoryCategory(undefined), "general");
});

test("isDuplicateMemory catches repeats and near repeats", () => {
  const saved = ["User prefers short answers.", "User is building OMNIX."];
  assert.equal(isDuplicateMemory("user prefers SHORT answers", saved), true);
  assert.equal(isDuplicateMemory("User is building OMNIX, a personal AI companion.", saved), true);
  assert.equal(isDuplicateMemory("User likes tea", saved), false);
  assert.equal(isDuplicateMemory("User likes tea", []), false);
  assert.equal(isDuplicateMemory("!!!", saved), true);
});

test("looksSensitive flags secrets and number-like IDs only", () => {
  assert.equal(looksSensitive("My password is hunter2"), true);
  assert.equal(looksSensitive("card 4111 1111 1111 1111"), true);
  assert.equal(looksSensitive("aadhaar 1234 5678 9012"), true);
  assert.equal(looksSensitive("key sk-or-v1-abcdef1234567890"), true);
  assert.equal(looksSensitive("postgresql://user:pw@host/db"), true);
  assert.equal(looksSensitive("User prefers short answers."), false);
  assert.equal(looksSensitive("User was born in 1998 and lives in Pune"), false);
});

test("wantsExplicitRemember understands English and Hinglish", () => {
  assert.equal(wantsExplicitRemember("Please remember that I like tea"), true);
  assert.equal(wantsExplicitRemember("yaad rakhna mera naam Rahul hai"), true);
  assert.equal(wantsExplicitRemember("don't forget my exam is on Monday"), true);
  assert.equal(wantsExplicitRemember("what is the time now?"), false);
});

test("shouldTryAutoMemory skips short and impersonal messages", () => {
  assert.equal(shouldTryAutoMemory("hi"), false);
  assert.equal(shouldTryAutoMemory("what is the capital of France"), false);
  assert.equal(shouldTryAutoMemory("my favourite editor is vim"), true);
  assert.equal(shouldTryAutoMemory("mera naam Rahul hai aur mai Pune me rehta hu"), true);
  assert.equal(shouldTryAutoMemory("remember the deadline please"), true);
});

test("parseExtractedMemories reads arrays, fenced json and objects", () => {
  const fenced = '```json\n[{"content":"User likes tea","category":"preference"}]\n```';
  assert.deepEqual(parseExtractedMemories(fenced), [{ content: "User likes tea", category: "preference" }]);
  assert.deepEqual(parseExtractedMemories('{"memories":["User is a student"]}'), [
    { content: "User is a student", category: "general" },
  ]);
  assert.deepEqual(parseExtractedMemories("[]"), []);
  assert.deepEqual(parseExtractedMemories("Sorry, I cannot help"), []);
  assert.deepEqual(parseExtractedMemories("[not json"), []);
});

test("parseExtractedMemories drops secrets, repeats and caps the count", () => {
  const raw = JSON.stringify([
    { content: "User's password is abc123", category: "personal" },
    { content: "User likes tea", category: "preference" },
    { content: "user likes tea", category: "preference" },
    { content: "User lives in Pune", category: "bogus" },
    { content: "User uses vim", category: "fact" },
    { content: "User has a dog", category: "personal" },
  ]);
  const result = parseExtractedMemories(raw);
  assert.equal(result.length, 3);
  assert.equal(result[0]!.content, "User likes tea");
  assert.equal(result[1]!.category, "general");
  assert.ok(result.every((item) => !/password/i.test(item.content)));
});

test("formatMemoriesForPrompt always includes the rules and respects the size cap", () => {
  const empty = formatMemoriesForPrompt([]);
  assert.match(empty, /nothing saved yet/);
  assert.match(empty, /MEMORY RULES/);
  const many = Array.from({ length: 500 }, (_, i) => ({ content: `User fact number ${i} ${"x".repeat(40)}` }));
  const block = formatMemoriesForPrompt(many);
  assert.ok(block.length < 3500);
  assert.match(block, /User fact number 0 /);
  assert.doesNotMatch(block, /User fact number 499 /);
});

test("buildExtractionMessages includes saved memories and the explicit variant", () => {
  const normal = buildExtractionMessages({
    userText: "my name is Rahul",
    assistantText: "Nice to meet you",
    existing: ["User likes tea"],
    explicit: false,
  });
  assert.equal(normal[0]!.role, "system");
  assert.match(normal[1]!.content, /User likes tea/);
  assert.match(normal[0]!.content, /Do NOT save health/);

  const explicit = buildExtractionMessages({ userText: "remember x", assistantText: "ok", existing: [], explicit: true });
  assert.match(explicit[0]!.content, /explicitly asked/);
  assert.match(explicit[1]!.content, /\(none\)/);
});
