import assert from "node:assert/strict";
import { test } from "node:test";

import {
  generateTextWithFallback,
  streamTextWithFallback,
} from "./ai-provider";

function createSseResponse(chunks: string[], status = 200) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { "Content-Type": "text/event-stream" },
  });
}

test("uses OpenRouter primary model when it succeeds", async () => {
  let calledUrl = "";
  let calledModel = "";
  let calledMaxTokens: number | undefined;
  let fallbackCalled = false;

  const result = await generateTextWithFallback(
    { system: "Be concise.", prompt: "Hello" },
    {
      openRouterApiKey: "sk-or-v1-test-key-01234567890123456789",
      openRouterModel: "nvidia/nemotron-3-ultra-550b-a55b",
      fetchFn: (async (url, init) => {
        calledUrl = String(url);
        const body = JSON.parse(String(init?.body)) as {
          model: string;
          max_tokens?: number;
        };
        calledModel = body.model;
        calledMaxTokens = body.max_tokens;
        return new Response(
          JSON.stringify({
            choices: [{ message: { role: "assistant", content: "Primary OK" } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }) as typeof fetch,
      geminiGenerateText: async () => {
        fallbackCalled = true;
        return "Fallback OK";
      },
    },
  );

  assert.equal(calledUrl, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(calledModel, "nvidia/nemotron-3-ultra-550b-a55b");
  assert.equal(calledMaxTokens, 4096);
  assert.equal(fallbackCalled, false);
  assert.deepEqual(result, {
    text: "Primary OK",
    provider: "openrouter",
    model: "nvidia/nemotron-3-ultra-550b-a55b",
    fallbackUsed: false,
  });
});

test("falls back to Gemini when OpenRouter returns an API error", async () => {
  const result = await generateTextWithFallback(
    { prompt: "Explain auth" },
    {
      openRouterApiKey: "sk-or-v1-test-key-01234567890123456789",
      openRouterModel: "nvidia/nemotron-3-ultra-550b-a55b",
      geminiModel: "gemini-3.5-flash-lite",
      fetchFn: (async () =>
        new Response(
          JSON.stringify({
            error: { code: 429, message: "Rate limit exceeded" },
          }),
          { status: 429, headers: { "Content-Type": "application/json" } },
        )) as typeof fetch,
      geminiGenerateText: async () => "Gemini fallback response",
    },
  );

  assert.deepEqual(result, {
    text: "Gemini fallback response",
    provider: "gemini",
    model: "gemini-3.5-flash-lite",
    fallbackUsed: true,
  });
});

test("throws combined error if both OpenRouter and Gemini fail", async () => {
  await assert.rejects(
    () =>
      generateTextWithFallback(
        { prompt: "Test" },
        {
          openRouterApiKey: "sk-or-v1-test-key-01234567890123456789",
          fetchFn: (async () =>
            new Response(
              JSON.stringify({ error: { code: 402, message: "No credits" } }),
              { status: 402 },
            )) as typeof fetch,
          geminiGenerateText: async () => {
            throw new Error("Gemini 503 unavailable");
          },
        },
      ),
    /OpenRouter request failed \(402\): No credits.*Gemini 503 unavailable/,
  );
});

test("streams OpenRouter SSE tokens cleanly", async () => {
  const chunks: string[] = [];
  for await (const item of streamTextWithFallback(
    { prompt: "Stream test" },
    {
      openRouterApiKey: "sk-or-v1-test-key-01234567890123456789",
      openRouterModel: "nvidia/nemotron-3-ultra-550b-a55b",
      fetchFn: (async () =>
        createSseResponse([
          ": OPENROUTER PROCESSING\n\n",
          'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"world"}}]}\n\n',
          "data: [DONE]\n\n",
        ])) as typeof fetch,
      geminiStreamText: async function* () {
        yield "Should not run";
      },
    },
  )) {
    chunks.push(`${item.provider}:${item.delta}`);
  }

  assert.deepEqual(chunks, ["openrouter:Hello ", "openrouter:world"]);
});

test("falls back to Gemini stream when OpenRouter stream fails before emitting", async () => {
  const chunks: string[] = [];
  for await (const item of streamTextWithFallback(
    { prompt: "Stream fallback" },
    {
      openRouterApiKey: "sk-or-v1-test-key-01234567890123456789",
      geminiModel: "gemini-3.5-flash-lite",
      fetchFn: (async () =>
        new Response(
          JSON.stringify({
            error: { code: 502, message: "Upstream model failed" },
          }),
          { status: 502 },
        )) as typeof fetch,
      geminiStreamText: async function* () {
        yield "Gemini ";
        yield "stream";
      },
    },
  )) {
    chunks.push(`${item.provider}:${item.fallbackUsed}:${item.delta}`);
  }

  assert.deepEqual(chunks, [
    "gemini:true:Gemini ",
    "gemini:true:stream",
  ]);
});
