import assert from "node:assert/strict";
import { test } from "node:test";

import { formatUserFriendlyError } from "./error-messages";

test("formats verbose Gemini embedding 429 quota walls concisely", () => {
  const raw =
    "208 of 324 repository files failed to index. docs/a.md: Gemini embedding request failed (429): You exceeded your current quota... * Quota exceeded for metric: embed_content_free_tier_tokens, limit: 30000. Please retry in 38.792s.; docs/b.md: Gemini embedding request failed (429)...";
  const formatted = formatUserFriendlyError(raw);

  assert.equal(formatted.title, "Embedding rate limit exceeded");
  assert.match(formatted.summary, /208 of 324 files failed to index/);
  assert.match(formatted.hint ?? "", /Wait about 39 seconds/);
  assert.ok(formatted.raw);
});

test("formats OpenRouter 402 credit limit errors cleanly", () => {
  const formatted = formatUserFriendlyError(
    "OpenRouter request failed (402): This request requires more credits, or fewer max_tokens.",
  );
  assert.equal(formatted.title, "Provider credit limit reached");
  assert.match(formatted.hint ?? "", /openrouter\.ai/);
});

test("formats GitHub 404 repository errors with token guidance", () => {
  const formatted = formatUserFriendlyError("HttpError: Not Found (404)");
  assert.equal(formatted.title, "Repository unavailable");
  assert.match(formatted.hint ?? "", /GITHUB_TOKEN/);
});

test("preserves short clean messages without redundant raw details", () => {
  const formatted = formatUserFriendlyError(
    "Your project role does not permit this action",
  );
  assert.equal(formatted.title, "Permission required");
  assert.equal(
    formatted.summary,
    "Your project role does not permit this action",
  );
  assert.equal(formatted.raw, undefined);
});
