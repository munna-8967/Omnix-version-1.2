import { db, conversations } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { openrouter, CHAT_MODELS } from "./openrouter";
import { cleanGeneratedTitle } from "./conversationMeta";
import { logger } from "./logger";

// A non-reasoning model is used on purpose: a reasoning model can spend the whole
// tiny token budget "thinking" and return an empty title.
const TITLE_MODEL = CHAT_MODELS[CHAT_MODELS.length - 1]!; // last model in your list (a non-reasoning one)

const TITLE_SYSTEM_PROMPT =
  "You write short titles for chat conversations. Reply with ONLY a title of 2 to 6 words " +
  "that describes the topic. Use the same language as the user. No quotes, no emoji, " +
  "no punctuation at the end, no explanation.";

/** Asks a model for a short title. Returns null on any failure (the old title is then kept). */
export async function generateConversationTitle(userText: string, assistantText: string): Promise<string | null> {
  const completion = await openrouter.chat.completions.create(
    {
      model: TITLE_MODEL,
      max_tokens: 24,
      temperature: 0.3,
      messages: [
        { role: "system", content: TITLE_SYSTEM_PROMPT },
        {
          role: "user",
          content: `User message:\n${userText.slice(0, 600)}\n\nAssistant reply:\n${assistantText.slice(0, 600)}\n\nTitle:`,
        },
      ],
    },
    // One quick attempt only: naming is a nice-to-have and must never pile up retries.
    { timeout: 20_000, maxRetries: 0 },
  );
  return cleanGeneratedTitle(completion.choices[0]?.message?.content ?? "");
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
