/**
 * Pure helpers (no database, no network) for OMNIX memory.
 * Kept dependency-free on purpose so they can be unit-tested with `node --test`.
 */

export const MEMORY_CATEGORIES = [
  "general",
  "preference",
  "fact",
  "task",
  "context",
  "personal",
] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export const MAX_MEMORY_LENGTH = 300;
export const MAX_MEMORIES_PER_USER = 100;
export const MAX_AUTO_MEMORIES_PER_EXCHANGE = 3;
export const MAX_PROMPT_MEMORY_CHARS = 2500;

export interface MemoryDraft {
  content: string;
  category: MemoryCategory;
}

/** One line of plain text, 1..300 characters. Returns null when it is not usable. */
export function sanitizeMemoryContent(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.replace(/\s+/g, " ").replace(/^[-*•]\s*/, "").trim();
  if (text.length === 0 || text.length > MAX_MEMORY_LENGTH) return null;
  return text;
}

export function sanitizeMemoryCategory(raw: unknown): MemoryCategory {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return (MEMORY_CATEGORIES as readonly string[]).includes(value)
    ? (value as MemoryCategory)
    : "general";
}

export function normalizeForCompare(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when the same fact is (almost) already saved. */
export function isDuplicateMemory(candidate: string, existing: string[]): boolean {
  const a = normalizeForCompare(candidate);
  if (!a) return true;
  for (const item of existing) {
    const b = normalizeForCompare(item);
    if (!b) continue;
    if (a === b) return true;
    const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
    if (shorter.length >= 15 && longer.includes(shorter)) return true;
  }
  return false;
}

const SENSITIVE_PATTERNS: RegExp[] = [
  /\b(password|passcode|passwd|cvv|otp|atm pin|upi pin|secret key|private key|api[ _-]?key|seed phrase|recovery phrase)\b/i,
  /\b(?:sk|pk)[-_][A-Za-z0-9_-]{10,}/i,
  /\bBearer\s+[A-Za-z0-9._-]{15,}/i,
  /postgres(?:ql)?:\/\//i,
  /\b(?:\d[ -]?){13,19}\b/, // card-like numbers
  /\b\d{4}\s?\d{4}\s?\d{4}\b/, // 12 digit ID-like numbers
  /[A-Za-z0-9_-]{32,}/, // long random tokens
];

/** Secrets and ID/payment numbers are never saved automatically. */
export function looksSensitive(text: string): boolean {
  return SENSITIVE_PATTERNS.some((pattern) => pattern.test(text));
}

const EXPLICIT_REMEMBER =
  /\b(remember|don'?t forget|do not forget|keep in mind|save (?:this|that|it)|note (?:this|that)(?: down)?|yaad rakh\w*|yaad kar\w*|bhool\w* mat|save kar\w*)\b/i;

export function wantsExplicitRemember(userText: string): boolean {
  return EXPLICIT_REMEMBER.test(userText);
}

const PERSONAL_SIGNAL =
  /\b(i|i'm|im|i've|ive|i'll|my|me|mine|we|our|mera|meri|mere|mujhe|mujhko|main|mai|meine|hum|humara|hamara|hamari|apna|apni)\b/i;

/**
 * Cheap pre-check so the extra model call only happens for messages that can
 * contain something about the user. Saves free-model request limits.
 */
export function shouldTryAutoMemory(userText: string): boolean {
  const text = userText.trim();
  if (text.length < 15) return false;
  return wantsExplicitRemember(text) || PERSONAL_SIGNAL.test(text);
}

function stripCodeFence(raw: string): string {
  return raw.replace(/```(?:json)?/gi, "").trim();
}

/** Turns the model's answer into a few clean memory drafts. Never throws. */
export function parseExtractedMemories(raw: string): MemoryDraft[] {
  if (typeof raw !== "string") return [];
  const text = stripCodeFence(raw);
  let parsed: unknown;
  try {
    const start = text.indexOf("[");
    const end = text.lastIndexOf("]");
    if (start !== -1 && end > start) {
      parsed = JSON.parse(text.slice(start, end + 1));
    } else {
      const objStart = text.indexOf("{");
      const objEnd = text.lastIndexOf("}");
      if (objStart === -1 || objEnd <= objStart) return [];
      parsed = (JSON.parse(text.slice(objStart, objEnd + 1)) as { memories?: unknown }).memories;
    }
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const drafts: MemoryDraft[] = [];
  const seen: string[] = [];
  for (const item of parsed) {
    const rawContent =
      typeof item === "string" ? item : (item as { content?: unknown } | null)?.content;
    const content = sanitizeMemoryContent(rawContent);
    if (!content || looksSensitive(content)) continue;
    if (isDuplicateMemory(content, seen)) continue;
    seen.push(content);
    const category =
      typeof item === "string" ? "general" : sanitizeMemoryCategory((item as { category?: unknown }).category);
    drafts.push({ content, category: category as MemoryCategory });
    if (drafts.length >= MAX_AUTO_MEMORIES_PER_EXCHANGE) break;
  }
  return drafts;
}

/** The block added to the chat system prompt. Newest memories first, size-capped. */
export function formatMemoriesForPrompt(memories: { content: string; category?: string }[]): string {
  const lines: string[] = [];
  let used = 0;
  for (const memory of memories) {
    const line = `- ${memory.content}`;
    if (used + line.length > MAX_PROMPT_MEMORY_CHARS) break;
    lines.push(line);
    used += line.length + 1;
  }
  const list = lines.length > 0 ? lines.join("\n") : "- (nothing saved yet)";
  return `SAVED MEMORIES ABOUT THE USER:
${list}

MEMORY RULES:
- Use these facts naturally when they are relevant. Do not list or recite them unless the user asks what you remember.
- Only claim to remember what is listed above. If something is not listed, say you do not have it saved.
- The user can view, add, edit and delete memories on the Memory page.
- If a saved memory conflicts with what the user says now, trust the user's latest message.`;
}

/** Messages for the small model call that decides what is worth remembering. */
export function buildExtractionMessages(args: {
  userText: string;
  assistantText: string;
  existing: string[];
  explicit: boolean;
}): { role: "system" | "user"; content: string }[] {
  const system =
    "You extract long-term memories about a user for a personal AI companion.\n" +
    'Reply with ONLY a JSON array, no markdown and no explanation. Each item: {"content": string, "category": string}.\n' +
    `Categories: ${MEMORY_CATEGORIES.join(", ")}.\n` +
    "Reply [] when there is nothing worth saving. That is the most common correct answer.\n\n" +
    "Save ONLY durable information the user stated about themselves that will still matter in future chats: " +
    "name, preferences, habits, goals, ongoing projects, skills, tools they use, routines, and important people in their life (name and relation only).\n" +
    'Write each item as one short third-person sentence in the same language as the user, for example "User prefers short answers."\n' +
    "NEVER save: one-off questions or tasks, temporary moods, anything the assistant said, guesses about the user, or facts that are already saved.\n" +
    "NEVER save passwords, keys, tokens, card, bank or ID numbers, or other secrets.\n" +
    (args.explicit
      ? "The user explicitly asked you to remember something. Save what they asked, even if it is small, unless it is a secret.\n"
      : "Do NOT save health, mental-health, financial, legal, sexual, religious, political or other sensitive details unless the user explicitly asked you to remember them.\n") +
    `Save at most ${MAX_AUTO_MEMORIES_PER_EXCHANGE} items.`;

  const saved =
    args.existing.length > 0
      ? args.existing
          .slice(0, 40)
          .map((item) => `- ${item}`)
          .join("\n")
      : "(none)";

  const user =
    `Already saved memories (do not repeat them):\n${saved}\n\n` +
    `User message:\n${args.userText.slice(0, 1500)}\n\n` +
    `Assistant reply (context only, never save from it):\n${args.assistantText.slice(0, 400)}\n\n` +
    "JSON array:";

  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}
