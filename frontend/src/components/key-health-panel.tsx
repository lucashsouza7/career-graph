"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Activity, RefreshCw, RotateCcw } from "lucide-react";
import { formatLocalTimestamp } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useToast } from "@/lib/toast";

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

interface TelemetryStatus {
  status: string;
  total_events?: number;
}

interface PoolHealthResponse {
  summary: PoolHealthSummary;
  entries: PoolHealthEntry[];
  telemetry?: TelemetryStatus;
}

interface KeyTestResult {
  ok: boolean;
  provider: string;
  model_name: string;
  status: string;
  message: string;
}

const PROVIDER_LABELS: Record<string, string> = {
  gemini: "Google Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic Claude",
  github_models: "GitHub Models",
  azure_openai: "Azure OpenAI",
  ollama: "Ollama",
};

async function apiRequest<T>(
  path: string,
  options?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T | null }> {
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
      return { ok: true, status: 204, data: null };
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    if (!response.ok) {
      return { ok: false, status: response.status, data: null };
    }

    return { ok: true, status: response.status, data: payload as T };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

function StatusBadge({
  status,
  enabled,
}: {
  status: PoolHealthStatus;
  enabled: boolean;
}) {
  const { t } = useI18n();

  const styleByStatus: Record<
    PoolHealthStatus,
    { bg: string; fg: string; border: string }
  > = {
    ACTIVE: {
      bg: "var(--status-success-soft)",
      fg: "var(--status-success)",
      border: "var(--status-success)",
    },
    COOLDOWN_RATE_LIMIT: {
      bg: "var(--status-warning-soft)",
      fg: "var(--status-warning)",
      border: "var(--status-warning)",
    },
    EXHAUSTED_QUOTA: {
      bg: "var(--status-warning-soft)",
      fg: "var(--status-warning)",
      border: "var(--status-warning)",
    },
    INVALID_KEY: {
      bg: "var(--status-danger-soft)",
      fg: "var(--status-danger)",
      border: "var(--status-danger)",
    },
    UNTESTED: {
      bg: "var(--bg-surface-subtle)",
      fg: "var(--text-muted)",
      border: "var(--border-subtle)",
    },
  };

  const palette = styleByStatus[status];

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span
        className="inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold"
        style={{
          backgroundColor: palette.bg,
          color: palette.fg,
          borderColor: palette.border,
        }}
      >
        {status}
      </span>
      {!enabled && (
        <span className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
          {t("common.disabled")}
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
  const { t } = useI18n();
  const { notify } = useToast();
  const [providerFilter, setProviderFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [data, setData] = useState<PoolHealthResponse | null>(null);
  const [busyBulk, setBusyBulk] = useState(false);
  const [busyRowKey, setBusyRowKey] = useState<string | null>(null);

  const providerOptions: ReadonlyArray<{ id: string; label: string }> = [
    { id: "", label: t("keyHealth.allProviders") },
    { id: "gemini", label: "Google Gemini" },
    { id: "openai", label: "OpenAI" },
    { id: "anthropic", label: "Anthropic Claude" },
    { id: "github_models", label: "GitHub Models" },
    { id: "azure_openai", label: "Azure OpenAI" },
  ];

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    const qs = providerFilter
      ? `?provider=${encodeURIComponent(providerFilter)}`
      : "";
    const res = await apiRequest<PoolHealthResponse>(
      `api/v1/llm/pool/health${qs}`,
    );
    setLoading(false);

    if (!res.ok || !res.data) {
      setLoadFailed(true);
      notify({
        variant: "error",
        titleKey:
          res.status === 0 ? "common.backendUnreachable" : "keyHealth.errLoad",
      });
      return;
    }

    setData(res.data);
  }, [providerFilter, notify]);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth, refreshSignal]);

  async function handleResetPool(includeInvalid: boolean) {
    setBusyBulk(true);
    const body: Record<string, unknown> = { include_invalid: includeInvalid };
    if (providerFilter) {
      body.provider = providerFilter;
    }
    const res = await apiRequest<{ reset_count: number }>(
      "api/v1/llm/pool/reset",
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    );
    setBusyBulk(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "keyHealth.errResetPool",
      });
      return;
    }

    await loadHealth();
    onHealthChanged?.();
    notify({
      variant: "success",
      titleKey: "keyHealth.resetPoolSuccess",
      params: { count: res.data.reset_count },
    });
  }

  async function handleTestEntry(entry: PoolHealthEntry) {
    const rowId = `${entry.key_id}:${entry.model_name}`;
    setBusyRowKey(rowId);
    const res = await apiRequest<KeyTestResult>(
      `api/v1/llm/keys/${entry.key_id}/test`,
      {
        method: "POST",
        body: JSON.stringify({ model_name: entry.model_name }),
      },
    );
    setBusyRowKey(null);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "keyHealth.errTestEntry",
        params: { key: entry.masked_key, model: entry.model_name },
      });
      return;
    }

    await loadHealth();
    onHealthChanged?.();
    if (res.data.ok) {
      notify({
        variant: "success",
        titleKey: "keyHealth.testEntrySuccess",
        params: { key: entry.masked_key, model: res.data.model_name },
      });
    } else {
      notify({
        variant: "error",
        titleKey: "keyHealth.errTestEntry",
        params: { key: entry.masked_key, model: res.data.model_name },
      });
    }
  }

  async function handleResetEntry(entry: PoolHealthEntry) {
    const rowId = `${entry.key_id}:${entry.model_name}`;
    setBusyRowKey(rowId);
    const res = await apiRequest<{ reset: boolean }>(
      "api/v1/llm/pool/reset-entry",
      {
        method: "POST",
        body: JSON.stringify({
          key_id: entry.key_id,
          model_name: entry.model_name,
          include_invalid: true,
        }),
      },
    );
    setBusyRowKey(null);

    if (!res.ok) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "keyHealth.errResetEntry",
        params: { key: entry.masked_key, model: entry.model_name },
      });
      return;
    }

    await loadHealth();
    onHealthChanged?.();
    notify({
      variant: "success",
      titleKey: "keyHealth.resetEntrySuccess",
      params: { key: entry.masked_key, model: entry.model_name },
    });
  }

  const summary = data?.summary;
  const entries = data?.entries ?? [];
  const telemetry = data?.telemetry;
  const telemetryOnline = telemetry?.status === "ok";
  const telemetryCount = telemetry?.total_events ?? 0;
  const telemetryStatusLabel =
    loading && !data
      ? t("common.checking")
      : telemetryOnline
        ? t("keyHealth.online")
        : t("keyHealth.unreachable");

  return (
    <section
      aria-label={t("keyHealth.sectionAria")}
      className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
    >
      {/* Header + Native AI Telemetry Status */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
            {t("keyHealth.title")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {t("keyHealth.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
            style={
              telemetryOnline
                ? {
                    backgroundColor: "var(--status-success-soft)",
                    color: "var(--status-success)",
                  }
                : {
                    backgroundColor: "var(--status-warning-soft)",
                    color: "var(--status-warning)",
                  }
            }
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: telemetryOnline
                  ? "var(--status-success)"
                  : "var(--status-warning)",
              }}
            />
            <span>
              {t("keyHealth.telemetryStatus", { status: telemetryStatusLabel })}
            </span>
            {telemetryOnline && (
              <span className="font-mono text-[11px] tabular-nums opacity-85">
                ({t("keyHealth.telemetryCalls", { count: telemetryCount })})
              </span>
            )}
          </span>
          <Link
            href="/status#telemetry"
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <Activity
              className="h-3.5 w-3.5 text-[var(--accent-primary)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{t("keyHealth.openTelemetry")}</span>
          </Link>
        </div>
      </div>

      {/* Summary KPI Pills */}
      {summary ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
            {t("keyHealth.totalKeys", { count: summary.total_keys })}
          </span>
          <span
            className="rounded-full px-2.5 py-1 font-mono text-xs font-semibold tabular-nums"
            style={{
              backgroundColor: "var(--status-success-soft)",
              color: "var(--status-success)",
            }}
          >
            {t("keyHealth.active", { count: summary.active_entries })}
          </span>
          <span
            className="rounded-full px-2.5 py-1 font-mono text-xs font-semibold tabular-nums"
            style={{
              backgroundColor: "var(--status-warning-soft)",
              color: "var(--status-warning)",
            }}
          >
            {t("keyHealth.cooldown", { count: summary.cooldown_entries })}
          </span>
          <span
            className="rounded-full px-2.5 py-1 font-mono text-xs font-semibold tabular-nums"
            style={{
              backgroundColor: "var(--status-warning-soft)",
              color: "var(--status-warning)",
            }}
          >
            {t("keyHealth.exhausted", { count: summary.exhausted_entries })}
          </span>
          <span
            className="rounded-full px-2.5 py-1 font-mono text-xs font-semibold tabular-nums"
            style={{
              backgroundColor: "var(--status-danger-soft)",
              color: "var(--status-danger)",
            }}
          >
            {t("keyHealth.invalid", { count: summary.invalid_entries })}
          </span>
          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 font-mono text-xs font-medium tabular-nums text-[var(--text-muted)]">
            {t("keyHealth.untested", { count: summary.untested_entries })}
          </span>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2" aria-hidden="true">
          {[1, 2, 3, 4].map((slot) => (
            <div
              key={slot}
              className="h-6 w-24 rounded-full bg-[var(--bg-surface-subtle)]"
            />
          ))}
        </div>
      )}

      {/* Toolbar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <select
          aria-label={t("keyHealth.filterProviderAria")}
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value)}
          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          {providerOptions.map((option) => (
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
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>
              {loading ? t("common.refreshing") : t("common.refresh")}
            </span>
          </button>
          <button
            type="button"
            onClick={() => void handleResetPool(false)}
            disabled={busyBulk || loading}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-semibold transition-colors duration-150 disabled:opacity-50"
            style={{
              backgroundColor: "var(--status-warning-soft)",
              borderColor: "var(--status-warning)",
              color: "var(--status-warning)",
            }}
          >
            <RotateCcw
              className="h-3.5 w-3.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{t("keyHealth.resetCooldowns")}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleResetPool(true)}
            disabled={busyBulk || loading}
            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] disabled:opacity-50"
          >
            {t("keyHealth.resetAll")}
          </button>
        </div>
      </div>

      {/* Responsive Table */}
      <div className="mt-4 overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--border-subtle)]">
        {loading && !data ? (
          <div className="divide-y divide-[var(--border-subtle)] p-4">
            {[1, 2, 3].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-4 py-3"
              >
                <div className="h-4 w-28 rounded bg-[var(--bg-surface-subtle)]" />
                <div className="h-4 w-36 rounded bg-[var(--bg-surface-subtle)]" />
                <div className="h-4 w-24 rounded bg-[var(--bg-surface-subtle)]" />
                <div className="h-6 w-20 rounded bg-[var(--bg-surface-subtle)]" />
              </div>
            ))}
          </div>
        ) : loadFailed && !data ? (
          <div className="flex flex-col items-center gap-3 p-8 text-center">
            <p className="text-xs text-[var(--text-muted)]">
              {t("keyHealth.errLoad")}
            </p>
            <button
              type="button"
              onClick={() => void loadHealth()}
              className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
            >
              {t("common.retry")}
            </button>
          </div>
        ) : entries.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--text-muted)]">
            {t("keyHealth.emptyMatrix")}
          </div>
        ) : (
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                <th className="px-3 py-2.5">{t("keyHealth.col.provider")}</th>
                <th className="px-3 py-2.5">{t("keyHealth.col.key")}</th>
                <th className="px-3 py-2.5">{t("keyHealth.col.model")}</th>
                <th className="px-3 py-2.5">{t("keyHealth.col.status")}</th>
                <th className="px-3 py-2.5">
                  {t("keyHealth.col.cooldownChecked")}
                </th>
                <th className="px-3 py-2.5">{t("keyHealth.col.lastError")}</th>
                <th className="px-3 py-2.5 text-right">
                  {t("keyHealth.col.actions")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {entries.map((entry) => {
                const rowId = `${entry.key_id}:${entry.model_name}`;
                const isRowBusy = busyRowKey === rowId;
                const cooldownTs = formatLocalTimestamp(entry.cooldown_until);
                const checkedTs = formatLocalTimestamp(entry.updated_at);

                return (
                  <tr
                    key={rowId}
                    className="transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                  >
                    <td className="px-3 py-2.5 font-semibold text-[var(--text-primary)]">
                      {PROVIDER_LABELS[entry.provider] ?? entry.provider}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                        {entry.masked_key}
                      </div>
                      <div className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                        #{entry.priority}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--text-primary)]">
                      {entry.model_name}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge
                        status={entry.status}
                        enabled={entry.enabled}
                      />
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                      {cooldownTs ? (
                        <div>
                          <span
                            className="font-sans font-semibold"
                            style={{ color: "var(--status-warning)" }}
                          >
                            {t("keyHealth.untilPrefix")}{" "}
                          </span>
                          {cooldownTs}
                        </div>
                      ) : null}
                      {checkedTs ? (
                        <div>{checkedTs}</div>
                      ) : !cooldownTs ? (
                        <span className="font-sans">
                          {t("keyHealth.notTested")}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
                      {entry.last_error_code ?? "-"}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleTestEntry(entry)}
                          disabled={isRowBusy || busyBulk}
                          className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-soft-text)] transition-colors duration-150 hover:opacity-90 disabled:opacity-50"
                        >
                          {isRowBusy ? "..." : t("keyHealth.test")}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResetEntry(entry)}
                          disabled={isRowBusy || busyBulk}
                          className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)] disabled:opacity-50"
                        >
                          {t("keyHealth.reset")}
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
