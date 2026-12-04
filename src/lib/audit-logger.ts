import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { AuditAction, Prisma, PrismaClient } from "@prisma/client";

import {
  createCorrelationId,
  createServerLogger,
  redactLogContext,
  type LogLevel,
} from "./server-logger";

const DEFAULT_AUDIT_LOG_PATH = path.join(
  process.cwd(),
  "logs",
  "audit-trail.log",
);

export type AuditLogLevel = Extract<LogLevel, "info" | "warn" | "high" | "error">;

export function getAuditSeverity(action: AuditAction): AuditLogLevel {
  switch (action) {
    case "REPOSITORY_INDEX_FAILED":
    case "AI_AGENT_RUN_FAILED":
    case "PULL_REQUEST_SYNC_FAILED":
      return "error";
    case "PROJECT_ARCHIVED":
    case "PROJECT_MEMBER_ADDED":
    case "AI_AGENT_CHANGE_APPROVED":
      return "high";
    default:
      return "info";
  }
}

export function formatAuditLogLine(params: {
  timestamp?: Date;
  level: AuditLogLevel;
  action: string;
  userId: string;
  projectId?: string | null;
  correlationId?: string;
  metadata?: unknown;
}) {
  const ts = (params.timestamp ?? new Date()).toISOString();
  const correlationId = params.correlationId ?? createCorrelationId();
  const safeMeta = params.metadata
    ? redactLogContext(params.metadata)
    : undefined;
  const payload = {
    correlationId,
    actor: params.userId,
    ...(params.projectId ? { projectId: params.projectId } : {}),
    ...(safeMeta && typeof safeMeta === "object"
      ? { details: safeMeta }
      : {}),
  };
  return `${ts} [${params.level.toUpperCase()}] [AUDIT:${params.action}] ${JSON.stringify(payload)}`;
}

async function appendAuditLogFile(line: string, logFilePath?: string) {
  const targetPath =
    logFilePath ?? process.env.AUDIT_LOG_FILE?.trim() ?? DEFAULT_AUDIT_LOG_PATH;
  try {
    await mkdir(path.dirname(targetPath), { recursive: true });
    await appendFile(targetPath, `${line}\n`, "utf8");
  } catch {
    // Non-fatal in read-only or ephemeral filesystem environments; stdout/DB still capture the event.
  }
}

export async function recordAuditEvent(
  db: PrismaClient,
  input: {
    projectId?: string;
    userId: string;
    action: AuditAction;
    metadata?: Prisma.InputJsonValue;
    severity?: AuditLogLevel;
    correlationId?: string;
    logFilePath?: string;
  },
) {
  const level = input.severity ?? getAuditSeverity(input.action);
  const correlationId = input.correlationId ?? createCorrelationId();
  const logger = createServerLogger({
    projectId: input.projectId,
    userId: input.userId,
    correlationId,
  });

  const record = await db.auditLog.create({
    data: {
      projectId: input.projectId,
      userId: input.userId,
      action: input.action,
      ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
    },
  });

  const logContext = {
    action: input.action,
    actor: input.userId,
    ...(input.metadata !== undefined ? { details: input.metadata } : {}),
  };

  if (level === "error") logger.error(`AUDIT:${input.action}`, logContext);
  else if (level === "high") logger.high(`AUDIT:${input.action}`, logContext);
  else if (level === "warn") logger.warn(`AUDIT:${input.action}`, logContext);
  else logger.info(`AUDIT:${input.action}`, logContext);

  const fileLine = formatAuditLogLine({
    timestamp: record.createdAt,
    level,
    action: input.action,
    userId: input.userId,
    projectId: input.projectId,
    correlationId,
    metadata: input.metadata,
  });
  await appendAuditLogFile(fileLine, input.logFilePath);

  return record;
}

export async function logSecurityAuditEvent(input: {
  action: string;
  userId?: string | null;
  projectId?: string | null;
  severity?: Extract<AuditLogLevel, "warn" | "high" | "error">;
  reason: string;
  metadata?: Record<string, unknown>;
  correlationId?: string;
  logFilePath?: string;
}) {
  const level = input.severity ?? "high";
  const correlationId = input.correlationId ?? createCorrelationId();
  const logger = createServerLogger({
    projectId: input.projectId ?? undefined,
    userId: input.userId ?? "anonymous",
    correlationId,
  });

  const details = {
    reason: input.reason,
    ...input.metadata,
  };

  if (level === "error") logger.error(`SECURITY:${input.action}`, details);
  else if (level === "warn") logger.warn(`SECURITY:${input.action}`, details);
  else logger.high(`SECURITY:${input.action}`, details);

  const fileLine = formatAuditLogLine({
    level,
    action: input.action,
    userId: input.userId ?? "anonymous",
    projectId: input.projectId,
    correlationId,
    metadata: details,
  });
  await appendAuditLogFile(fileLine, input.logFilePath);
}
