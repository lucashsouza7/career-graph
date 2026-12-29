import { NextRequest, NextResponse } from "next/server";
import { logEvent, resolveCorrelationId } from "@/lib/logger";

export const dynamic = "force-dynamic";

const DEFAULT_BACKEND_URL = "http://backend:8000";
const REQUEST_TIMEOUT_MS = 5000;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const correlationId = resolveCorrelationId(request.headers.get("x-correlation-id"));
  const backendBaseUrl = (process.env.BACKEND_INTERNAL_URL || DEFAULT_BACKEND_URL).replace(/\/$/, "");
  const targetUrl = `${backendBaseUrl}/api/v1/health/ready`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const upstream = await fetch(targetUrl, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "X-Correlation-ID": correlationId,
      },
      cache: "no-store",
      signal: controller.signal,
    });

    const upstreamCorrelationId = resolveCorrelationId(
      upstream.headers.get("x-correlation-id") ?? correlationId,
    );
    const payload = await upstream.json();

    logEvent("INFO", "health_proxy.request.ok", upstreamCorrelationId, {
      upstream_status: upstream.status,
    });

    return NextResponse.json(payload, {
      status: upstream.status,
      headers: {
        "X-Correlation-ID": upstreamCorrelationId,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    logEvent("ERROR", "health_proxy.request.failed", correlationId, {
      reason: "backend_unreachable",
    });

    return NextResponse.json(
      {
        status: "unavailable",
        service: "backend",
        version: "unknown",
        timestamp: new Date().toISOString(),
        correlation_id: correlationId,
        checks: {
          database: {
            status: "error",
            detail: "Backend API is unreachable",
          },
          pgvector: {
            status: "error",
            detail: "Backend API is unreachable",
          },
          phoenix: {
            status: "offline",
            detail: "Backend API is unreachable",
          },
        },
      },
      {
        status: 503,
        headers: {
          "X-Correlation-ID": correlationId,
          "Cache-Control": "no-store",
        },
      },
    );
  } finally {
    clearTimeout(timer);
  }
}
