import assert from "node:assert/strict";
import test from "node:test";

import {
  EMBEDDING_BATCH_SIZE,
  EMBEDDING_DIMENSIONS,
  generateEmbeddingsForTask,
} from "./gemini";

const vector = (value: number) => Array(EMBEDDING_DIMENSIONS).fill(value);

test("sends retrieval documents as one ordered Gemini embedding batch", async () => {
  let requestUrl = "";
  const requestBodies: Array<{
    requests: Array<{
      model: string;
      taskType: string;
      outputDimensionality: number;
      content: { parts: Array<{ text: string }> };
    }>;
  }> = [];

  const embeddings = await generateEmbeddingsForTask(
    ["auth chunk", "database chunk"],
    "RETRIEVAL_DOCUMENT",
    {
      apiKey: "test-key",
      model: "test-embedding-model",
      fetchFn: (async (input, init) => {
        requestUrl = String(input);
        requestBodies.push(
          JSON.parse(String(init?.body)) as (typeof requestBodies)[number],
        );
        return Response.json({
          embeddings: [{ values: vector(1) }, { values: vector(2) }],
        });
      }) as typeof fetch,
    },
  );

  assert.match(requestUrl, /:batchEmbedContents$/);
  assert.deepEqual(
    requestBodies[0]?.requests.map((request) => request.content.parts[0]?.text),
    ["auth chunk", "database chunk"],
  );
  assert.ok(
    requestBodies[0]?.requests.every(
      (request) =>
        request.model === "models/test-embedding-model" &&
        request.taskType === "RETRIEVAL_DOCUMENT" &&
        request.outputDimensionality === EMBEDDING_DIMENSIONS,
    ),
  );
  assert.deepEqual(
    embeddings.map((item) => item[0]),
    [1, 2],
  );
});

test("splits very large file chunks into Gemini's bounded batch size", async () => {
  const batchSizes: number[] = [];
  const contents = Array.from(
    { length: EMBEDDING_BATCH_SIZE + 1 },
    (_, index) => `chunk-${index}`,
  );

  const embeddings = await generateEmbeddingsForTask(
    contents,
    "RETRIEVAL_DOCUMENT",
    {
      apiKey: "test-key",
      fetchFn: (async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as {
          requests: unknown[];
        };
        batchSizes.push(body.requests.length);
        return Response.json({
          embeddings: body.requests.map((_, index) => ({
            values: vector(index),
          })),
        });
      }) as typeof fetch,
    },
  );

  assert.deepEqual(batchSizes, [EMBEDDING_BATCH_SIZE, 1]);
  assert.equal(embeddings.length, contents.length);
});

test("rejects malformed or partial embedding batches", async () => {
  await assert.rejects(
    () =>
      generateEmbeddingsForTask(["chunk"], "RETRIEVAL_DOCUMENT", {
        apiKey: "test-key",
        fetchFn: (async () =>
          Response.json({ embeddings: [{ values: [0.1] }] })) as typeof fetch,
      }),
    /expected 768 dimensions/,
  );

  await assert.rejects(
    () =>
      generateEmbeddingsForTask(["first", "second"], "RETRIEVAL_DOCUMENT", {
        apiKey: "test-key",
        fetchFn: (async () =>
          Response.json({
            embeddings: [{ values: vector(1) }],
          })) as typeof fetch,
      }),
    /expected 2 vectors/,
  );
});

test("limits batch concurrency and retries only the failed batch", async () => {
  const contents = Array.from(
    { length: EMBEDDING_BATCH_SIZE * 2 + 1 },
    (_, i) => `chunk-${i}`,
  );
  const attempts = new Map<string, number>();
  let activeRequests = 0;
  let maxActiveRequests = 0;

  const embeddings = await generateEmbeddingsForTask(
    contents,
    "RETRIEVAL_DOCUMENT",
    {
      apiKey: "test-key",
      fetchFn: (async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as {
          requests: Array<{ content: { parts: Array<{ text: string }> } }>;
        };
        const firstChunk = body.requests[0]?.content.parts[0]?.text ?? "";
        const attempt = (attempts.get(firstChunk) ?? 0) + 1;
        attempts.set(firstChunk, attempt);
        activeRequests++;
        maxActiveRequests = Math.max(maxActiveRequests, activeRequests);
        await new Promise((resolve) => setTimeout(resolve, 5));
        activeRequests--;

        if (firstChunk === "chunk-0" && attempt === 1) {
          return Response.json(
            { error: { message: "temporarily unavailable" } },
            { status: 503, headers: { "retry-after": "0" } },
          );
        }

        return Response.json({
          embeddings: body.requests.map((request) => ({
            values: vector(
              Number(request.content.parts[0]?.text.slice("chunk-".length)),
            ),
          })),
        });
      }) as typeof fetch,
    },
  );

  assert.equal(maxActiveRequests, 2);
  assert.equal(attempts.get("chunk-0"), 2);
  assert.equal(attempts.get("chunk-100"), 1);
  assert.equal(attempts.get("chunk-200"), 1);
  assert.equal(embeddings.length, contents.length);
  assert.deepEqual(
    [embeddings[0]?.[0], embeddings[100]?.[0], embeddings[200]?.[0]],
    [0, 100, 200],
  );
});

test("does not retry a batch when Retry-After exceeds its retry window", async () => {
  let requests = 0;
  await assert.rejects(
    () =>
      generateEmbeddingsForTask(["chunk"], "RETRIEVAL_DOCUMENT", {
        apiKey: "test-key",
        fetchFn: (async () => {
          requests++;
          return Response.json(
            { error: { message: "quota exhausted" } },
            { status: 429, headers: { "retry-after": "60" } },
          );
        }) as typeof fetch,
      }),
    /Gemini embedding request failed \(429\)/,
  );
  assert.equal(requests, 1);
});
