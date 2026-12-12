import { db, conversations } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { runUtilityCompletion } from "./utilityModel";
import { cleanGeneratedTitle } from "./conversationMeta";
import { logger } from "./logger";

const TITLE_SYSTEM_PROMPT =
  "You write short titles for chat conversations. Reply with ONLY a title of 2 to 6 words " +
  "that describes the topic. Use the same language as the user. No quotes, no emoji, " +
  "no punctuation at the end, no explanation.";

/** Asks a small model for a short title. Returns null on any failure (the old title is then kept). */
export async function generateConversationTitle(userText: string, assistantText: string): Promise<string | null> {
  // The token budget is generous on purpose: some free models "think" before they answer,
  // and a tiny budget would be used up before any title text appears.
  const text = await runUtilityCompletion({
    task: "title",
    maxTokens: 200,
    temperature: 0.3,
    messages: [
      { role: "system", content: TITLE_SYSTEM_PROMPT },
      {
        role: "user",
        content: `User message:\n${userText.slice(0, 600)}\n\nAssistant reply:\n${assistantText.slice(0, 600)}\n\nTitle:`,
      },
    ],
  });
  return text ? cleanGeneratedTitle(text) : null;
}

/**
 * Names a brand-new conversation after its first exchange. Runs in the background,
 * after the chat reply has been fully sent, so it cannot slow the reply down.
 * It only replaces `previousTitle`, so a rename done in the meantime is never overwritten.
 */
export async function autoNameConversation(args: {
  conversationId: number;
  userId: string;
  previousTitle: string;
  userText: string;
  assistantText: string;
}): Promise<void> {
  try {
    const title = await generateConversationTitle(args.userText, args.assistantText);
    if (!title || title === args.previousTitle) return;
    await db
      .update(conversations)
      .set({ title })
      .where(
        and(
          eq(conversations.id, args.conversationId),
          eq(conversations.userId, args.userId),
          eq(conversations.title, args.previousTitle),
        ),
      );
  } catch (err) {
    // Never log message text, only the error.
    logger.warn({ err, conversationId: args.conversationId }, "Automatic conversation naming failed");
  }
}
