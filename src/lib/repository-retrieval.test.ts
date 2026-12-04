import assert from "node:assert/strict";
import test from "node:test";

import {
  rerankRetrievedChunks,
  type RetrievedCodeChunk,
} from "./repository-retrieval";

function chunk(overrides: Partial<RetrievedCodeChunk>): RetrievedCodeChunk {
  return {
    id: "chunk",
    fileName: "src/auth.ts",
    sourceCode:
      "export function authenticate(token: string) { return validateToken(token); }",
    summary: "Authentication and token validation",
    language: "typescript",
    branch: "main",
    commitSha: "a".repeat(40),
    startLine: 1,
    endLine: 20,
    similarity: 0.8,
    keywordRank: 0.5,
    score: 0.1,
    ...overrides,
  };
}

test("reranks lexical matches above weak vector-only matches", () => {
  const lexical = chunk({
    id: "lexical",
    sourceCode: "authenticateToken(token) validateToken(token)",
  });
  const weak = chunk({
    id: "weak",
    fileName: "README.md",
    sourceCode: "generic repository overview",
    similarity: 0.2,
    keywordRank: 0,
    score: 0.08,
  });
  const reranked = rerankRetrievedChunks(
    [weak, lexical],
    "authenticate token",
    2,
  );
  assert.equal(reranked[0]?.id, "lexical");
});

test("MMR diversifies repeated chunks from the same file", () => {
  const first = chunk({
    id: "first",
    fileName: "src/auth.ts",
    sourceCode: "authenticate token validate token",
  });
  const duplicate = chunk({
    id: "duplicate",
    fileName: "src/auth.ts",
    sourceCode: "authenticate token validate token",
  });
  const distinct = chunk({
    id: "distinct",
    fileName: "src/session.ts",
    sourceCode: "createSession(user) rotateSession(session)",
  });
  const reranked = rerankRetrievedChunks(
    [first, duplicate, distinct],
    "authenticate create session",
    2,
  );
  assert.equal(
    reranked.some((item) => item.id === "duplicate"),
    false,
  );
  assert.equal(
    reranked.some((item) => item.fileName === "src/session.ts"),
    true,
  );
});

test("caps reranking limits and handles empty input", () => {
  assert.deepEqual(rerankRetrievedChunks([], "query", 8), []);
  const reranked = rerankRetrievedChunks([chunk({ id: "one" })], "auth", 100);
  assert.equal(reranked.length, 1);
});
