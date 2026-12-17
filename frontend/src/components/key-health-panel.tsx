"use client";

import { useCallback, useEffect, useState } from "react";
import { formatLocalTimestamp } from "@/lib/format";

type PoolHealthStatus =
  | "ACTIVE"
  | "COOLDOWN_RATE_LIMIT"
  | "EXHAUSTED_QUOTA"
  | "INVALID_KEY"
  | "UNTESTED";

interface PoolHealthSummary {
  total_keys: number;
  enabled_keys: number;
  active_entries: number;
  cooldown_entries: number;
  exhausted_entries: number;
  invalid_entries: number;
  untested_entries: number;
}

interface PoolHealthEntry {
  key_id: string;
  provider: string;
  label: string;
  masked_key: string;
  priority: number;
  enabled: boolean;
  is_invalid: boolean;
  model_name: string;
  status: PoolHealthStatus;
  cooldown_until: string | null;
  last_error_code: string | null;
  updated_at: string | null;
  has_health_record: boolean;
}

interface PhoenixStatus {
  reachable: boolean;
  ui_url: string;
}

interface PoolHealthResponse {
  summary: PoolHealthSummary;
  entries: PoolHealthEntry[];
  phoenix: PhoenixStatus;
}

interface KeyTestResult {
  ok: boolean;
  provider: string;
  model_name: string;
  status: string;
  message: string;
}

interface FeedbackMessage {
  kind: "success" | "error";
  text: string;
}

const PROVIDER_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: "", label: "All Providers" },
  { id: "gemini", label: "Gemini" },
  { id: "openai", label: "OpenAI" },
  { id: "anthropic", label: "Claude" },
  { id: "github_models", label: "GitHub Models" },
  { id: "azure_openai", label: "Azure OpenAI" },
];

const PROVIDER_LABELS: Record<string, string> = {
  gemini: "Gemini",
  openai: "OpenAI",
  anthropic: "Claude",
  github_models: "GitHub Models",
  azure_openai: "Azure OpenAI",
  ollama: "Ollama",
};

const DEFAULT_PHOENIX_URL =
  process.env.NEXT_PUBLIC_PHOENIX_URL || "http://localhost:6006";

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") {
    return fallback;
  }
  const record = payload as Record<string, unknown>;
  if (typeof record.message === "string" && record.message.trim()) {
    return record.message;
  }
  if (typeof record.detail === "string" && record.detail.trim()) {
    return record.detail;
  }
  if (record.detail && typeof record.detail === "object") {
    if (Array.isArray(record.detail) && record.detail.length > 0) {
      const first = record.detail[0] as Record<string, unknown>;
      if (typeof first?.msg === "string") {
        return first.msg;
      }
    } else {
      const detailRecord = record.detail as Record<string, unknown>;
      if (typeof detailRecord.message === "string" && detailRecord.message.trim()) {
        return detailRecord.message;
      }
    }
  }
  return fallback;
}

async function apiRequest<T>(
  path: string,
  options?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T | null; error: string | null }> {
  try {
    const response = await fetch(`/api/backend/${path}`, {
      ...options,
      headers: {
        ...(options?.body ? { "Content-Type": "application/json" } : {}),
        ...(options?.headers ?? {}),
      },
      cache: "no-store",
    });

    if (response.status === 204) {
      return { ok: true, status: 204, data: null, error: null };
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        data: null,
        error: extractErrorMessage(
          payload,
          `Request failed with status ${response.status}.`,
        ),
      };
    }

    return { ok: true, status: response.status, data: payload as T, error: null };
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: "Could not reach the backend API. Make sure the backend container is running.",
    };
  }
}

function StatusBadge({
  status,
  enabled,
}: {
  status: PoolHealthStatus;
  enabled: boolean;
}) {
  const styles: Record<PoolHealthStatus, string> = {
    ACTIVE: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    COOLDOWN_RATE_LIMIT: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    EXHAUSTED_QUOTA: "border-orange-500/40 bg-orange-500/15 text-orange-300",
    INVALID_KEY: "border-rose-500/40 bg-rose-500/15 text-rose-300",
    UNTESTED: "border-slate-600 bg-slate-800 text-slate-300",
  };

  return (
    <div className="flex flex-wrap items-center gap-1">
      <span
        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${styles[status]}`}
      >
        {status}
      </span>
      {!enabled && (
        <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-400">
          Disabled
        </span>
      )}
    </div>
  );
}

export function KeyHealthPanel({
  refreshSignal = 0,
  onHealthChanged,
}: {
  refreshSignal?: number;
  onHealthChanged?: () => void;
}) {
  const [providerFilter, setProviderFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [data, setData] = useState<PoolHealthResponse | null>(null);
  const [busyBulk, setBusyBulk] = useState(false);
  const [busyRowKey, setBusyRowKey] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    const qs = providerFilter
      ? `?provider=${encodeURIComponent(providerFilter)}`
      : "";
    const res = await apiRequest<PoolHealthResponse>(`api/v1/llm/pool/health${qs}`);
    setLoading(false);

    if (!res.ok || !res.data) {
      setError(res.error ?? "Could not load key health status.");
      return;
    }

    setData(res.data);
  }, [providerFilter]);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth, refreshSignal]);

  async function handleResetPool(includeInvalid: boolean) {
    setFeedback(null);
    setBusyBulk(true);
    const body: Record<string, unknown> = { include_invalid: includeInvalid };
    if (providerFilter) {
      body.provider = providerFilter;
    }
    const res = await apiRequest<{ reset_count: number }>("api/v1/llm/pool/reset", {
      method: "POST",
      body: JSON.stringify(body),
    });
    setBusyBulk(false);

    if (!res.ok || !res.data) {
      setFeedback({
        kind: "error",
        text: res.error ?? "Could not reset key pool entries.",
      });
      return;
    }

    await loadHealth();
    onHealthChanged?.();
    const count = res.data.reset_count;
    setFeedback({
      kind: "success",
      text:
        count === 1
          ? "Reset 1 key health entry back to ACTIVE."
          : `Reset ${count} key health entries back to ACTIVE.`,
    });
  }

  async function handleTestEntry(entry: PoolHealthEntry) {
    const rowId = `${entry.key_id}:${entry.model_name}`;
    setFeedback(null);
    setBusyRowKey(rowId);
    const res = await apiRequest<KeyTestResult>(`api/v1/llm/keys/${entry.key_id}/test`, {
      method: "POST",
      body: JSON.stringify({ model_name: entry.model_name }),
    });
    setBusyRowKey(null);

    if (!res.ok || !res.data) {
      setFeedback({
        kind: "error",
        text: res.error ?? `Test failed for "${entry.label}" (${entry.model_name}).`,
      });
      return;
    }

    await loadHealth();
    onHealthChanged?.();
    setFeedback({
      kind: res.data.ok ? "success" : "error",
      text: `${entry.label} (${res.data.model_name}): ${res.data.message}`,
    });
  }

  async function handleResetEntry(entry: PoolHealthEntry) {
    const rowId = `${entry.key_id}:${entry.model_name}`;
    setFeedback(null);
    setBusyRowKey(rowId);
    const res = await apiRequest<{ reset: boolean }>("api/v1/llm/pool/reset-entry", {
      method: "POST",
      body: JSON.stringify({
        key_id: entry.key_id,
        model_name: entry.model_name,
        include_invalid: true,
      }),
    });
    setBusyRowKey(null);

    if (!res.ok) {
      setFeedback({
        kind: "error",
        text: res.error ?? `Could not reset "${entry.label}" (${entry.model_name}).`,
      });
      return;
    }

    await loadHealth();
    onHealthChanged?.();
    setFeedback({
      kind: "success",
      text: `Reset "${entry.label}" (${entry.model_name}) back to ACTIVE.`,
    });
  }

  const summary = data?.summary;
  const entries = data?.entries ?? [];
  const phoenix = data?.phoenix ?? { reachable: false, ui_url: DEFAULT_PHOENIX_URL };

  return (
    <section
      aria-label="Live Key Health and Observability"
      className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
    >
      {/* Header + Phoenix Reachability */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-medium text-white">
            Live Key Health &amp; Observability
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Per-model failover state across configured keys and local Arize Phoenix
            tracing status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
              phoenix.reachable
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-amber-500/40 bg-amber-500/15 text-amber-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                phoenix.reachable ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            Phoenix: {loading && !data ? "Checking..." : phoenix.reachable ? "Online" : "Unreachable"}
          </span>
          <a
            href={phoenix.ui_url || DEFAULT_PHOENIX_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-100 transition hover:bg-sky-500/25"
          >
            Open Phoenix Traces &rarr;
          </a>
        </div>
      </div>

      {/* Summary KPI Pills */}
      {summary && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200">
            Total Keys: {summary.total_keys}
          </span>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
            Active: {summary.active_entries}
          </span>
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300">
            Cooldown: {summary.cooldown_entries}
          </span>
          <span className="rounded-full border border-orange-500/30 bg-orange-500/10 px-2.5 py-1 text-xs font-medium text-orange-300">
            Exhausted: {summary.exhausted_entries}
          </span>
          <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300">
            Invalid: {summary.invalid_entries}
          </span>
          <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300">
            Untested: {summary.untested_entries}
          </span>
        </div>
      )}

      {/* Toolbar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <select
          aria-label="Filter key health by provider"
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
        >
          {PROVIDER_OPTIONS.map((option) => (
            <option key={option.id || "all"} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadHealth()}
            disabled={loading || busyBulk}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
          >
            {loading ? "Refreshing..." : "Refresh"}
          </button>
          <button
            type="button"
            onClick={() => void handleResetPool(false)}
            disabled={busyBulk || loading}
            className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
          >
            Reset Cooldowns
          </button>
          <button
            type="button"
            onClick={() => void handleResetPool(true)}
            disabled={busyBulk || loading}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-slate-700 disabled:opacity-50"
          >
            Reset All
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`mt-4 rounded-lg border px-3.5 py-2.5 text-xs ${
            feedback.kind === "success"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/30 bg-rose-500/10 text-rose-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Responsive Table */}
      <div className="mt-4 overflow-x-auto rounded-lg border border-slate-800">
        {loading && !data ? (
          <div className="p-6 text-center text-xs text-slate-400">
            Loading key health matrix...
          </div>
        ) : entries.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            No API keys configured for this filter. Add keys in Section 2 below to track
            per-model health.
          </div>
        ) : (
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wide text-slate-400">
                <th className="px-3 py-2.5 font-medium">Provider</th>
                <th className="px-3 py-2.5 font-medium">Key</th>
                <th className="px-3 py-2.5 font-medium">Model</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Cooldown / Checked</th>
                <th className="px-3 py-2.5 font-medium">Last Error</th>
                <th className="px-3 py-2.5 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-slate-950/30">
              {entries.map((entry) => {
                const rowId = `${entry.key_id}:${entry.model_name}`;
                const isRowBusy = busyRowKey === rowId;
                const cooldownTs = formatLocalTimestamp(entry.cooldown_until);
                const checkedTs = formatLocalTimestamp(entry.updated_at);

                return (
                  <tr key={rowId} className="hover:bg-slate-900/50">
                    <td className="px-3 py-2.5 font-medium text-slate-200">
                      {PROVIDER_LABELS[entry.provider] ?? entry.provider}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-100">{entry.label}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {entry.masked_key}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-200">
                      {entry.model_name}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={entry.status} enabled={entry.enabled} />
                    </td>
                    <td className="px-3 py-2.5 text-[11px] text-slate-300">
                      {cooldownTs ? (
                        <div>
                          <span className="text-amber-300">Until: </span>
                          {cooldownTs}
                        </div>
                      ) : null}
                      {checkedTs ? (
                        <div className="text-slate-400">{checkedTs}</div>
                      ) : !cooldownTs ? (
                        <span className="text-slate-500">Not tested</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-400">
                      {entry.last_error_code ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleTestEntry(entry)}
                          disabled={isRowBusy || busyBulk}
                          className="rounded-md border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-50"
                        >
                          {isRowBusy ? "..." : "Test"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResetEntry(entry)}
                          disabled={isRowBusy || busyBulk}
                          className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
                        >
                          Reset
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
