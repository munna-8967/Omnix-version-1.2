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

const router: IRouter = Router();

const AI_TIMESTAMP_MARKER = "[Sent at:";
const AI_TIMESTAMP_MARKER_PATTERN =
  /\[Sent at:\s*[^\]]+\]\s*/g;

function createAiResponseTimestampFilter() {
  let pending = "";

  function drainPending(): string {
    let output = "";

    while (pending) {
      AI_TIMESTAMP_MARKER_PATTERN.lastIndex = 0;
      const match = AI_TIMESTAMP_MARKER_PATTERN.exec(pending);

      if (match) {
        output += pending.slice(0, match.index);
        pending = pending.slice(match.index + match[0].length);
        continue;
      }

      const partialMarkerIndex = pending.indexOf(AI_TIMESTAMP_MARKER);

      if (partialMarkerIndex >= 0) {
        output += pending.slice(0, partialMarkerIndex);
        pending = pending.slice(partialMarkerIndex);
        return output;
      } else {
        output += pending;
        pending = "";
      }
    }

    return output;
  }

  return {
    push(content: string) {
      pending += content;
      return drainPending();
    },
    flush() {
      const output = pending.startsWith(AI_TIMESTAMP_MARKER)
        ? ""
        : pending.replace(AI_TIMESTAMP_MARKER_PATTERN, "");
      pending = "";
      return output;
    },
  };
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

router.post("/conversations/:id/messages", requireAuth(), async (req, res) => {
  console.log("🔥🔥🔥 OMNIX ROUTE REACHED 🔥🔥🔥");
const requestStart = Date.now();
const currentTimestamp = new Date().toISOString();
console.log("[OMNIX TIMING] 1. Request received");

  const userId = getAuth(req).userId!;
  const { id } = SendOpenaiMessageParams.parse({
    id: Number(req.params.id),
  });
  const body = SendOpenaiMessageBody.parse(req.body);
let conv: typeof conversations.$inferSelect | undefined;
let history: typeof messages.$inferSelect[] = [];
let userSettings: typeof userSettingsTable.$inferSelect | undefined;

try {
conv = await db.query.conversations.findFirst({
where: and(eq(conversations.id, id), eq(conversations.userId, userId)),
});
if (!conv) {
res.status(404).json({ error: "Conversation not found" });
return;
}

history = await db
  .select()
  .from(messages)
  .where(eq(messages.conversationId, id))
  .orderBy(messages.createdAt);

  console.log(
  "[OMNIX TIMING] 2. DB/history finished:",
  Date.now() - requestStart,
  "ms"
);

await db.insert(messages).values({ conversationId: id, role: "user", content: body.content });

userSettings = await db.query.userSettingsTable.findFirst({
  where: (t, { eq }) => eq(t.userId, userId),
});

} catch (err) {
logger.error({ err, conversationId: id }, "Database error before SSE stream");
res.status(500).json({ error: "Internal server error" });
return;
}

const personality = userSettings?.personality ?? "omni";
const customPersonality = userSettings?.customPersonality ?? null;
const userName = userSettings?.userName ?? null;
const systemPrompt = getSystemPrompt(
  currentTimestamp,
  userName ?? undefined,
  personality,
  customPersonality ?? undefined,
);

const chatMessages: { role: "system" | "user" | "assistant"; content: string }[] = [
{ role: "system", content: systemPrompt },
...history.map((m) => ({
  role: m.role as "user" | "assistant",
  content: `[Sent at: ${m.createdAt.toISOString()}]\n${m.content}`,
})),
{ role: "user", content: `[Sent at: ${currentTimestamp}]\n${body.content}` },
];

res.setHeader("Content-Type", "text/event-stream");
res.setHeader("Cache-Control", "no-cache");
res.setHeader("Connection", "keep-alive");

let fullResponse = "";
let responseCompleted = false;

for (let modelIndex = 0; modelIndex < CHAT_MODELS.length; modelIndex += 1) {
  const model = CHAT_MODELS[modelIndex];
  let modelStreamedContent = false;
  const responseTimestampFilter = createAiResponseTimestampFilter();

  try {
  const aiStart = Date.now();

  console.log("[OMNIX TIMING] 3. OpenRouter request started");

  const stream = await openrouter.chat.completions.create({
    model,
    max_tokens: 4096,
    messages: chatMessages,
    stream: true,
  });

    let firstChunkReceived = false;

for await (const chunk of stream) {
  if (!firstChunkReceived) {
    firstChunkReceived = true;

    console.log(
      "[OMNIX TIMING] 4. First model chunk:",
      Date.now() - aiStart,
      "ms"
    );
  }

  const content = chunk.choices[0]?.delta?.content;

  if (content) {
    const cleanContent = responseTimestampFilter.push(content);
    if (cleanContent) {
      modelStreamedContent = true;
      fullResponse += cleanContent;
      res.write(`data: ${JSON.stringify({ content: cleanContent })}\n\n`);
    }
  }
}

    const trailingContent = responseTimestampFilter.flush();
    if (trailingContent) {
      modelStreamedContent = true;
      fullResponse += trailingContent;
      res.write(`data: ${JSON.stringify({ content: trailingContent })}\n\n`);
    }

    if (!modelStreamedContent) {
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
  try {
    await db.insert(messages).values({
      conversationId: id,
      role: "assistant",
      content: fullResponse,
    });
  } catch (dbErr) {
    logger.error(
      { err: dbErr, conversationId: id },
      "Failed to save assistant message",
    );
  }
} else {
  res.write(
    `data: ${JSON.stringify({ error: "AI request failed" })}\n\n`,
  );
}

res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
res.end();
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
