import "server-only";

import OpenAI from "openai";

const FALLBACK_DEFAULT_MODEL = "meta-llama/llama-3.3-70b-instruct";

/** Default free fallback chain (combined with primary, max 3 entries per OpenRouter). */
export const DEFAULT_OPENROUTER_FALLBACK_MODELS = [
  "nvidia/nemotron-3.5-lightning:free",
  "openrouter/free",
] as const;

/** OpenRouter accepts at most 3 entries in the `models` fallback array. */
export const MAX_OPENROUTER_MODELS = 3;

/** Leaves ~3s headroom before Vercel's 15s maxDuration (vercel.json) for cleanup/refunds. */
export const DEFAULT_OPENROUTER_TIMEOUT_MS = 12_000;

/**
 * Disable OpenAI SDK retries / exponential backoff on serverless calls.
 * OpenRouter performs immediate server-side failover across `models` on 429/5xx,
 * whereas SDK retries and Retry-After sleeps stall until Vercel's 15s cutoff.
 */
export const OPENROUTER_MAX_RETRIES = 0;

/**
 * Shared OpenRouter client configured for serverless execution.
 */
export const openrouter = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENROUTER_API_KEY || process.env.OPENAI_API_KEY || "",
  maxRetries: OPENROUTER_MAX_RETRIES,
  timeout: DEFAULT_OPENROUTER_TIMEOUT_MS,
});

export type OpenRouterRequestExtensions = {
  /** Priority-ordered fallback chain (OpenRouter extension, max 3 models). */
  models?: string[];
  /** OpenRouter unified reasoning control (applied for z-ai/glm-5.3 models). */
  reasoning?: { effort: "low" };
};

export type OpenRouterChatParamsNonStreaming =
  OpenAI.Chat.ChatCompletionCreateParamsNonStreaming & OpenRouterRequestExtensions;

export type OpenRouterChatParamsStreaming =
  OpenAI.Chat.ChatCompletionCreateParamsStreaming & OpenRouterRequestExtensions;

export function getDefaultOpenRouterModel(): string {
  return process.env.OPENROUTER_MODEL?.trim() || FALLBACK_DEFAULT_MODEL;
}

/**
 * Returns true for GLM 5.3 model IDs (e.g. "z-ai/glm-5.3:free", "z-ai/glm-5.3").
 */
export function isGlm53Model(model: string): boolean {
  return /^z-ai\/glm-5\.3(?::|$)/i.test(model.trim());
}

/**
 * Resolves the deduplicated priority-ordered model fallback list (max 3 entries).
 * Uses `OPENROUTER_FALLBACK_MODELS` (comma-separated) when set, otherwise falls back
 * to `DEFAULT_OPENROUTER_FALLBACK_MODELS`.
 */
export function resolveOpenRouterModels(
  primaryModel = getDefaultOpenRouterModel(),
  envFallbacks = process.env.OPENROUTER_FALLBACK_MODELS
): string[] {
  const configuredFallbacks = envFallbacks
    ? envFallbacks
        .split(",")
        .map((m) => m.trim())
        .filter(Boolean)
    : DEFAULT_OPENROUTER_FALLBACK_MODELS;

  const seen = new Set<string>();
  const models: string[] = [];

  for (const candidate of [primaryModel.trim(), ...configuredFallbacks]) {
    if (!candidate || seen.has(candidate)) continue;
    seen.add(candidate);
    models.push(candidate);
    if (models.length >= MAX_OPENROUTER_MODELS) break;
  }

  return models;
}

/**
 * Builds OpenRouter chat completion model/fallback/reasoning params.
 * - Includes `models` array so OpenRouter fails over immediately on 429/5xx.
 * - Passes `reasoning: { effort: "low" }` when targeting z-ai/glm-5.3* models
 *   so responses start faster within the 15s serverless budget.
 */
export function buildOpenRouterModelParams(
  primaryModel = getDefaultOpenRouterModel(),
  envFallbacks = process.env.OPENROUTER_FALLBACK_MODELS
): { model: string } & OpenRouterRequestExtensions {
  const models = resolveOpenRouterModels(primaryModel, envFallbacks);
  const resolvedPrimary = models[0] ?? primaryModel.trim();

  return {
    model: resolvedPrimary,
    ...(models.length > 1 ? { models } : {}),
    ...(isGlm53Model(resolvedPrimary) ? { reasoning: { effort: "low" as const } } : {}),
  };
}

/**
 * Detects fetch AbortError as well as OpenAI SDK abort/timeout errors.
 */
export function isOpenRouterTimeoutError(err: unknown): boolean {
  if (err instanceof OpenAI.APIConnectionTimeoutError) return true;
  if (err instanceof OpenAI.APIUserAbortError) return true;
  if (err instanceof Error && err.name === "AbortError") return true;
  return false;
}

export interface OpenRouterCallOptions {
  /** Defaults to `process.env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct"` */
  model?: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  maxTokens: number;
  /** Defaults to 12_000 ms (leaves headroom before Vercel's 15s cutoff) */
  timeoutMs?: number;
}

export interface OpenRouterResult {
  /** Cleaned response text (think-blocks and JSON fences stripped, whitespace trimmed) */
  text: string;
  /** prompt_tokens + completion_tokens from the API response */
  tokensUsed: number;
}

export class EmptyResponseError extends Error {
  constructor() {
    super("LLM returned an empty or too-short response");
    this.name = "EmptyResponseError";
  }
}

/**
 * Shared non-streaming OpenRouter call helper.
 *
 * - Uses shared client with `maxRetries: 0` (no SDK exponential backoff).
 * - Sends OpenRouter `models` fallback array for instant 429/5xx failover.
 * - Passes `reasoning: { effort: "low" }` when using z-ai/glm-5.3* models.
 * - Applies an AbortController timeout (default 12 s).
 * - Strips `<think>…</think>` chain-of-thought blocks.
 * - Removes ` ```json ` / ` ``` ` wrapper fences.
 * - Does NOT throw EmptyResponseError — callers decide (check `text.length < 20`).
 * - Throws a clear message on timeout (AbortError / APIUserAbortError); re-throws all other errors as-is.
 */
export async function callOpenRouter(
  opts: OpenRouterCallOptions
): Promise<OpenRouterResult> {
  const {
    model = getDefaultOpenRouterModel(),
    messages,
    maxTokens,
    timeoutMs = DEFAULT_OPENROUTER_TIMEOUT_MS,
  } = opts;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const params: OpenRouterChatParamsNonStreaming = {
      ...buildOpenRouterModelParams(model),
      messages,
      max_tokens: maxTokens,
      stream: false,
    };

    const response = await openrouter.chat.completions.create(params, {
      signal: controller.signal,
    });

    const raw = response.choices[0]?.message?.content ?? "";

    // Strip <think>…</think> reasoning blocks emitted by some models
    const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

    // Remove JSON code fences if the model wrapped the output
    const cleaned = withoutThink
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```\s*$/i, "")
      .trim();

    const tokensUsed =
      (response.usage?.prompt_tokens ?? 0) +
      (response.usage?.completion_tokens ?? 0);

    return { text: cleaned, tokensUsed };
  } catch (err) {
    if (isOpenRouterTimeoutError(err)) {
      throw new Error(`OpenRouter request timed out after ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}
