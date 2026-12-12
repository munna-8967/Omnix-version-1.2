import { db, memoriesTable } from "@workspace/db";
import { desc, eq } from "drizzle-orm";
import { logger } from "./logger";
import { runUtilityCompletion } from "./utilityModel";
import {
  MAX_MEMORIES_PER_USER,
  buildExtractionMessages,
  formatMemoriesForPrompt,
  isDuplicateMemory,
  parseExtractedMemories,
  shouldTryAutoMemory,
  wantsExplicitRemember,
} from "./memoryHelpers";

/**
 * Text block with the user's saved memories, added to the chat system prompt.
 * Returns "" when memories cannot be loaded, so a memory problem never breaks chat.
 */
export async function buildMemoryPromptBlock(userId: string): Promise<string> {
  try {
    const rows = await db
      .select({ content: memoriesTable.content, category: memoriesTable.category })
      .from(memoriesTable)
      .where(eq(memoriesTable.userId, userId))
      .orderBy(desc(memoriesTable.createdAt))
      .limit(MAX_MEMORIES_PER_USER);
    return formatMemoriesForPrompt(rows);
  } catch (err) {
    logger.warn({ err }, "Could not load memories for the chat prompt");
    return "";
  }
}

/**
 * Looks at one finished exchange and saves durable facts about the user.
 * Runs in the background after the reply is sent. Never throws, never logs message text.
 * Set AUTO_MEMORY=off in .env to disable it completely.
 */
export async function autoSaveMemories(args: {
  userId: string;
  userText: string;
  assistantText: string;
}): Promise<void> {
  try {
    if (process.env.AUTO_MEMORY === "off") return;
    if (!shouldTryAutoMemory(args.userText)) return;

    const existing = await db
      .select({ content: memoriesTable.content })
      .from(memoriesTable)
      .where(eq(memoriesTable.userId, args.userId))
      .orderBy(desc(memoriesTable.createdAt))
      .limit(MAX_MEMORIES_PER_USER + 1);
    const room = MAX_MEMORIES_PER_USER - existing.length;
    if (room <= 0) return;

    const known = existing.map((row) => row.content);
    // Budget is generous: some free models "think" first, and JSON comes after that.
    const answer = await runUtilityCompletion({
      task: "memory",
      maxTokens: 700,
      temperature: 0,
      messages: buildExtractionMessages({
        userText: args.userText,
        assistantText: args.assistantText,
        existing: known,
        explicit: wantsExplicitRemember(args.userText),
      }),
    });
    if (!answer) return;

    const drafts = parseExtractedMemories(answer);
    const toSave: { content: string; category: string }[] = [];
    for (const draft of drafts) {
      if (toSave.length >= room) break;
      if (isDuplicateMemory(draft.content, known)) continue;
      known.push(draft.content);
      toSave.push(draft);
    }
    if (toSave.length === 0) return;

    await db
      .insert(memoriesTable)
      .values(toSave.map((item) => ({ userId: args.userId, content: item.content, category: item.category })));
    logger.info({ count: toSave.length }, "Saved automatic memories");
  } catch (err) {
    logger.warn({ err }, "Automatic memory capture failed");
  }
}
