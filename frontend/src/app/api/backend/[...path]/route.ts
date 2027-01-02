import { NextRequest, NextResponse } from "next/server";
import { logEvent, resolveCorrelationId } from "@/lib/logger";

export const dynamic = "force-dynamic";

const DEFAULT_BACKEND_URL = "http://backend:8000";
const REQUEST_TIMEOUT_MS = 240_000;

const ALLOWED_PREFIXES = [
  "api/v1/health",
  "api/v1/vault",
  "api/v1/llm",
  "api/v1/onboarding",
  "api/v1/rag",
  "api/v1/jobs",
  "api/v1/tailor",
  "api/v1/batches",
  "api/v1/tracker",
  "api/v1/telemetry",
  "api/v1/chat",
  "api/v1/coach",
  "api/v1/system",
] as const;
const SAFE_SEGMENT_RE = /^[A-Za-z0-9._-]+$/;
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const ALLOWED_LOCAL_ORIGINS = new Set([
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:3001",
  "http://127.0.0.1:3001",
]);

function getDynamicLocalOrigins(): Set<string> {
  const origins = new Set<string>();
  const rawPort = (process.env.FRONTEND_PORT ?? "").trim();
  if (/^\d{1,5}$/.test(rawPort)) {
    const port = Number.parseInt(rawPort, 10);
    if (port >= 1 && port <= 65535) {
      origins.add(`http://localhost:${port}`);
      origins.add(`http://127.0.0.1:${port}`);
    }
  }
  return origins;
}

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) {
    return true;
  }
  const normalized = origin.trim().replace(/\/+$/, "").toLowerCase();
  if (ALLOWED_LOCAL_ORIGINS.has(normalized) || getDynamicLocalOrigins().has(normalized)) {
    return true;
  }
  return (
    normalized.startsWith("chrome-extension://") ||
    normalized.startsWith("moz-extension://")
  );
}

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

function isAllowedPath(segments: string[]): string | null {
  if (segments.length === 0) {
    return null;
  }

  for (const segment of segments) {
    if (
      !segment ||
      segment === "." ||
      segment === ".." ||
      segment.includes("..") ||
      !SAFE_SEGMENT_RE.test(segment)
    ) {
      return null;
    }
  }

  const joined = segments.join("/");
  const allowed = ALLOWED_PREFIXES.some(
    (prefix) => joined === prefix || joined.startsWith(`${prefix}/`),
  );

  return allowed ? joined : null;
}

async function proxyRequest(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  const correlationId = resolveCorrelationId(request.headers.get("x-correlation-id"));

  if (
    MUTATING_METHODS.has(request.method.toUpperCase()) &&
    !isAllowedOrigin(request.headers.get("origin"))
  ) {
    logEvent("WARN", "backend_proxy.origin_blocked", correlationId, {
      method: request.method,
      reason: "forbidden_origin",
    });

    return NextResponse.json(
      {
        error: "forbidden_origin",
        message: "Cross-origin mutating requests are not allowed.",
      },
      {
        status: 403,
        headers: {
          "X-Correlation-ID": correlationId,
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const { path } = await context.params;
  const joinedPath = isAllowedPath(path ?? []);

  if (!joinedPath) {
    logEvent("WARN", "backend_proxy.request.failed", correlationId, {
      method: request.method,
      reason: "path_not_allowed",
    });

    return NextResponse.json(
      {
        error: "forbidden_path",
        message: "Requested backend path is not allowed.",
      },
      {
        status: 403,
        headers: {
          "X-Correlation-ID": correlationId,
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const backendBaseUrl = (
    process.env.BACKEND_INTERNAL_URL || DEFAULT_BACKEND_URL
  ).replace(/\/$/, "");
  const query = request.nextUrl.search;
  const targetUrl = `${backendBaseUrl}/${joinedPath}${query}`;

  const isSseRequest =
    Boolean(
      request.headers.get("accept")?.toLowerCase().includes("text/event-stream"),
    ) ||
    (joinedPath.startsWith("api/v1/batches/") && joinedPath.endsWith("/events"));

  const controller = isSseRequest ? null : new AbortController();
  const timer = controller
    ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    : null;

  try {
    const headers: Record<string, string> = {
      Accept:
        request.headers.get("accept") ||
        (isSseRequest ? "text/event-stream" : "application/json"),
      "X-Correlation-ID": correlationId,
    };

    let body: BodyInit | undefined;
    if (request.method !== "GET" && request.method !== "HEAD") {
      const contentType = request.headers.get("content-type") || "";
      if (contentType.toLowerCase().startsWith("multipart/form-data")) {
        const buffer = await request.arrayBuffer();
        if (buffer.byteLength > 0) {
          body = buffer;
          headers["Content-Type"] = contentType;
        }
      } else {
        const rawBody = await request.text();
        if (rawBody.length > 0) {
          body = rawBody;
          headers["Content-Type"] = contentType || "application/json";
        }
      }
    }

    const upstream = await fetch(targetUrl, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      signal: isSseRequest ? request.signal : controller?.signal,
    });

    const upstreamCorrelationId = resolveCorrelationId(
      upstream.headers.get("x-correlation-id") ?? correlationId,
    );

    logEvent("INFO", "backend_proxy.request.ok", upstreamCorrelationId, {
      method: request.method,
      path: joinedPath,
      upstream_status: upstream.status,
    });

    if (upstream.status === 204) {
      return new NextResponse(null, {
        status: 204,
        headers: {
          "X-Correlation-ID": upstreamCorrelationId,
          "Cache-Control": "no-store",
        },
      });
    }

    const upstreamContentType = (
      upstream.headers.get("content-type") || ""
    ).toLowerCase();

    if (upstreamContentType.includes("text/event-stream")) {
      return new Response(upstream.body, {
        status: upstream.status,
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "X-Accel-Buffering": "no",
          "X-Correlation-ID": upstreamCorrelationId,
        },
      });
    }
    const upstreamDisposition = (
      upstream.headers.get("content-disposition") || ""
    ).toLowerCase();
    const isFileDownload =
      upstreamDisposition.includes("attachment") ||
      upstreamContentType.startsWith("application/pdf") ||
      upstreamContentType.startsWith(
        "application/vnd.openxmlformats-officedocument",
      ) ||
      upstreamContentType.startsWith("text/markdown") ||
      upstreamContentType.startsWith("application/zip") ||
      upstreamContentType.startsWith("text/plain");

    if (isFileDownload) {
      const buffer = await upstream.arrayBuffer();
      const responseHeaders = new Headers({
        "X-Correlation-ID": upstreamCorrelationId,
        "Cache-Control": "no-store",
        "X-Content-Type-Options":
          upstream.headers.get("x-content-type-options") || "nosniff",
      });
      const rawContentType = upstream.headers.get("content-type");
      if (rawContentType) {
        responseHeaders.set("Content-Type", rawContentType);
      }
      const rawDisposition = upstream.headers.get("content-disposition");
      if (rawDisposition) {
        responseHeaders.set("Content-Disposition", rawDisposition);
      }

      return new NextResponse(buffer, {
        status: upstream.status,
        headers: responseHeaders,
      });
    }

    const text = await upstream.text();
    let payload: unknown = null;
    if (text.length > 0) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = { message: text };
      }
    }

    return NextResponse.json(payload, {
      status: upstream.status,
      headers: {
        "X-Correlation-ID": upstreamCorrelationId,
        "Cache-Control": "no-store",
      },
    });
  } catch (error: unknown) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    const isTimeout = isAbort && !isSseRequest;

    logEvent("ERROR", "backend_proxy.request.failed", correlationId, {
      method: request.method,
      path: joinedPath,
      reason: isTimeout
        ? "timeout"
        : isAbort
          ? "client_disconnected"
          : "backend_unreachable",
    });

    return NextResponse.json(
      {
        error: isTimeout
          ? "backend_timeout"
          : isAbort
            ? "client_disconnected"
            : "backend_unreachable",
        message: isTimeout
          ? "Backend request timed out. Try again or check provider connectivity."
          : isAbort
            ? "Client closed the stream connection."
            : "Backend API is unreachable. Check that the backend container is running.",
      },
      {
        status: isTimeout ? 504 : isAbort ? 499 : 503,
        headers: {
          "X-Correlation-ID": correlationId,
          "Cache-Control": "no-store",
        },
      },
    );
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export async function GET(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  return proxyRequest(request, context);
}

export async function POST(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  return proxyRequest(request, context);
}

export async function PUT(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  return proxyRequest(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  return proxyRequest(request, context);
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  return proxyRequest(request, context);
}
