import OpenAI from "openai";
import { performance } from "node:perf_hooks";
import {
  fetch as openAiFetch,
  type RequestInfo,
  type RequestInit,
} from "openai/_shims/index";
import {
  markCurrentChatTiming,
  nextOpenRouterHttpAttempt,
} from "./chatTiming";

function getModelFromRequestBody(body: unknown): string | undefined {
  if (typeof body !== "string") return undefined;

  try {
    const parsed: unknown = JSON.parse(body);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "model" in parsed &&
      typeof parsed.model === "string"
    ) {
      return parsed.model;
    }
  } catch {
    // The body is not logged; timing remains useful if it cannot be parsed.
  }

  return undefined;
}

const timingFetch: typeof openAiFetch = async (
  input: RequestInfo,
  init?: RequestInit,
) => {
  const httpAttempt = nextOpenRouterHttpAttempt();
  const model = getModelFromRequestBody(init?.body);
  const startedAt = performance.now();

  if (httpAttempt !== undefined) {
    markCurrentChatTiming("openrouter_http_attempt_started", {
      httpAttempt,
      method: init?.method ?? "POST",
      model,
    });
  }

  try {
    const response = await openAiFetch(input, init);

    if (httpAttempt !== undefined) {
      markCurrentChatTiming("openrouter_http_response_headers", {
        durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
        httpAttempt,
        model,
        statusCode: response.status,
      });
    }

    return response;
  } catch (error) {
    if (httpAttempt !== undefined) {
      markCurrentChatTiming("openrouter_http_failed", {
        durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
        errorType: error instanceof Error ? error.name : typeof error,
        httpAttempt,
        model,
      });
    }

    throw error;
  }
};

if (!process.env.OPENROUTER_API_KEY) {
  throw new Error("OPENROUTER_API_KEY must be set.");
}

/**
 * OpenAI-compatible client pointed at OpenRouter.
 * Replaces the Replit AI integration for all chat completions.
 */
export const openrouter = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: "https://openrouter.ai/api/v1",
  fetch: timingFetch,
  defaultHeaders: {
    "HTTP-Referer": "https://omnix.app",
    "X-Title": "OMNIX",
  },
});

 const CHAT_MODEL = "nvidia/nemotron-3.5-lightning:free";
export const CHAT_FALLBACK_MODELS = [
  "nvidia/nemotron-3-super-120b-a12b:free",
  "google/gemma-4-31b-it:free",
] as const;
export const CHAT_MODELS = [CHAT_MODEL, ...CHAT_FALLBACK_MODELS] as const;

const RETRYABLE_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);

function getOpenRouterErrorField(error: unknown, field: string): string {
  if (typeof error !== "object" || error === null) return "";
  const value = (error as Record<string, unknown>)[field];
  return typeof value === "string" ? value : "";
}


export function getOpenRouterErrorStatus(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const status = (error as Record<string, unknown>).status;
  return typeof status === "number" ? status : undefined;
}

export function isRetryableOpenRouterError(error: unknown): boolean {
  const status = getOpenRouterErrorStatus(error);
  if (status !== undefined && RETRYABLE_STATUS_CODES.has(status)) return true;

  const message =
    error instanceof Error ? error.message : getOpenRouterErrorField(error, "message");
  const details = [
    message,
    getOpenRouterErrorField(error, "code"),
    getOpenRouterErrorField(error, "type"),
  ].join(" ");

  return /(?:timeout|timed out|rate.?limit|temporar|unavailable|upstream|resource.?exhausted|overloaded|capacity|gateway|econnreset|econnrefused|socket|network)/i.test(
    details,
  );
}