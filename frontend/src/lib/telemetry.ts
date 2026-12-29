export type TelemetryStatus = "ok" | "error" | "fallback";

export interface TelemetryEvent {
  id: string;
  created_at: string;
  correlation_id: string | null;
  run_id: string | null;
  agent_name: string;
  operation: string;
  provider: string;
  model_name: string;
  status: TelemetryStatus;
  latency_ms: number;
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
  used_ollama_fallback: boolean;
  error_type: string | null;
}

export interface TelemetryProviderSummary {
  provider: string;
  calls: number;
  total_tokens: number;
  avg_latency_ms: number;
}

export interface TelemetrySummary {
  total_calls: number;
  ok_calls: number;
  error_calls: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_tokens: number;
  avg_latency_ms: number;
  by_provider: TelemetryProviderSummary[];
}

export interface TelemetryPagination {
  page: number;
  page_size: number;
  total_items: number;
  total_pages: number;
}

export interface TelemetryEventsResponse {
  summary: TelemetrySummary;
  events: TelemetryEvent[];
  pagination?: TelemetryPagination;
  retention_days?: number;
}

export interface TelemetryQueryOptions {
  limit?: number;
  page?: number;
  pageSize?: number;
  runId?: string;
  agentName?: string;
  status?: TelemetryStatus;
}

export async function fetchTelemetryEvents(
  options: TelemetryQueryOptions = {},
): Promise<TelemetryEventsResponse | null> {
  const params = new URLSearchParams();
  if (typeof options.page === "number") {
    params.set("page", String(options.page));
  }
  if (typeof options.pageSize === "number") {
    params.set("page_size", String(options.pageSize));
  }
  if (typeof options.limit === "number") {
    params.set("limit", String(options.limit));
  }
  if (options.runId) {
    params.set("run_id", options.runId);
  }
  if (options.agentName) {
    params.set("agent_name", options.agentName);
  }
  if (options.status) {
    params.set("status", options.status);
  }

  const qs = params.toString();
  const url = qs
    ? `/api/backend/api/v1/telemetry/events?${qs}`
    : "/api/backend/api/v1/telemetry/events";

  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as TelemetryEventsResponse;
  } catch {
    return null;
  }
}

export async function clearTelemetryEvents(): Promise<{
  ok: boolean;
  deleted: number;
}> {
  try {
    const response = await fetch("/api/backend/api/v1/telemetry/events", {
      method: "DELETE",
      cache: "no-store",
    });
    if (!response.ok) {
      return { ok: false, deleted: 0 };
    }
    const payload = (await response.json().catch(() => null)) as {
      deleted?: number;
    } | null;
    return { ok: true, deleted: payload?.deleted ?? 0 };
  } catch {
    return { ok: false, deleted: 0 };
  }
}
