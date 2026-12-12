import { openrouter, getOpenRouterErrorStatus } from "./openrouter";
import { logger } from "./logger";
import {
  DEFAULT_UTILITY_MODELS,
  firstUsableCompletion,
  parseModelList,
} from "./utilityModelCore";

/**
 * One small model call for background jobs (chat titles, memory extraction).
 * Tries the models in UTILITY_MODELS (or the default list) until one answers with text.
 * Returns null when none does. Never throws, never logs message text.
 *
 * To change the models without editing code, add this to .env and restart the API server:
 *   UTILITY_MODELS=model-one:free,model-two:free
 */
export async function runUtilityCompletion(args: {
  task: "title" | "memory";
  messages: { role: "system" | "user"; content: string }[];
  maxTokens: number;
  temperature?: number;
}): Promise<string | null> {
  const models = parseModelList(process.env.UTILITY_MODELS, DEFAULT_UTILITY_MODELS);
  const result = await firstUsableCompletion(
    models,
    async (model) => {
      const completion = await openrouter.chat.completions.create(
        {
          model,
          max_tokens: args.maxTokens,
          temperature: args.temperature ?? 0,
          messages: args.messages,
        },
        // One quick attempt per model: these are background extras and must not pile up retries.
        { timeout: 25_000, maxRetries: 0 },
      );
      return completion.choices[0]?.message?.content ?? null;
    },
    {
      budgetMs: 50_000,
      onFailure: (model, err) =>
        logger.warn(
          { task: args.task, model, status: getOpenRouterErrorStatus(err) },
          "Utility model failed, trying the next one",
        ),
      onEmpty: (model) =>
        logger.warn({ task: args.task, model }, "Utility model returned no text, trying the next one"),
    },
  );
  if (!result) {
    logger.warn({ task: args.task }, "No utility model produced a result");
    return null;
  }
  logger.info({ task: args.task, model: result.model }, "Utility model answered");
  return result.text;
}
