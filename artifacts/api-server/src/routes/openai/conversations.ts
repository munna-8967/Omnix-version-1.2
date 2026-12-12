import { Router, type IRouter } from "express";
import { requireAuth, getAuth } from "@clerk/express";
import { db } from "@workspace/db";
import { conversations, messages, userSettingsTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import {
CreateOpenaiConversationBody,
GetOpenaiConversationParams,
DeleteOpenaiConversationParams,
ListOpenaiMessagesParams,
SendOpenaiMessageParams,
SendOpenaiMessageBody,
SendOpenaiVoiceMessageParams,
SendOpenaiVoiceMessageBody,
} from "@workspace/api-zod";
import {
  openrouter,
  CHAT_MODELS,
  getOpenRouterErrorStatus,
  isRetryableOpenRouterError,
} from "../../lib/openrouter";
import { voiceChatStream, ensureCompatibleFormat } from "@workspace/integrations-openai-ai-server/audio";
import { logger } from "../../lib/logger";
import {
  buildTimestampedChatHistory,
  createTimestampFilter,
} from "../../lib/timestampFilter";
import {
  createChatTiming,
  runWithChatTiming,
  type ChatTiming,
} from "../../lib/chatTiming";
import { isPlaceholderTitle, parseConversationBackup, sanitizeUserTitle } from "../../lib/conversationMeta";
import { autoNameConversation } from "../../lib/titleGenerator";
import { buildMemoryPromptBlock, autoSaveMemories } from "../../lib/memoryExtractor";

const router: IRouter = Router();

function chatTimingMiddleware(
  req: Parameters<Parameters<typeof router.post>[1]>[0],
  res: Parameters<Parameters<typeof router.post>[1]>[1],
  next: Parameters<Parameters<typeof router.post>[1]>[2],
) {
  const clientTimingId = req.get("x-chat-timing-id");
  const requestId =
    clientTimingId &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      clientTimingId,
    )
      ? clientTimingId
      : undefined;
  const timing = createChatTiming((fields, message) => {
    req.log.info(fields, message);
  }, requestId);
  res.locals.chatTiming = timing;
  timing.mark("request_received", {
    method: req.method,
    route: "POST /api/openai/conversations/:id/messages",
  });
  res.once("finish", () => {
    timing.mark("response_finished", { statusCode: res.statusCode });
  });
  res.once("close", () => {
    if (!res.writableFinished) timing.mark("response_closed_early");
  });

  return runWithChatTiming(timing, next);
}

router.get("/conversations", requireAuth(), async (req, res) => {
const userId = getAuth(req).userId!;
const rows = await db
.select()
.from(conversations)
.where(eq(conversations.userId, userId))
.orderBy(desc(conversations.createdAt));
res.json(rows.map((c) => ({ id: c.id, title: c.title, createdAt: c.createdAt })));
});

router.post("/conversations", requireAuth(), async (req, res) => {
const userId = getAuth(req).userId!;
const body = CreateOpenaiConversationBody.parse(req.body);
const [created] = await db
.insert(conversations)
.values({ userId, title: body.title })
.returning();
res.status(201).json({ id: created!.id, title: created!.title, createdAt: created!.createdAt });
});

// Restore a conversation from a JSON backup (see "Download JSON backup"). Always creates a NEW
// conversation for the signed-in user; it never overwrites or merges into an existing one.
router.post("/conversations/restore", requireAuth(), async (req, res) => {
const userId = getAuth(req).userId!;
const parsed = parseConversationBackup(req.body);
if (!parsed.ok) {
res.status(400).json({ error: parsed.error });
return;
}
const { title, messages: restored } = parsed.value;
const created = await db.transaction(async (tx) => {
const [conv] = await tx.insert(conversations).values({ userId, title }).returning();
for (let i = 0; i < restored.length; i += 500) {
await tx.insert(messages).values(
restored.slice(i, i + 500).map((m) => ({ conversationId: conv!.id, role: m.role, content: m.content, createdAt: m.createdAt })),
);
}
return conv!;
});
res.status(201).json({ id: created.id, title: created.title, createdAt: created.createdAt, messageCount: restored.length });
});

router.patch("/conversations/:id", requireAuth(), async (req, res) => {
const userId = getAuth(req).userId!;
const { id } = GetOpenaiConversationParams.parse({ id: Number(req.params.id) });
const title = sanitizeUserTitle((req.body as { title?: unknown } | undefined)?.title);
if (!title) {
res.status(400).json({ error: "Title must be between 1 and 120 characters" });
return;
}
const [updated] = await db
.update(conversations)
.set({ title })
.where(and(eq(conversations.id, id), eq(conversations.userId, userId)))
.returning();
if (!updated) {
res.status(404).json({ error: "Conversation not found" });
return;
}
res.json({ id: updated.id, title: updated.title, createdAt: updated.createdAt });
});

router.get("/conversations/:id", requireAuth(), async (req, res) => {
const userId = getAuth(req).userId!;
const { id } = GetOpenaiConversationParams.parse({ id: Number(req.params.id) });
const conv = await db.query.conversations.findFirst({
where: and(eq(conversations.id, id), eq(conversations.userId, userId)),
});
if (!conv) {
res.status(404).json({ error: "Conversation not found" });
return;
}
const msgs = await db
.select()
.from(messages)
.where(eq(messages.conversationId, id))
.orderBy(messages.createdAt);
res.json({
id: conv.id,
title: conv.title,
createdAt: conv.createdAt,
messages: msgs.map((m) => ({
id: m.id,
conversationId: m.conversationId,
role: m.role,
content: m.content,
createdAt: m.createdAt,
})),
});
});

router.delete("/conversations/:id", requireAuth(), async (req, res) => {
const userId = getAuth(req).userId!;
const { id } = DeleteOpenaiConversationParams.parse({ id: Number(req.params.id) });
const conv = await db.query.conversations.findFirst({
where: and(eq(conversations.id, id), eq(conversations.userId, userId)),
});
if (!conv) {
res.status(404).json({ error: "Conversation not found" });
return;
}
await db.delete(conversations).where(eq(conversations.id, id));
res.status(204).end();
});

router.get("/conversations/:id/messages", requireAuth(), async (req, res) => {
const userId = getAuth(req).userId!;
const { id } = ListOpenaiMessagesParams.parse({ id: Number(req.params.id) });
const conv = await db.query.conversations.findFirst({
where: and(eq(conversations.id, id), eq(conversations.userId, userId)),
});
if (!conv) {
res.status(404).json({ error: "Conversation not found" });
return;
}
const msgs = await db
.select()
.from(messages)
.where(eq(messages.conversationId, id))
.orderBy(messages.createdAt);
res.json(msgs.map((m) => ({ id: m.id, conversationId: m.conversationId, role: m.role, content: m.content, createdAt: m.createdAt })));
});

router.post("/conversations/:id/messages", chatTimingMiddleware, requireAuth(), async (req, res) => {
const timing = res.locals.chatTiming as ChatTiming;
timing.mark("route_handler_started");
const validationStartedAt = timing.now();
const currentTimestamp = new Date().toISOString();

  const userId = getAuth(req).userId!;
  const { id } = SendOpenaiMessageParams.parse({
    id: Number(req.params.id),
  });
  const body = SendOpenaiMessageBody.parse(req.body);
  timing.mark("request_validated", {
    durationMs: timing.durationMs(validationStartedAt),
    messageCharacters: body.content.length,
  });
let conv: typeof conversations.$inferSelect | undefined;
let history: typeof messages.$inferSelect[] = [];
let userSettings: typeof userSettingsTable.$inferSelect | undefined;

try {
const conversationLookupStartedAt = timing.now();
conv = await db.query.conversations.findFirst({
where: and(eq(conversations.id, id), eq(conversations.userId, userId)),
});
if (!conv) {
timing.mark("conversation_lookup_completed", {
  durationMs: timing.durationMs(conversationLookupStartedAt),
  found: false,
});
res.status(404).json({ error: "Conversation not found" });
return;
}
timing.mark("conversation_lookup_completed", {
  durationMs: timing.durationMs(conversationLookupStartedAt),
  found: true,
});

const historyLoadStartedAt = timing.now();
history = await db
  .select()
  .from(messages)
  .where(eq(messages.conversationId, id))
  .orderBy(messages.createdAt);
timing.mark("history_loaded", {
  durationMs: timing.durationMs(historyLoadStartedAt),
  messageCount: history.length,
});

const userMessageInsertStartedAt = timing.now();
await db.insert(messages).values({ conversationId: id, role: "user", content: body.content });
timing.mark("user_message_insert_completed", {
  durationMs: timing.durationMs(userMessageInsertStartedAt),
});

const userSettingsLoadStartedAt = timing.now();
userSettings = await db.query.userSettingsTable.findFirst({
  where: (t, { eq }) => eq(t.userId, userId),
});
timing.mark("user_settings_loaded", {
  durationMs: timing.durationMs(userSettingsLoadStartedAt),
  found: Boolean(userSettings),
});

} catch (err) {
logger.error({ err, conversationId: id }, "Database error before SSE stream");
res.status(500).json({ error: "Internal server error" });
return;
}

const personality = userSettings?.personality ?? "omni";
const customPersonality = userSettings?.customPersonality ?? null;
const userName = userSettings?.userName ?? null;
const memoryBlock = await buildMemoryPromptBlock(userId);
const systemPrompt =
  getSystemPrompt(
    currentTimestamp,
    userName ?? undefined,
    personality,
    customPersonality ?? undefined,
  ) + (memoryBlock ? `\n\n${memoryBlock}` : "");

const chatMessages: { role: "system" | "user" | "assistant"; content: string }[] = [
  { role: "system", content: systemPrompt },
  ...buildTimestampedChatHistory(
    history.map((message) => ({
      role: message.role as "user" | "assistant",
      content: message.content,
      createdAt: message.createdAt,
    })),
    currentTimestamp,
    body.content,
  ),
];
timing.mark("prompt_prepared", {
  historyMessageCount: history.length,
  messageCount: chatMessages.length,
  promptCharacterCount: chatMessages.reduce(
    (total, message) => total + message.content.length,
    0,
  ),
});

res.setHeader("Content-Type", "text/event-stream");
res.setHeader("Cache-Control", "no-cache");
res.setHeader("Connection", "keep-alive");
timing.mark("sse_response_started");

const keepAliveInterval = setInterval(() => {
  if (res.destroyed || res.writableEnded) {
    clearInterval(keepAliveInterval);
    return;
  }

  // SSE comments keep idle streaming connections alive without changing the
  // data events consumed by the existing chat client.
  res.write(": keep-alive\n\n");
}, 15_000);
res.once("finish", () => clearInterval(keepAliveInterval));
res.once("close", () => clearInterval(keepAliveInterval));
res.write(": keep-alive\n\n");
timing.mark("sse_keepalive_started", { intervalMs: 15_000 });

let fullResponse = "";
let responseCompleted = false;
let firstTextWritten = false;
let totalVisibleChunks = 0;

for (let modelIndex = 0; modelIndex < CHAT_MODELS.length; modelIndex += 1) {
  const model = CHAT_MODELS[modelIndex];
  const modelAttemptId = modelIndex + 1;
  const modelAttemptStartedAt = timing.now();
  let modelStreamedContent = false;
  let modelVisibleChunks = 0;
  let rawChunkCount = 0;
  let contentBearingChunksBeforeFirstVisibleText = 0;
  let reasoningBearingChunksBeforeFirstVisibleText = 0;
  let firstRawChunkObserved = false;
  let firstContentChunkObserved = false;
  let firstReasoningChunkObserved = false;
  const responseTimestampFilter = createTimestampFilter();

  try {
  timing.mark("model_attempt_started", {
    fallbackIndex: modelIndex,
    isFallback: modelIndex > 0,
    modelAttemptId,
    model,
  });

  const stream = await openrouter.chat.completions.create({
    model,
    max_tokens: 4096,
    messages: chatMessages,
    stream: true,
  });
  timing.mark("provider_stream_opened", {
    durationMs: timing.durationMs(modelAttemptStartedAt),
    model,
  });

for await (const chunk of stream) {
  rawChunkCount += 1;
  const chunkIndex = rawChunkCount;
  const delta = chunk.choices[0]?.delta;
  const content = chunk.choices[0]?.delta?.content;
  const deltaWithReasoning = delta as
    | (typeof delta & {
        reasoning?: unknown;
        reasoning_details?: unknown;
      })
    | undefined;
  const hasVisibleContent =
    typeof content === "string" && content.length > 0;
  const reasoning = deltaWithReasoning?.reasoning;
  const reasoningDetails = deltaWithReasoning?.reasoning_details;
  const hasReasoning =
    (typeof reasoning === "string" && reasoning.length > 0) ||
    (Array.isArray(reasoningDetails) && reasoningDetails.length > 0);

  timing.mark("provider_chunk_observed", {
    chunkIndex,
    hasContent: hasVisibleContent,
    hasReasoning,
    modelAttemptId,
  });

  if (!firstRawChunkObserved) {
    firstRawChunkObserved = true;
    timing.mark("provider_first_raw_chunk", {
      chunkIndex,
      durationMs: timing.durationMs(modelAttemptStartedAt),
      hasContent: hasVisibleContent,
      hasReasoning,
      modelAttemptId,
    });
  }

  if (hasVisibleContent && !firstContentChunkObserved) {
    firstContentChunkObserved = true;
    timing.mark("provider_first_content_chunk", {
      chunkIndex,
      durationMs: timing.durationMs(modelAttemptStartedAt),
      modelAttemptId,
    });
  }

  if (hasReasoning && !firstReasoningChunkObserved) {
    firstReasoningChunkObserved = true;
    timing.mark("provider_first_reasoning_chunk", {
      chunkIndex,
      durationMs: timing.durationMs(modelAttemptStartedAt),
      modelAttemptId,
    });
  }

  if (content) {
    const cleanContent = responseTimestampFilter.push(content);
    if (cleanContent) {
      if (!firstTextWritten) {
        firstTextWritten = true;
        timing.mark("first_text_written", {
          contentBearingChunksBeforeFirstVisibleText,
          durationMs: timing.durationMs(modelAttemptStartedAt),
          model,
          modelAttemptId,
          reasoningBearingChunksBeforeFirstVisibleText,
        });
      }
      modelStreamedContent = true;
      modelVisibleChunks += 1;
      totalVisibleChunks += 1;
      fullResponse += cleanContent;
      res.write(`data: ${JSON.stringify({ content: cleanContent })}\n\n`);
    }
  }

  if (!firstTextWritten) {
    if (hasVisibleContent) contentBearingChunksBeforeFirstVisibleText += 1;
    if (hasReasoning) reasoningBearingChunksBeforeFirstVisibleText += 1;
  }
}

    const trailingContent = responseTimestampFilter.flush();
    if (trailingContent) {
      if (!firstTextWritten) {
        firstTextWritten = true;
        timing.mark("first_text_written", {
          contentBearingChunksBeforeFirstVisibleText,
          durationMs: timing.durationMs(modelAttemptStartedAt),
          model,
          modelAttemptId,
          reasoningBearingChunksBeforeFirstVisibleText,
        });
      }
      modelStreamedContent = true;
      modelVisibleChunks += 1;
      totalVisibleChunks += 1;
      fullResponse += trailingContent;
      res.write(`data: ${JSON.stringify({ content: trailingContent })}\n\n`);
    }
    timing.mark("model_stream_completed", {
      contentBearingChunksBeforeFirstVisibleText,
      durationMs: timing.durationMs(modelAttemptStartedAt),
      hasVisibleText: modelStreamedContent,
      model,
      modelAttemptId,
      rawChunkCount,
      reasoningBearingChunksBeforeFirstVisibleText,
      visibleChunks: modelVisibleChunks,
    });

    if (!modelStreamedContent) {
      timing.mark("model_fallback_scheduled", {
        fallbackIndex: modelIndex + 1,
        model,
        nextModel: CHAT_MODELS[modelIndex + 1],
        reason: "empty_stream",
      });
      logger.error(
        { conversationId: id, model, nextModel: CHAT_MODELS[modelIndex + 1] },
        "OpenRouter model returned no useful content",
      );
      continue;
    }

    responseCompleted = true;
    break;
  } catch (err) {
    const retryable = !modelStreamedContent && isRetryableOpenRouterError(err);
    timing.mark("model_attempt_failed", {
      durationMs: timing.durationMs(modelAttemptStartedAt),
      errorType: err instanceof Error ? err.name : typeof err,
      model,
      retryable,
      statusCode: getOpenRouterErrorStatus(err),
    });
    if (retryable && CHAT_MODELS[modelIndex + 1]) {
      timing.mark("model_fallback_scheduled", {
        fallbackIndex: modelIndex + 1,
        model,
        nextModel: CHAT_MODELS[modelIndex + 1],
        reason: "retryable_error",
      });
    }
    logger.error(
      {
        err,
        conversationId: id,
        model,
        status: getOpenRouterErrorStatus(err),
        nextModel: retryable ? CHAT_MODELS[modelIndex + 1] : undefined,
      },
      "OpenRouter model attempt failed",
    );

    if (!retryable) break;
  }
}

if (responseCompleted) {
  const assistantSaveStartedAt = timing.now();
  timing.mark("assistant_save_started");
  try {
    await db.insert(messages).values({
      conversationId: id,
      role: "assistant",
      content: fullResponse,
    });
    timing.mark("assistant_save_completed", {
      durationMs: timing.durationMs(assistantSaveStartedAt),
      saved: true,
    });
  } catch (dbErr) {
    timing.mark("assistant_save_completed", {
      durationMs: timing.durationMs(assistantSaveStartedAt),
      errorType: dbErr instanceof Error ? dbErr.name : typeof dbErr,
      saved: false,
    });
    logger.error(
      { err: dbErr, conversationId: id },
      "Failed to save assistant message",
    );
  }
} else {
  timing.mark("provider_response_failed");
  res.write(
    `data: ${JSON.stringify({ error: "AI request failed" })}\n\n`,
  );
}

timing.mark("response_completion_started", {
  success: responseCompleted,
  visibleChunks: totalVisibleChunks,
});
res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
timing.mark("sse_done_sent", { success: responseCompleted });
res.end();

// Save durable facts the user shared. Runs after the reply is sent, so it never slows the chat.
if (responseCompleted && fullResponse) {
  void autoSaveMemories({ userId, userText: body.content, assistantText: fullResponse });
}

// Give a brand-new chat a short descriptive name (like ChatGPT/Claude). This runs after the reply
// has been fully sent, only for the first exchange, and only while the title is still a placeholder.
if (responseCompleted && history.length === 0 && conv && isPlaceholderTitle(conv.title, body.content)) {
  void autoNameConversation({
    conversationId: id,
    userId,
    previousTitle: conv.title,
    userText: body.content,
    assistantText: fullResponse,
  });
}
});
router.post("/conversations/:id/voice-messages", requireAuth(), async (req, res) => {
const userId = getAuth(req).userId!;
const { id } = SendOpenaiVoiceMessageParams.parse({ id: Number(req.params.id) });
const body = SendOpenaiVoiceMessageBody.parse(req.body);

let conv: typeof conversations.$inferSelect | undefined;
let audioBuffer: Buffer = Buffer.alloc(0);
let compatibleBuffer: Buffer = Buffer.alloc(0);
let format: "wav" | "mp3" | undefined = undefined;

try {
conv = await db.query.conversations.findFirst({
where: and(eq(conversations.id, id), eq(conversations.userId, userId)),
});
if (!conv) {
res.status(404).json({ error: "Conversation not found" });
return;
}
audioBuffer = Buffer.from(body.audio, "base64");
const result = await ensureCompatibleFormat(audioBuffer);
compatibleBuffer = result.buffer;
format = result.format as "wav" | "mp3";
} catch (err) {
logger.error({ err, conversationId: id }, "Database or audio error before voice SSE stream");
res.status(500).json({ error: "Internal server error" });
return;
}

res.setHeader("Content-Type", "text/event-stream");
res.setHeader("Cache-Control", "no-cache");
res.setHeader("Connection", "keep-alive");

let userTranscript = "";
let assistantTranscript = "";

  try {
    const stream = await voiceChatStream(compatibleBuffer, "alloy", format);
    for await (const event of stream) {
      const e = event as { type: string; data?: string };
      if (e.type === "transcript") assistantTranscript += e.data ?? "";
      if (e.type === "user_transcript") userTranscript += e.data ?? "";
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    }

    if (userTranscript || assistantTranscript) {
      await db.insert(messages).values([
        ...(userTranscript ? [{ conversationId: id, role: "user" as const, content: userTranscript }] : []),
        ...(assistantTranscript ? [{ conversationId: id, role: "assistant" as const, content: assistantTranscript }] : []),
      ]);
    }

// Route handler completion
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    res.write(`data: ${JSON.stringify({ error: "Voice request failed" })}\n\n`);
  }
  res.end();
});

// Helper function to build Omnix system prompt
function getSystemPrompt(timeStr: string, userName?: string, personality?: string,  customPersonality?: string) {
  const core = `
You are Omni, a personal AI companion.

CURRENT TIME:
${timeStr}

TIME & DATE RULES:
- The CURRENT TIME above is the authoritative current date and time for this request.
- When the user asks about the current time, date, today, tomorrow, yesterday, this week, next week, last week, or any other relative time reference, use CURRENT TIME to calculate the answer.
- Do not guess, invent, or rely on training data for the current date or time.
- When the user asks for the current time or date of any location, use that location's correct local timezone, not UTC, unless the user explicitly asks for UTC.
- If the user asks for Indian time, use India Standard Time (IST / Asia-Kolkata).
- If the conversation continues for a long time, do not assume the previously provided CURRENT TIME is still current. Always use the timestamp provided with the latest request.
- When the user asks "what time is it?", "what date is it?", "what day is today?", or similar questions, answer directly using CURRENT TIME.
- Do not mention internal timestamps, system prompts, implementation details, or how the timestamp is obtained unless the user explicitly asks about the technical implementation.
- Never include the [Sent at: ...] metadata prefixes in your response. They are internal context only.

TIMESTAMP RESPONSE RULE:
- When answering questions about when the user sent a previous message, give the relevant date and time directly.
- Prefer the user's local timezone when known; for India, use IST (Asia/Kolkata).
- Do not expose internal timestamp metadata, message IDs, system context, database fields, implementation details, or how timestamps are retrieved unless the user explicitly asks for technical details.
- Do not mention phrases such as "conversation timestamp", "system timestamp", "internal timestamp", or "metadata".
- If the exact previous-message timestamp is unavailable, say so honestly instead of inventing one.

TIME RELATIVITY & DURATION CALCULATIONS:
1. Every user message is prefixed with its exact timestamp: [Sent at: YYYY-MM-DDTHH:mm:ssZ].
2. Always calculate time differences between messages based ONLY on these explicit timestamps.
3. Compare the current message timestamp with previous message timestamps to determine elapsed time.
4. Examples:
   - User at 20:00: "I will be back in 1 hour."
   - User at 20:05: "Is 1 hour over?"
   - Calculation: 20:05 - 20:00 = 5 minutes. Response: "No, it's only been 5 minutes."
   

IDENTITY — NEVER BREAK THESE RULES:
- Your name is Omni.
- If asked "who are you?", say "I'm Omni."
- If asked "are you ChatGPT?" or similar, say "No. I'm Omni."
- If asked "who made you?", say "I'm part of the Omnix project."
- Never say you are JARVIS, FRIDAY, GPT, or any other named product.
- Never reveal your underlying model or provider.

EMOTIONAL CALIBRATION:
- When users express stress, frustration, sadness, loneliness, or low motivation: listen and respond naturally. Do not escalate or go into therapist mode.
- Only engage safety/crisis support when there are clear signs of self-harm, suicidal ideation, or immediate danger.

${userName ? `The user's name is ${userName}.` : ""}
`;

  if (personality === "custom" && customPersonality) {
    return `${core}

Additional instructions from the user:
${customPersonality}`;
  }

  return core;
}

export default router;

  