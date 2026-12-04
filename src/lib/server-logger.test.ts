import { test } from "node:test";
import assert from "node:assert/strict";
import { createServerLogger, safeErrorDetails } from "./server-logger";

test("safeErrorDetails excludes content and exposes status", () => {
  const error = Object.assign(
    new Error(
      "Gemini failed with status 400 using Bearer private-token and ?key=AIza012345678901234567890123456789 and sk-or-v1-0123456789abcdef0123456789abcdef",
    ),
    { status: 400 },
  );
  assert.deepEqual(safeErrorDetails(error), {
    name: "Error",
    message:
      "Gemini failed with status 400 using Bearer [REDACTED] and ?key=[REDACTED] and [REDACTED]",
    status: 400,
  });
});

test("logger redacts sensitive and repository content fields", () => {
  const originalLog = console.log;
  let output = "";
  console.log = (line: string) => {
    output = line;
  };
  try {
    createServerLogger({
      projectId: "project-1",
      apiKey: "never-log-this",
      question: "private question",
    }).info("test.event", {
      authorization: "Bearer never-log-this",
      sourceCode: "private source",
      count: 2,
    });
  } finally {
    console.log = originalLog;
  }
  assert.equal(output.includes("never-log-this"), false);
  assert.equal(output.includes("private question"), false);
  assert.equal(output.includes("private source"), false);
  assert.match(output, /"projectId":"project-1"/);
  assert.match(output, /"count":2/);
});
