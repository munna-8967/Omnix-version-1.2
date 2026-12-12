/**
 * Pure logic (no network, no database) for the small "utility" model calls
 * (chat titles and memory extraction). Unit-testable with `node --test`.
 */

// Order matters: the first model that returns usable text wins.
export const DEFAULT_UTILITY_MODELS: readonly string[] = [
  "recursive/flint-v1.1:free",
  "google/gemma-4-26b-a4b-it:free",
  "google/gemma-4-31b-it:free",
];

const MODEL_ID = /^[\w.~/-]+(?::[\w.-]+)?$/;

/** Reads a comma separated list (from UTILITY_MODELS in .env). Bad entries are ignored. */
export function parseModelList(raw: string | undefined, fallback: readonly string[]): string[] {
  const items = (raw ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => MODEL_ID.test(item));
  return items.length > 0 ? items : [...fallback];
}

export interface UtilityResult {
  text: string;
  model: string;
}

/**
 * Tries each model in turn. A model that throws, or returns empty text, is skipped.
 * Stops trying new models once `budgetMs` has passed.
 */
export async function firstUsableCompletion(
  models: readonly string[],
  call: (model: string) => Promise<string | null | undefined>,
  options: {
    budgetMs?: number;
    now?: () => number;
    onFailure?: (model: string, err: unknown) => void;
    onEmpty?: (model: string) => void;
  } = {},
): Promise<UtilityResult | null> {
  const now = options.now ?? Date.now;
  const startedAt = now();
  for (const model of models) {
    if (options.budgetMs !== undefined && now() - startedAt > options.budgetMs) return null;
    try {
      const text = await call(model);
      if (typeof text === "string" && text.trim().length > 0) return { text, model };
      options.onEmpty?.(model);
    } catch (err) {
      options.onFailure?.(model, err);
    }
  }
  return null;
}
