"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Database,
  ExternalLink,
  RefreshCw,
  Server,
  Sparkles,
  Trash2,
} from "lucide-react";
import { UpdateConfirmModal } from "@/components/update-confirm-modal";
import { formatLocalTimestamp } from "@/lib/format";
import { type TranslationKey, useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import {
  clearTelemetryEvents,
  fetchTelemetryEvents,
  type TelemetryEventsResponse,
  type TelemetryStatus,
} from "@/lib/telemetry";
import { useToast } from "@/lib/toast";
import {
  fetchSystemHealth,
  fetchVersionStatus,
  type HealthPayload,
  type VersionCheckPayload,
} from "@/lib/version-status";

type PillStatus =
  | "ok"
  | "degraded"
  | "unavailable"
  | "error"
  | "offline"
  | "loading";

function StatusPill({ status }: { status: PillStatus }) {
  const { t } = useI18n();
  const styles: Record<PillStatus, string> = {
    ok: "bg-[var(--status-success-soft)] text-[var(--status-success)]",
    degraded: "bg-[var(--status-warning-soft)] text-[var(--status-warning)]",
    unavailable: "bg-[var(--status-danger-soft)] text-[var(--status-danger)]",
    error: "bg-[var(--status-danger-soft)] text-[var(--status-danger)]",
    offline: "bg-[var(--status-danger-soft)] text-[var(--status-danger)]",
    loading: "bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]",
  };

  const labelKeys: Record<PillStatus, TranslationKey> = {
    ok: "status.badge.ok",
    degraded: "status.badge.degraded",
    unavailable: "status.badge.unavailable",
    error: "status.badge.error",
    offline: "status.badge.offline",
    loading: "status.badge.loading",
  };

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${styles[status]}`}
    >
      {t(labelKeys[status])}
    </span>
  );
}

function TelemetryStatusBadge({ status }: { status: TelemetryStatus }) {
  const { t } = useI18n();
  const styles: Record<TelemetryStatus, string> = {
    ok: "bg-[var(--status-success-soft)] text-[var(--status-success)]",
    fallback: "bg-[var(--status-warning-soft)] text-[var(--status-warning)]",
    error: "bg-[var(--status-danger-soft)] text-[var(--status-danger)]",
  };
  const labels: Record<TelemetryStatus, TranslationKey> = {
    ok: "telemetry.status.ok",
    fallback: "telemetry.status.fallback",
    error: "telemetry.status.error",
  };
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${styles[status]}`}
    >
      {t(labels[status])}
    </span>
  );
}

export function StatusDashboard() {
  const { locale, t } = useI18n();
  const { notify } = useToast();
  const { autoCheckUpdates, hydrated } = usePreferences();
  const numberLocale = locale === "pt-BR" ? "pt-BR" : "en-US";

  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);

  const [telemetry, setTelemetry] = useState<TelemetryEventsResponse | null>(
    null,
  );
  const [telemetryLoading, setTelemetryLoading] = useState(true);
  const [telemetryError, setTelemetryError] = useState(false);
  const [clearingTelemetry, setClearingTelemetry] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<20 | 50 | 100>(20);

  const [versionInfo, setVersionInfo] = useState<VersionCheckPayload | null>(
    null,
  );
  const [versionLoading, setVersionLoading] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

  const loadHealth = useCallback(async () => {
    setHealthLoading(true);
    const payload = await fetchSystemHealth();
    if (payload) {
      setHealth(payload);
    } else {
      setHealth({
        status: "unavailable",
        service: "backend",
        version: "unknown",
        timestamp: new Date().toISOString(),
        correlation_id: "unavailable",
        checks: {
          database: { status: "error" },
          pgvector: { status: "error" },
          telemetry: { status: "offline" },
        },
      });
    }
    setHealthLoading(false);
  }, []);

  const loadTelemetry = useCallback(
    async (targetPage = page, targetPageSize = pageSize) => {
      setTelemetryLoading(true);
      setTelemetryError(false);
      const payload = await fetchTelemetryEvents({
        page: targetPage,
        pageSize: targetPageSize,
      });
      if (payload) {
        setTelemetry(payload);
      } else {
        setTelemetryError(true);
      }
      setTelemetryLoading(false);
    },
    [page, pageSize],
  );

  const loadVersion = useCallback(async (refresh = false) => {
    setVersionLoading(true);
    const payload = await fetchVersionStatus(refresh);
    if (payload) {
      setVersionInfo(payload);
    }
    setVersionLoading(false);
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  useEffect(() => {
    void loadTelemetry(page, pageSize);
  }, [loadTelemetry, page, pageSize]);

  async function handleClearTelemetry() {
    setClearingTelemetry(true);
    const result = await clearTelemetryEvents();
    setClearingTelemetry(false);
    if (!result.ok) {
      notify({ variant: "error", titleKey: "telemetry.errClear" });
      return;
    }
    notify({
      variant: "success",
      titleKey: "telemetry.clearedSuccess",
      params: { count: result.deleted },
    });
    setPage(1);
    await Promise.all([loadTelemetry(1, pageSize), loadHealth()]);
  }

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    if (autoCheckUpdates) {
      void loadVersion(false);
    }
  }, [hydrated, autoCheckUpdates, loadVersion]);

  const overallStatus = healthLoading
    ? "loading"
    : (health?.status ?? "unavailable");
  const backendStatus: PillStatus = healthLoading
    ? "loading"
    : health?.status === "unavailable"
      ? "error"
      : "ok";
  const dbStatus: PillStatus = healthLoading
    ? "loading"
    : (health?.checks.database.status ?? "error");
  const pgvectorStatus: PillStatus = healthLoading
    ? "loading"
    : (health?.checks.pgvector.status ?? "error");
  const telemetryStatus: PillStatus = healthLoading
    ? "loading"
    : health?.checks.telemetry?.status === "ok"
      ? "ok"
      : "offline";

  const summary = telemetry?.summary;
  const telemetryEvents = telemetry?.events ?? [];
  const pagination = telemetry?.pagination;
  const totalItems =
    pagination?.total_items ?? summary?.total_calls ?? telemetryEvents.length;
  const currentPage = pagination?.page ?? page;
  const currentPageSize = pagination?.page_size ?? pageSize;
  const totalPages = Math.max(
    1,
    pagination?.total_pages ?? Math.ceil(totalItems / currentPageSize),
  );
  const rangeStart =
    totalItems === 0 || telemetryEvents.length === 0
      ? 0
      : (currentPage - 1) * currentPageSize + 1;
  const rangeEnd =
    rangeStart === 0
      ? 0
      : Math.min(totalItems, rangeStart + telemetryEvents.length - 1);
  const successRatePct =
    summary && summary.total_calls > 0
      ? Math.round((summary.ok_calls / summary.total_calls) * 100)
      : null;

  const versionBadgeStyle = versionLoading
    ? "bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]"
    : versionInfo?.status === "update_available"
      ? "bg-[var(--status-warning-soft)] text-[var(--status-warning)]"
      : versionInfo?.status === "up_to_date"
        ? "bg-[var(--status-success-soft)] text-[var(--status-success)]"
        : versionInfo?.status === "rate_limited"
          ? "bg-[var(--status-warning-soft)] text-[var(--status-warning)]"
          : "bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]";

  const versionBadgeLabel = versionLoading
    ? t("version.status.loading")
    : versionInfo?.status === "update_available"
      ? t("version.status.updateAvailable")
      : versionInfo?.status === "up_to_date"
        ? t("version.status.upToDate")
        : versionInfo?.status === "rate_limited"
          ? t("version.status.rateLimited")
          : versionInfo?.status === "disabled" || !autoCheckUpdates
            ? t("version.status.disabled")
            : t("version.status.offline");

  const installedVersion = versionInfo?.current_version
    ? `v${versionInfo.current_version}`
    : health?.version && health.version !== "unknown"
      ? `v${health.version}`
      : "v0.10.0";

  const hasUpdate = versionInfo?.status === "update_available";

  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
              {t("status.title")}
            </h1>
            <span className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-[var(--text-muted)]">
              {t("status.appVersionBadge", {
                version: installedVersion.replace(/^v/i, ""),
              })}
            </span>
          </div>
          <p className="text-sm text-[var(--text-muted)]">
            {t("status.pageSubtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-right text-xs text-[var(--text-muted)]">
            <span className="block">{t("status.lastChecked")}</span>
            <span className="font-mono font-medium tabular-nums text-[var(--text-primary)]">
              {formatLocalTimestamp(health?.timestamp) ?? "--"}
            </span>
          </div>
          <button
            type="button"
            disabled={healthLoading}
            onClick={() => void loadHealth()}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${healthLoading ? "animate-spin" : ""}`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>
              {healthLoading ? t("common.refreshing") : t("common.refresh")}
            </span>
          </button>
        </div>
      </div>

      {/* Offline / Unavailable Alert Banner */}
      {overallStatus === "unavailable" && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-soft)] p-4 text-sm text-[var(--status-danger)]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <p>
              {t("status.backendDownPrefix")}{" "}
              <code className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-primary)]">
                docker compose logs -f backend
              </code>{" "}
              {t("status.backendDownSuffix")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadHealth()}
            className="rounded-[var(--radius-sm)] border border-[var(--status-danger)]/40 bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--status-danger)] transition-colors duration-150 hover:opacity-90"
          >
            {t("common.retry")}
          </button>
        </div>
      )}

      {/* Main v5 Split Workbench Grid: Local Services Health + Version & Updates */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Local Services Health (2x2 symmetrical grid) */}
        <section
          aria-label={t("status.healthSectionTitle")}
          className="flex flex-col justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 lg:col-span-7"
          style={{ boxShadow: "var(--shadow-sm)" }}
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {t("status.healthSectionTitle")}
              </h2>
              <span className="font-mono text-xs text-[var(--text-muted)]">
                {t("status.correlationId")}{" "}
                <code className="rounded bg-[var(--bg-surface-subtle)] px-1.5 py-0.5 text-[var(--text-primary)]">
                  {health?.correlation_id ?? "--"}
                </code>
              </span>
            </div>

            {healthLoading ? (
              <div
                aria-busy="true"
                aria-label={t("common.loading")}
                className="grid grid-cols-1 gap-3 sm:grid-cols-2"
              >
                {[0, 1, 2, 3].map((slot) => (
                  <div
                    key={slot}
                    className="h-[104px] space-y-2.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <div className="cg-skeleton h-4 w-28" />
                      <div className="cg-skeleton h-5 w-14 rounded-full" />
                    </div>
                    <div className="cg-skeleton h-3.5 w-40" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* CareerGraph Engine */}
                <div className="flex min-h-[104px] flex-col justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Server
                        className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {t("status.backendApi")}
                      </span>
                    </div>
                    <StatusPill status={backendStatus} />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
                    {backendStatus === "ok"
                      ? t("status.backendApiDesc")
                      : t("status.waitingApi")}
                  </p>
                </div>

                {/* Local Storage */}
                <div className="flex min-h-[104px] flex-col justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Database
                        className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {t("status.postgres")}
                      </span>
                    </div>
                    <StatusPill status={dbStatus} />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
                    {dbStatus === "ok"
                      ? t("status.postgresDesc")
                      : health?.checks.database.detail ||
                        t("status.postgresDesc")}
                  </p>
                </div>

                {/* Career Memory Search */}
                <div className="flex min-h-[104px] flex-col justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles
                        className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {t("status.pgvector")}
                      </span>
                    </div>
                    <StatusPill status={pgvectorStatus} />
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
                    {pgvectorStatus === "ok"
                      ? t("status.pgvectorDesc")
                      : health?.checks.pgvector.detail ||
                        t("status.pgvectorDesc")}
                  </p>
                </div>

                {/* AI Activity Monitor */}
                <div className="flex min-h-[104px] flex-col justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Activity
                        className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {t("status.telemetry")}
                      </span>
                    </div>
                    <StatusPill status={telemetryStatus} />
                  </div>
                  <div className="mt-2 flex items-end justify-between gap-2">
                    <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                      {t("status.telemetryDesc")}
                    </p>
                    <a
                      href="#telemetry"
                      className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-semibold text-[var(--accent-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                    >
                      {t("status.viewTelemetry")}
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right: Version & Updates Card (aligned at same top baseline) */}
        <section
          aria-label={t("version.cardTitle")}
          aria-live="polite"
          className="flex flex-col justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 lg:col-span-5"
          style={{ boxShadow: "var(--shadow-sm)" }}
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {t("version.cardTitle")}
              </h2>
              <button
                type="button"
                disabled={versionLoading}
                onClick={() => void loadVersion(true)}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${versionLoading ? "animate-spin" : ""}`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  {versionLoading
                    ? t("version.checking")
                    : t("version.checkNow")}
                </span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3">
              <div className="flex items-center gap-3">
                <div>
                  <span className="block text-[11px] font-medium text-[var(--text-muted)]">
                    {t("version.installed")}
                  </span>
                  <span className="font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">
                    {installedVersion}
                  </span>
                </div>
                {versionInfo?.latest_version &&
                  versionInfo.latest_version !==
                    versionInfo.current_version && (
                    <div className="border-l border-[var(--border-subtle)] pl-3">
                      <span className="block text-[11px] font-medium text-[var(--text-muted)]">
                        {t("version.latest")}
                      </span>
                      <span className="font-mono text-base font-semibold tabular-nums text-[var(--status-warning)]">
                        v{versionInfo.latest_version}
                      </span>
                    </div>
                  )}
              </div>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${versionBadgeStyle}`}
              >
                {versionInfo?.status === "up_to_date" && (
                  <CheckCircle2
                    className="h-3.5 w-3.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                )}
                {versionBadgeLabel}
              </span>
            </div>

            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              {versionInfo?.status === "update_available" &&
              versionInfo.latest_version
                ? t("version.updateAvailableHint", {
                    version: versionInfo.latest_version,
                  })
                : versionInfo?.status === "up_to_date"
                  ? t("version.upToDateHint")
                  : versionInfo?.status === "rate_limited"
                    ? t("version.rateLimitedHint")
                    : versionInfo?.status === "disabled" ||
                        (!versionInfo && !autoCheckUpdates)
                      ? t("version.disabledHint")
                      : t("version.offlineHint")}
            </p>

            <button
              type="button"
              disabled={!hasUpdate}
              onClick={() => setUpdateModalOpen(true)}
              className="inline-flex min-h-[38px] w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-[var(--accent-primary)]"
            >
              <ArrowUpCircle
                className="h-4 w-4 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{t("version.updateAppBtn")}</span>
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-muted)]">
            <span className="font-mono tabular-nums">
              {t("version.checkedAt")}:{" "}
              {formatLocalTimestamp(versionInfo?.checked_at) ?? "--"}
            </span>
            {versionInfo?.release_url && (
              <a
                href={versionInfo.release_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary)] hover:underline"
              >
                {t("version.viewRelease")}
                <ExternalLink
                  className="h-3.5 w-3.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </a>
            )}
          </div>
        </section>
      </div>

      {/* Native AI Execution Telemetry Section */}
      <section
        id="telemetry"
        aria-label={t("telemetry.sectionTitle")}
        className="scroll-mt-20 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
        style={{ boxShadow: "var(--shadow-sm)" }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <Activity
                className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {t("telemetry.sectionTitle")}
              </h2>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {t("telemetry.sectionSubtitle")}
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              {t("telemetry.retentionNotice")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={telemetryLoading || clearingTelemetry}
              onClick={() => void loadTelemetry()}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${telemetryLoading ? "animate-spin" : ""}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                {telemetryLoading ? t("common.refreshing") : t("common.refresh")}
              </span>
            </button>
            <button
              type="button"
              disabled={
                clearingTelemetry ||
                telemetryLoading ||
                telemetryEvents.length === 0
              }
              onClick={() => void handleClearTelemetry()}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--status-danger)] transition-colors duration-150 hover:bg-[var(--status-danger-soft)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Trash2
                className="h-3.5 w-3.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                {clearingTelemetry
                  ? t("telemetry.clearing")
                  : t("telemetry.clearHistory")}
              </span>
            </button>
          </div>
        </div>

        {/* Summary Metric Cards */}
        {telemetryLoading && !telemetry ? (
          <div
            aria-busy="true"
            className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4"
          >
            {[0, 1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="h-[74px] space-y-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
              >
                <div className="cg-skeleton h-3 w-20" />
                <div className="cg-skeleton h-5 w-16" />
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
              <span className="block text-[11px] font-medium text-[var(--text-muted)]">
                {t("telemetry.metric.totalCalls")}
              </span>
              <span className="mt-1 block font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                {(summary?.total_calls ?? 0).toLocaleString(numberLocale)}
              </span>
            </div>
            <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
              <span className="block text-[11px] font-medium text-[var(--text-muted)]">
                {t("telemetry.metric.totalTokens")}
              </span>
              <span className="mt-1 block font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                {(summary?.total_tokens ?? 0).toLocaleString(numberLocale)}
              </span>
            </div>
            <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
              <span className="block text-[11px] font-medium text-[var(--text-muted)]">
                {t("telemetry.metric.avgLatency")}
              </span>
              <span className="mt-1 block font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                {summary && summary.total_calls > 0
                  ? `${Math.round(summary.avg_latency_ms).toLocaleString(numberLocale)} ms`
                  : "--"}
              </span>
            </div>
            <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
              <span className="block text-[11px] font-medium text-[var(--text-muted)]">
                {t("telemetry.metric.successRate")}
              </span>
              <span className="mt-1 block font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                {successRatePct !== null ? `${successRatePct}%` : "--"}
              </span>
            </div>
          </div>
        )}

        {/* Recent Calls Table */}
        <div className="mt-4 overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--border-subtle)]">
          {telemetryLoading && !telemetry ? (
            <div className="divide-y divide-[var(--border-subtle)] p-4">
              {[0, 1, 2].map((row) => (
                <div
                  key={row}
                  className="flex items-center justify-between gap-4 py-3"
                >
                  <div className="cg-skeleton h-4 w-36" />
                  <div className="cg-skeleton h-4 w-24" />
                  <div className="cg-skeleton h-4 w-40" />
                  <div className="cg-skeleton h-4 w-16" />
                </div>
              ))}
            </div>
          ) : telemetryError && !telemetry ? (
            <div className="flex flex-col items-center gap-3 p-8 text-center">
              <p className="text-xs text-[var(--text-muted)]">
                {t("telemetry.errLoad")}
              </p>
              <button
                type="button"
                onClick={() => void loadTelemetry()}
                className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
              >
                {t("common.retry")}
              </button>
            </div>
          ) : telemetryEvents.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {t("telemetry.emptyTitle")}
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-[var(--text-muted)]">
                {t("telemetry.emptyDesc")}
              </p>
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  <th className="px-2.5 py-2.5 lg:px-3">{t("telemetry.col.time")}</th>
                  <th className="px-2.5 py-2.5 lg:px-3">{t("telemetry.col.agent")}</th>
                  <th className="px-2.5 py-2.5 lg:px-3">
                    {t("telemetry.col.providerModel")}
                  </th>
                  <th className="hidden px-3 py-2.5 text-right lg:table-cell">
                    {t("telemetry.col.tokens")}
                  </th>
                  <th className="hidden px-3 py-2.5 text-right lg:table-cell">
                    {t("telemetry.col.latency")}
                  </th>
                  <th className="px-2.5 py-2.5 text-right lg:px-3">
                    {t("telemetry.col.status")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
                {telemetryEvents.map((ev) => (
                  <tr
                    key={ev.id}
                    className="transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                  >
                    <td className="px-2.5 py-2.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)] lg:whitespace-nowrap lg:px-3">
                      {formatLocalTimestamp(ev.created_at) ?? "--"}
                    </td>
                    <td className="px-2.5 py-2.5 lg:px-3">
                      <div className="font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                        {ev.agent_name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {ev.operation}
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 lg:px-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {ev.provider}
                        </span>
                        <span className="break-all font-mono text-[11px] text-[var(--text-muted)]">
                          / {ev.model_name}
                        </span>
                        {ev.used_ollama_fallback && (
                          <span className="rounded bg-[var(--status-warning-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--status-warning)]">
                            {t("telemetry.ollamaBadge")}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] tabular-nums text-[var(--text-primary)] lg:table-cell">
                      {ev.total_tokens !== null
                        ? ev.total_tokens.toLocaleString(numberLocale)
                        : "--"}
                      {ev.input_tokens !== null && ev.output_tokens !== null && (
                        <div className="text-[10px] text-[var(--text-muted)]">
                          {t("telemetry.tokensInOut", {
                            input: ev.input_tokens.toLocaleString(numberLocale),
                            output:
                              ev.output_tokens.toLocaleString(numberLocale),
                          })}
                        </div>
                      )}
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] tabular-nums text-[var(--text-muted)] lg:table-cell">
                      {ev.latency_ms.toLocaleString(numberLocale)} ms
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right lg:px-3">
                      <div className="inline-flex flex-col items-end gap-0.5">
                        <TelemetryStatusBadge status={ev.status} />
                        {ev.error_type && (
                          <span className="font-mono text-[10px] text-[var(--status-danger)]">
                            {ev.error_type}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Controls */}
        {totalItems > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="telemetry-page-size"
                  className="text-[var(--text-muted)]"
                >
                  {t("telemetry.pagination.perPage")}
                </label>
                <select
                  id="telemetry-page-size"
                  value={pageSize}
                  disabled={telemetryLoading}
                  onChange={(e) => {
                    const nextSize = Number(e.target.value) as 20 | 50 | 100;
                    setPageSize(nextSize);
                    setPage(1);
                  }}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-xs tabular-nums text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
                >
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
              <span className="font-mono tabular-nums text-[var(--text-muted)]">
                {t("telemetry.pagination.showing", {
                  start: rangeStart.toLocaleString(numberLocale),
                  end: rangeEnd.toLocaleString(numberLocale),
                  total: totalItems.toLocaleString(numberLocale),
                })}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={telemetryLoading || currentPage <= 1}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {t("telemetry.pagination.prev")}
              </button>
              <span className="font-mono tabular-nums text-[var(--text-muted)]">
                {t("telemetry.pagination.pageOf", {
                  page: currentPage.toLocaleString(numberLocale),
                  total: totalPages.toLocaleString(numberLocale),
                })}
              </span>
              <button
                type="button"
                disabled={telemetryLoading || currentPage >= totalPages}
                onClick={() =>
                  setPage((prev) => Math.min(totalPages, prev + 1))
                }
                className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-canvas)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {t("telemetry.pagination.next")}
              </button>
            </div>
          </div>
        )}
      </section>

      <footer className="mt-4 border-t border-[var(--border-subtle)] pt-5 text-xs text-[var(--text-muted)]">
        {t("common.footerPrivacy")}
      </footer>

      <UpdateConfirmModal
        open={updateModalOpen}
        onClose={() => setUpdateModalOpen(false)}
        updateCommand={versionInfo?.update_command}
      />
    </main>
  );
}
