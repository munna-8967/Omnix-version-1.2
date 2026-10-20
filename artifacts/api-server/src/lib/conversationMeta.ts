/**
 * Pure helpers (no database, no network) for conversation titles and backups.
 * Kept dependency-free on purpose so they can be unit-tested with `node --test`.
 */

export const PLACEHOLDER_TITLE = "New conversation";
export const MAX_USER_TITLE_LENGTH = 120;
export const MAX_AUTO_TITLE_LENGTH = 60;

export const BACKUP_FORMAT = "omnix-conversation-backup";
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_MESSAGES = 5000;
export const MAX_BACKUP_MESSAGE_CHARS = 100_000;

/** Same rule the dashboard uses when it names a chat after the first message. */
export function firstLineTitle(message: string): string {
  const firstLine = (message.split(/\r?\n/, 1)[0] ?? "").replace(/\s+/g, " ").trim();
  const title = firstLine.length > 64 ? `${firstLine.slice(0, 63).trimEnd()}…` : firstLine;
  return title || PLACEHOLDER_TITLE;
}

/**
 * True while a chat still carries a title that was NOT chosen by a person or by
 * the auto-namer: the empty "New conversation" title, or the first message used as the title.
 */
export function isPlaceholderTitle(title: string, firstMessage: string): boolean {
  return title === PLACEHOLDER_TITLE || title === firstLineTitle(firstMessage);
}

/** Validates a title typed by the user (rename). Returns null when it is not acceptable. */
export function sanitizeUserTitle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const title = raw.replace(/\s+/g, " ").trim();
  if (title.length === 0 || title.length > MAX_USER_TITLE_LENGTH) return null;
  return title;
}

/** Turns a raw model answer into a short sidebar title, or null if it is unusable. */
export function cleanGeneratedTitle(raw: string): string | null {
  const firstLine = raw.split(/\r?\n/).map((line) => line.trim()).find((line) => line.length > 0);
  if (!firstLine) return null;

  let title = firstLine
    .replace(/^(?:title|chat title|conversation title)\s*[:\-–]\s*/i, "")
    .replace(/^[#>*_`\s]+/, "")
    .replace(/[*_`]+/g, "")
    .replace(/^["'“”‘’«»]+|["'“”‘’«»]+$/g, "")
    .replace(/[.!?:;,\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (title.length < 2) return null;
  if (/\[?\s*sent at\s*:/i.test(title)) return null; // never let the timestamp marker become a title

  if (title.length > MAX_AUTO_TITLE_LENGTH) {
    const cut = title.slice(0, MAX_AUTO_TITLE_LENGTH - 1);
    const lastSpace = cut.lastIndexOf(" ");
    title = `${(lastSpace > 20 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
  }
  return title;
}

// ---------------------------------------------------------------------------
// Backup / restore
// ---------------------------------------------------------------------------

export interface RestoredMessage {
  role: "user" | "assistant";
  content: string;
  createdAt: Date;
}

export type BackupParseResult =
  | { ok: true; value: { title: string; messages: RestoredMessage[] } }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates the JSON produced by "Download JSON backup" and prepares it for insertion.
 * Message timestamps are made strictly increasing so the original order is kept
 * (the app sorts messages by time only).
 */
export function parseConversationBackup(input: unknown, now: number = Date.now()): BackupParseResult {
  if (!isRecord(input) || input.format !== BACKUP_FORMAT) {
    return { ok: false, error: "This file is not an OMNIX conversation backup." };
  }
  if (input.version !== BACKUP_VERSION) {
    return { ok: false, error: "Unsupported backup version." };
  }
  const conversation = input.conversation;
  if (!isRecord(conversation) || !Array.isArray(conversation.messages)) {
    return { ok: false, error: "The backup has no conversation messages." };
  }
  const rawMessages = conversation.messages;
  if (rawMessages.length > MAX_BACKUP_MESSAGES) {
    return { ok: false, error: `The backup has more than ${MAX_BACKUP_MESSAGES} messages.` };
  }

  const title = sanitizeUserTitle(conversation.title) ?? "Restored conversation";
  const messages: RestoredMessage[] = [];
  let previous = Number.NEGATIVE_INFINITY;

  for (let index = 0; index < rawMessages.length; index += 1) {
    const raw: unknown = rawMessages[index];
    if (!isRecord(raw)) return { ok: false, error: `Message ${index + 1} is not valid.` };
    if (raw.role !== "user" && raw.role !== "assistant") {
      return { ok: false, error: `Message ${index + 1} has an unsupported role.` };
    }
    if (typeof raw.content !== "string" || raw.content.length === 0 || raw.content.length > MAX_BACKUP_MESSAGE_CHARS) {
      return { ok: false, error: `Message ${index + 1} has missing or oversized content.` };
    }
    const parsed = typeof raw.createdAt === "string" ? Date.parse(raw.createdAt) : Number.NaN;
    const wanted = Number.isFinite(parsed)
      ? parsed
      : Number.isFinite(previous)
        ? previous + 1
        : now - rawMessages.length + index;
    const time = Math.max(wanted, previous + 1);
    previous = time;
    messages.push({ role: raw.role, content: raw.content, createdAt: new Date(time) });
  }

  return { ok: true, value: { title, messages } };
}
