import { randomUUID } from "node:crypto";

export type LogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR";

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  DEBUG: 10,
  INFO: 20,
  WARN: 30,
  ERROR: 40,
};

const CORRELATION_ID_RE = /^[A-Za-z0-9._-]{1,64}$/;

const SENSITIVE_KEY_RE =
  /(password|secret|token|api_key|apikey|authorization|cookie|dsn|email|phone|cv_text|raw_text)/i;

const SECRET_VALUE_PATTERNS: RegExp[] = [
  /Bearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /AIza[0-9A-Za-z_-]{16,}/g,
  /sk-[A-Za-z0-9_-]{16,}/g,
  /ghp_[A-Za-z0-9]{16,}/g,
];

function getConfiguredLevel(): LogLevel {
  const raw = (process.env.LOG_LEVEL ?? "INFO").toUpperCase();
  if (raw in LEVEL_PRIORITY) {
    return raw as LogLevel;
  }
  return "INFO";
}

export function resolveCorrelationId(candidate?: string | null): string {
  if (candidate && CORRELATION_ID_RE.test(candidate)) {
    return candidate;
  }
  return randomUUID();
}

function redactString(value: string): string {
  let sanitized = value;
  for (const pattern of SECRET_VALUE_PATTERNS) {
    sanitized = sanitized.replace(pattern, "[REDACTED]");
  }
  return sanitized;
}

function sanitizeValue(value: unknown): unknown {
  if (typeof value === "string") {
    return redactString(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }
  if (value !== null && typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(key)) {
        clean[key] = "[REDACTED]";
      } else {
        clean[key] = sanitizeValue(entry);
      }
    }
    return clean;
  }
  return value;
}

export function logEvent(
  level: LogLevel,
  event: string,
  correlationId: string,
  extra?: Record<string, unknown>,
): void {
  if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[getConfiguredLevel()]) {
    return;
  }

  const record: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    service: "frontend",
    event,
    correlation_id: resolveCorrelationId(correlationId),
  };

  if (extra) {
    const sanitizedExtra = sanitizeValue(extra) as Record<string, unknown>;
    for (const [key, value] of Object.entries(sanitizedExtra)) {
      if (!(key in record)) {
        record[key] = value;
      }
    }
  }

  const line = `${JSON.stringify(record)}\n`;
  if (level === "ERROR" || level === "WARN") {
    process.stderr.write(line);
  } else {
    process.stdout.write(line);
  }
}
