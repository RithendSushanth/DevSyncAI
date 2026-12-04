import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, streamText } from "ai";

import { createServerLogger } from "./server-logger";

export const OPENROUTER_API_URL =
  "https://openrouter.ai/api/v1/chat/completions";
export const OPENROUTER_MODEL =
  process.env.OPENROUTER_MODEL?.trim() || "nvidia/nemotron-3-ultra-550b-a55b";
export const DEFAULT_OPENROUTER_MAX_TOKENS = 4096;
export const GEMINI_MODEL =
  process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

export type AiProvider = "openrouter" | "gemini";

export interface TextGenerationOptions {
  system?: string;
  prompt: string;
  temperature?: number;
  maxTokens?: number;
}

export interface TextGenerationResult {
  text: string;
  provider: AiProvider;
  model: string;
  fallbackUsed: boolean;
}

export interface AiProviderDeps {
  fetchFn?: typeof fetch;
  openRouterApiKey?: string;
  openRouterModel?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  geminiGenerateText?: (options: TextGenerationOptions) => Promise<string>;
  geminiStreamText?: (
    options: TextGenerationOptions,
  ) => AsyncIterable<string>;
}

type OpenRouterMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

type OpenRouterErrorBody = {
  error?: {
    code?: number | string;
    message?: string;
  };
};

type OpenRouterChoice = {
  message?: {
    content?: string | null;
  };
  delta?: {
    content?: string | null;
  };
};

type OpenRouterResponseBody = OpenRouterErrorBody & {
  choices?: OpenRouterChoice[];
};

const STATUS_HINT: Record<number, string> = {
  400: "malformed request or unsupported parameter",
  401: "missing or invalid OpenRouter API key",
  402: "insufficient OpenRouter credits",
  403: "OpenRouter spend limit reached, key disabled, or access blocked",
  404: "unknown model or no OpenRouter provider can serve the request",
  429: "OpenRouter rate limit exceeded",
  502: "upstream OpenRouter provider failed",
};

function buildOpenRouterError(status: number, body: unknown): Error {
  const parsed = body as OpenRouterErrorBody | null;
  const apiMessage =
    parsed &&
    typeof parsed === "object" &&
    parsed.error &&
    typeof parsed.error === "object" &&
    typeof parsed.error.message === "string"
      ? parsed.error.message
      : undefined;
  const hint = STATUS_HINT[status];
  const detail = apiMessage || hint || `HTTP ${status}`;
  return Object.assign(
    new Error(`OpenRouter request failed (${status}): ${detail}`),
    { status },
  );
}

function buildMessages(options: TextGenerationOptions): OpenRouterMessage[] {
  const messages: OpenRouterMessage[] = [];
  if (options.system?.trim()) {
    messages.push({ role: "system", content: options.system });
  }
  messages.push({ role: "user", content: options.prompt });
  return messages;
}

async function callOpenRouterCompletion(
  options: TextGenerationOptions,
  deps: AiProviderDeps,
): Promise<string> {
  const apiKey = deps.openRouterApiKey ?? process.env.OPENROUTER_API_KEY?.trim();
  const model = deps.openRouterModel ?? OPENROUTER_MODEL;
  const fetchFn = deps.fetchFn ?? fetch;

  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured.");
  }

  const response = await fetchFn(OPENROUTER_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "X-Title": "DevSyncAI",
    },
    body: JSON.stringify({
      model,
      messages: buildMessages(options),
      max_tokens: options.maxTokens ?? DEFAULT_OPENROUTER_MAX_TOKENS,
      ...(typeof options.temperature === "number"
        ? { temperature: options.temperature }
        : {}),
    }),
    signal: AbortSignal.timeout(60_000),
  });

  const body = (await response.json().catch(() => null)) as OpenRouterResponseBody | null;
  if (!response.ok) {
    throw buildOpenRouterError(response.status, body);
  }
  if (body?.error) {
    throw buildOpenRouterError(502, body);
  }

  const content = body?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("OpenRouter returned an empty completion.");
  }

  return content;
}

async function* streamOpenRouterCompletion(
  options: TextGenerationOptions,
  deps: AiProviderDeps,
): AsyncGenerator<string> {
  const apiKey = deps.openRouterApiKey ?? process.env.OPENROUTER_API_KEY?.trim();
  const model = deps.openRouterModel ?? OPENROUTER_MODEL;
  const fetchFn = deps.fetchFn ?? fetch;

  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured.");
  }

  const response = await fetchFn(OPENROUTER_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "X-Title": "DevSyncAI",
    },
    body: JSON.stringify({
      model,
      messages: buildMessages(options),
      stream: true,
      max_tokens: options.maxTokens ?? DEFAULT_OPENROUTER_MAX_TOKENS,
      ...(typeof options.temperature === "number"
        ? { temperature: options.temperature }
        : {}),
    }),
    signal: AbortSignal.timeout(90_000),
  });

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw buildOpenRouterError(response.status, body);
  }

  if (!response.body) {
    throw new Error("OpenRouter returned an empty stream body.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith(":")) continue;
        if (!line.startsWith("data:")) continue;

        const payload = line.slice(5).trim();
        if (payload === "[DONE]") {
          return;
        }

        let parsed: OpenRouterResponseBody;
        try {
          parsed = JSON.parse(payload) as OpenRouterResponseBody;
        } catch {
          continue;
        }

        if (parsed.error) {
          throw buildOpenRouterError(502, parsed);
        }

        const delta = parsed.choices?.[0]?.delta?.content;
        if (typeof delta === "string" && delta.length > 0) {
          yield delta;
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

async function callGeminiCompletion(
  options: TextGenerationOptions,
  deps: AiProviderDeps,
): Promise<string> {
  if (deps.geminiGenerateText) {
    return deps.geminiGenerateText(options);
  }

  const apiKey = deps.geminiApiKey ?? process.env.GEMINI_API_KEY?.trim();
  const model = deps.geminiModel ?? GEMINI_MODEL;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured for fallback generation.");
  }

  const google = createGoogleGenerativeAI({ apiKey });
  const { text } = await generateText({
    model: google(model),
    ...(options.system ? { system: options.system } : {}),
    prompt: options.prompt,
    ...(typeof options.temperature === "number"
      ? { temperature: options.temperature }
      : {}),
    ...(typeof options.maxTokens === "number"
      ? { maxTokens: options.maxTokens }
      : {}),
  });

  if (!text.trim()) {
    throw new Error("Gemini returned an empty completion.");
  }
  return text;
}

async function* streamGeminiCompletion(
  options: TextGenerationOptions,
  deps: AiProviderDeps,
): AsyncGenerator<string> {
  if (deps.geminiStreamText) {
    yield* deps.geminiStreamText(options);
    return;
  }

  const apiKey = deps.geminiApiKey ?? process.env.GEMINI_API_KEY?.trim();
  const model = deps.geminiModel ?? GEMINI_MODEL;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured for fallback streaming.");
  }

  const google = createGoogleGenerativeAI({ apiKey });
  const { textStream } = await streamText({
    model: google(model),
    ...(options.system ? { system: options.system } : {}),
    prompt: options.prompt,
    ...(typeof options.temperature === "number"
      ? { temperature: options.temperature }
      : {}),
    ...(typeof options.maxTokens === "number"
      ? { maxTokens: options.maxTokens }
      : {}),
  });

  for await (const delta of textStream) {
    if (delta) yield delta;
  }
}

/**
 * Generates text using OpenRouter (NVIDIA Nemotron 3 Ultra) as the primary model,
 * automatically falling back to Gemini if OpenRouter is unconfigured or fails.
 */
export async function generateTextWithFallback(
  options: TextGenerationOptions,
  deps: AiProviderDeps = {},
): Promise<TextGenerationResult> {
  const logger = createServerLogger();
  const openRouterKey =
    deps.openRouterApiKey ?? process.env.OPENROUTER_API_KEY?.trim();
  const openRouterModel = deps.openRouterModel ?? OPENROUTER_MODEL;
  const geminiModel = deps.geminiModel ?? GEMINI_MODEL;

  let openRouterError: unknown = null;

  if (openRouterKey) {
    const elapsed = logger.startTimer();
    try {
      const text = await callOpenRouterCompletion(options, deps);
      logger.info("ai.generation_succeeded", {
        provider: "openrouter",
        model: openRouterModel,
        durationMs: elapsed(),
      });
      return {
        text,
        provider: "openrouter",
        model: openRouterModel,
        fallbackUsed: false,
      };
    } catch (error) {
      openRouterError = error;
      logger.warn("ai.primary_failed_falling_back", {
        primaryProvider: "openrouter",
        primaryModel: openRouterModel,
        fallbackProvider: "gemini",
        fallbackModel: geminiModel,
        error,
        durationMs: elapsed(),
      });
    }
  }

  const fallbackElapsed = logger.startTimer();
  try {
    const text = await callGeminiCompletion(options, deps);
    logger.info("ai.generation_succeeded", {
      provider: "gemini",
      model: geminiModel,
      fallbackUsed: Boolean(openRouterKey),
      durationMs: fallbackElapsed(),
    });
    return {
      text,
      provider: "gemini",
      model: geminiModel,
      fallbackUsed: Boolean(openRouterKey),
    };
  } catch (geminiError) {
    logger.error("ai.all_providers_failed", {
      openRouterError,
      error: geminiError,
      durationMs: fallbackElapsed(),
    });
    if (openRouterError instanceof Error && geminiError instanceof Error) {
      throw new Error(
        `AI generation failed on primary (${openRouterError.message}) and fallback (${geminiError.message})`,
      );
    }
    throw geminiError;
  }
}

/**
 * Streams text deltas using OpenRouter (NVIDIA Nemotron 3 Ultra) as the primary model,
 * automatically falling back to Gemini if OpenRouter is unconfigured or fails before streaming output.
 */
export async function* streamTextWithFallback(
  options: TextGenerationOptions,
  deps: AiProviderDeps = {},
): AsyncGenerator<{
  delta: string;
  provider: AiProvider;
  model: string;
  fallbackUsed: boolean;
}> {
  const logger = createServerLogger();
  const openRouterKey =
    deps.openRouterApiKey ?? process.env.OPENROUTER_API_KEY?.trim();
  const openRouterModel = deps.openRouterModel ?? OPENROUTER_MODEL;
  const geminiModel = deps.geminiModel ?? GEMINI_MODEL;

  let openRouterError: unknown = null;
  let emittedFromOpenRouter = false;

  if (openRouterKey) {
    const elapsed = logger.startTimer();
    try {
      for await (const delta of streamOpenRouterCompletion(options, deps)) {
        emittedFromOpenRouter = true;
        yield {
          delta,
          provider: "openrouter",
          model: openRouterModel,
          fallbackUsed: false,
        };
      }
      if (emittedFromOpenRouter) {
        logger.info("ai.stream_succeeded", {
          provider: "openrouter",
          model: openRouterModel,
          durationMs: elapsed(),
        });
        return;
      }
      openRouterError = new Error(
        "OpenRouter stream ended without generating any text.",
      );
      logger.warn("ai.primary_stream_empty_falling_back", {
        primaryProvider: "openrouter",
        primaryModel: openRouterModel,
        fallbackProvider: "gemini",
        fallbackModel: geminiModel,
        durationMs: elapsed(),
      });
    } catch (error) {
      openRouterError = error;
      if (emittedFromOpenRouter) {
        logger.error("ai.primary_stream_interrupted", {
          provider: "openrouter",
          model: openRouterModel,
          error,
          durationMs: elapsed(),
        });
        throw error;
      }
      logger.warn("ai.primary_stream_failed_falling_back", {
        primaryProvider: "openrouter",
        primaryModel: openRouterModel,
        fallbackProvider: "gemini",
        fallbackModel: geminiModel,
        error,
        durationMs: elapsed(),
      });
    }
  }

  const fallbackElapsed = logger.startTimer();
  let emittedFromGemini = false;
  try {
    for await (const delta of streamGeminiCompletion(options, deps)) {
      emittedFromGemini = true;
      yield {
        delta,
        provider: "gemini",
        model: geminiModel,
        fallbackUsed: Boolean(openRouterKey),
      };
    }
    if (!emittedFromGemini) {
      throw new Error("Gemini stream ended without generating any text.");
    }
    logger.info("ai.stream_succeeded", {
      provider: "gemini",
      model: geminiModel,
      fallbackUsed: Boolean(openRouterKey),
      durationMs: fallbackElapsed(),
    });
  } catch (geminiError) {
    logger.error("ai.all_stream_providers_failed", {
      openRouterError,
      error: geminiError,
      durationMs: fallbackElapsed(),
    });
    if (openRouterError instanceof Error && geminiError instanceof Error) {
      throw new Error(
        `AI streaming failed on primary (${openRouterError.message}) and fallback (${geminiError.message})`,
      );
    }
    throw geminiError;
  }
}
