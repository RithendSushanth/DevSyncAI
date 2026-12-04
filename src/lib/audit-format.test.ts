import assert from "node:assert/strict";
import { test } from "node:test";

import { formatAuditEvent } from "./audit-format";

test("formats repository index success with file counts", () => {
  const formatted = formatAuditEvent("REPOSITORY_INDEX_SUCCEEDED", {
    filesIndexed: 24,
    filesDiscovered: 30,
    filesFailed: 0,
  });

  assert.equal(formatted.category, "repository");
  assert.equal(formatted.severity, "success");
  assert.equal(formatted.summary, "24 of 30 files indexed.");
});

test("formats AI agent run with model, fallback status, and references", () => {
  const formatted = formatAuditEvent("AI_AGENT_RUN_SUCCEEDED", {
    agent: "code-review",
    model: "nvidia/nemotron-3-ultra-550b-a55b",
    fallbackUsed: false,
    referenceCount: 8,
  });

  assert.equal(formatted.category, "ai");
  assert.equal(formatted.severity, "success");
  assert.match(
    formatted.summary,
    /code-review agent · nvidia\/nemotron-3-ultra-550b-a55b · 8 refs/,
  );
});

test("formats team member addition with target email and role", () => {
  const formatted = formatAuditEvent("PROJECT_MEMBER_ADDED", {
    targetEmail: "dev@company.com",
    role: "ADMIN",
  });

  assert.equal(formatted.category, "access");
  assert.equal(formatted.summary, "Added dev@company.com as ADMIN.");
});
