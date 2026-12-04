import { randomUUID } from "node:crypto";

export type LogLevel = "debug" | "info" | "warn" | "high" | "error";
type LogContext = Record<string, unknown> & {
  projectId?: string;
  jobId?: string;
  correlationId?: string;
  userId?: string;
};

const levelPriority: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  high: 35,
  error: 40,
};

const sensitiveKeyPattern =
  /(authorization|cookie|token|secret|password|credential|api.?key|private.?key)/i;
const prohibitedContentPattern =
  /(source|question|prompt|content|body|patch|diff|sourceCode|repository)/i;

export function createCorrelationId() {
  return randomUUID();
}

function redactMessage(message: string) {
  return message
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [REDACTED]")
    .replace(
      /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
      "[REDACTED]",
    )
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[REDACTED]")
    .replace(/\bsk-or-v1-[A-Za-z0-9_-]{20,}\b/g, "[REDACTED]")
    .replace(
      /([?&](?:key|token|access_token|api_key|password)=)[^&\s]+/gi,
      "$1[REDACTED]",
    )
    .slice(0, 500);
}

export function safeErrorDetails(error: unknown) {
  if (!(error instanceof Error)) {
    return { name: "UnknownError", message: "Operation failed" };
  }
  const withStatus = error as Error & { status?: unknown; code?: unknown };
  return {
    name: error.name || "Error",
    message: redactMessage(error.message),
    ...(typeof withStatus.status === "number"
      ? { status: withStatus.status }
      : {}),
    ...(typeof withStatus.code === "string" ? { code: withStatus.code } : {}),
  };
}

function redact(value: unknown, key?: string): unknown {
  if (
    key &&
    (sensitiveKeyPattern.test(key) || prohibitedContentPattern.test(key))
  ) {
    return "[REDACTED]";
  }
  if (value instanceof Error) return safeErrorDetails(value);
  if (Array.isArray(value))
    return value.slice(0, 20).map((item) => redact(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([childKey, childValue]) => [
        childKey,
        redact(childValue, childKey),
      ]),
    );
  }
  if (typeof value === "string")
    return value.length > 500 ? `${value.slice(0, 497)}...` : value;
  return value;
}

export function redactLogContext(value: unknown, key?: string): unknown {
  return redact(value, key);
}

export function formatServerLogLine(
  level: LogLevel,
  event: string,
  context: LogContext = {},
) {
  const timestamp = new Date().toISOString();
  const redacted = redact(context) as Record<string, unknown>;
  const payload = {
    correlationId: context.correlationId ?? createCorrelationId(),
    ...redacted,
  };
  return `${timestamp} [${level.toUpperCase()}] [${event}] ${JSON.stringify(payload)}`;
}

export function createServerLogger(bindings: LogContext = {}) {
  const configuredLevel = process.env.LOG_LEVEL?.toLowerCase() as
    | LogLevel
    | undefined;
  const threshold =
    configuredLevel && levelPriority[configuredLevel]
      ? levelPriority[configuredLevel]
      : levelPriority.info;

  function write(level: LogLevel, event: string, context: LogContext = {}) {
    if (levelPriority[level] < threshold) return;
    const line = formatServerLogLine(level, event, {
      ...bindings,
      ...context,
      correlationId:
        context.correlationId ??
        bindings.correlationId ??
        createCorrelationId(),
    });
    if (level === "error" || level === "high") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.log(line);
  }

  return {
    debug: (event: string, context?: LogContext) =>
      write("debug", event, context),
    info: (event: string, context?: LogContext) =>
      write("info", event, context),
    warn: (event: string, context?: LogContext) =>
      write("warn", event, context),
    high: (event: string, context?: LogContext) =>
      write("high", event, context),
    error: (event: string, context?: LogContext) =>
      write("error", event, context),
    startTimer: () => {
      const start = process.hrtime.bigint();
      return () => Number(process.hrtime.bigint() - start) / 1_000_000;
    },
  };
}
