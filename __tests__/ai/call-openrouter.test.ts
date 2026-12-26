import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import OpenAI from "openai";

vi.mock("server-only", () => ({}));

import {
  DEFAULT_OPENROUTER_FALLBACK_MODELS,
  DEFAULT_OPENROUTER_TIMEOUT_MS,
  OPENROUTER_MAX_RETRIES,
  buildOpenRouterModelParams,
  callOpenRouter,
  isGlm53Model,
  isOpenRouterTimeoutError,
  openrouter,
  resolveOpenRouterModels,
} from "@/lib/ai/call-openrouter";

describe("OpenRouter serverless config", () => {
  const originalModel = process.env.OPENROUTER_MODEL;
  const originalFallbacks = process.env.OPENROUTER_FALLBACK_MODELS;

  beforeEach(() => {
    vi.restoreAllMocks();
    delete process.env.OPENROUTER_MODEL;
    delete process.env.OPENROUTER_FALLBACK_MODELS;
  });

  afterEach(() => {
    if (originalModel === undefined) delete process.env.OPENROUTER_MODEL;
    else process.env.OPENROUTER_MODEL = originalModel;

    if (originalFallbacks === undefined) delete process.env.OPENROUTER_FALLBACK_MODELS;
    else process.env.OPENROUTER_FALLBACK_MODELS = originalFallbacks;
  });

  it("disables SDK retries and sets timeout below Vercel's 15s limit", () => {
    expect(OPENROUTER_MAX_RETRIES).toBe(0);
    expect(openrouter.maxRetries).toBe(0);
    expect(DEFAULT_OPENROUTER_TIMEOUT_MS).toBeLessThan(15_000);
    expect(openrouter.timeout).toBe(DEFAULT_OPENROUTER_TIMEOUT_MS);
  });

  it("builds deduplicated fallback chain capped at 3 models", () => {
    expect(resolveOpenRouterModels("z-ai/glm-5.3:free")).toEqual([
      "z-ai/glm-5.3:free",
      ...DEFAULT_OPENROUTER_FALLBACK_MODELS,
    ]);

    expect(
      resolveOpenRouterModels("openrouter/free", "openrouter/free, nvidia/nemotron-3.5-lightning:free, extra/a, extra/b")
    ).toEqual([
      "openrouter/free",
      "nvidia/nemotron-3.5-lightning:free",
      "extra/a",
    ]);
  });

  it("detects z-ai/glm-5.3 model variants accurately", () => {
    expect(isGlm53Model("z-ai/glm-5.3:free")).toBe(true);
    expect(isGlm53Model("z-ai/glm-5.3")).toBe(true);
    expect(isGlm53Model("Z-AI/GLM-5.3:free")).toBe(true);
    expect(isGlm53Model("z-ai/glm-5.30:free")).toBe(false);
    expect(isGlm53Model("google/gemma-4-26b-a4b-it:free")).toBe(false);
    expect(isGlm53Model("meta-llama/llama-3.3-70b-instruct")).toBe(false);
  });

  it("passes reasoning: { effort: 'low' } only for z-ai/glm-5.3 models", () => {
    expect(buildOpenRouterModelParams("z-ai/glm-5.3:free")).toEqual({
      model: "z-ai/glm-5.3:free",
      models: [
        "z-ai/glm-5.3:free",
        "nvidia/nemotron-3.5-lightning:free",
        "openrouter/free",
      ],
      reasoning: { effort: "low" },
    });

    const nonGlm = buildOpenRouterModelParams("google/gemma-4-26b-a4b-it:free");
    expect(nonGlm).toEqual({
      model: "google/gemma-4-26b-a4b-it:free",
      models: [
        "google/gemma-4-26b-a4b-it:free",
        "nvidia/nemotron-3.5-lightning:free",
        "openrouter/free",
      ],
    });
    expect("reasoning" in nonGlm).toBe(false);
  });

  it("omits models array when fallbacks deduplicate down to one model", () => {
    expect(buildOpenRouterModelParams("openrouter/free", "openrouter/free")).toEqual({
      model: "openrouter/free",
    });
  });

  it("detects AbortError and OpenAI SDK timeout/abort errors", () => {
    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    expect(isOpenRouterTimeoutError(abortErr)).toBe(true);
    expect(isOpenRouterTimeoutError(new OpenAI.APIUserAbortError())).toBe(true);
    expect(isOpenRouterTimeoutError(new OpenAI.APIConnectionTimeoutError())).toBe(true);
    expect(isOpenRouterTimeoutError(new Error("boom"))).toBe(false);
  });

  it("sends models fallback array and low reasoning effort via callOpenRouter for GLM 5.3", async () => {
    const createSpy = vi
      .spyOn(openrouter.chat.completions, "create")
      .mockResolvedValue({
        choices: [{ message: { content: "<think>quick</think>```json\n{\"ok\":true}\n```" } }],
        usage: { prompt_tokens: 10, completion_tokens: 5 },
      } as never);

    process.env.OPENROUTER_MODEL = "z-ai/glm-5.3:free";

    const result = await callOpenRouter({
      messages: [{ role: "user", content: "ping" }],
      maxTokens: 100,
    });

    expect(createSpy).toHaveBeenCalledWith(
      {
        model: "z-ai/glm-5.3:free",
        models: [
          "z-ai/glm-5.3:free",
          "nvidia/nemotron-3.5-lightning:free",
          "openrouter/free",
        ],
        reasoning: { effort: "low" },
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 100,
        stream: false,
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(result).toEqual({ text: '{"ok":true}', tokensUsed: 15 });
  });

  it("maps SDK abort error to a clear timeout message", async () => {
    vi.spyOn(openrouter.chat.completions, "create").mockRejectedValue(
      new OpenAI.APIUserAbortError()
    );

    await expect(
      callOpenRouter({
        messages: [{ role: "user", content: "ping" }],
        maxTokens: 50,
        timeoutMs: 100,
      })
    ).rejects.toThrow("OpenRouter request timed out after 100ms");
  });
});
