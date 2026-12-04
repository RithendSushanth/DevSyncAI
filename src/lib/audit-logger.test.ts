import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { PrismaClient } from "@prisma/client";

import {
  formatAuditLogLine,
  getAuditSeverity,
  logSecurityAuditEvent,
  recordAuditEvent,
} from "./audit-logger";

test("maps audit actions to INFO, HIGH, and ERROR severity levels", () => {
  assert.equal(getAuditSeverity("AI_QUESTION_ASKED"), "info");
  assert.equal(getAuditSeverity("PROJECT_ARCHIVED"), "high");
  assert.equal(getAuditSeverity("PROJECT_MEMBER_ADDED"), "high");
  assert.equal(getAuditSeverity("REPOSITORY_INDEX_FAILED"), "error");
  assert.equal(getAuditSeverity("AI_AGENT_RUN_FAILED"), "error");
});

test("formats audit trail lines with ISO timestamp, severity tag, and redacted details", () => {
  const line = formatAuditLogLine({
    timestamp: new Date("2026-12-04T16:20:00.000Z"),
    level: "high",
    action: "PROJECT_MEMBER_ADDED",
    userId: "user_123",
    projectId: "proj_456",
    correlationId: "corr-1",
    metadata: {
      role: "ADMIN",
      token: "secret-should-redact",
    },
  });

  assert.match(
    line,
    /^2026-12-04T16:20:00\.000Z \[HIGH\] \[AUDIT:PROJECT_MEMBER_ADDED\] /,
  );
  assert.equal(line.includes("secret-should-redact"), false);
  assert.match(line, /"role":"ADMIN"/);
});

test("recordAuditEvent writes to DB and appends formatted line to audit log file", async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), "devsync-audit-"));
  const logFile = path.join(tempDir, "audit-trail.log");
  let createdAction = "";

  const mockDb = {
    auditLog: {
      create: async (args: { data: { action: string } }) => {
        createdAction = args.data.action;
        return { id: "audit_1", createdAt: new Date("2026-12-04T16:20:00.000Z") };
      },
    },
  } as unknown as PrismaClient;

  try {
    await recordAuditEvent(mockDb, {
      projectId: "proj_1",
      userId: "user_1",
      action: "PROJECT_ARCHIVED",
      logFilePath: logFile,
    });

    await logSecurityAuditEvent({
      action: "AUTH_FORBIDDEN",
      userId: "user_2",
      projectId: "proj_1",
      reason: "User lacks membership",
      logFilePath: logFile,
    });

    const content = await readFile(logFile, "utf8");
    const lines = content.trim().split("\n");
    assert.equal(createdAction, "PROJECT_ARCHIVED");
    assert.equal(lines.length, 2);
    assert.match(lines[0]!, /\[HIGH\] \[AUDIT:PROJECT_ARCHIVED\]/);
    assert.match(lines[1]!, /\[HIGH\] \[AUDIT:AUTH_FORBIDDEN\]/);
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
});
