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
} from "lucide-react";
import { UpdateConfirmModal } from "@/components/update-confirm-modal";
import { formatLocalTimestamp } from "@/lib/format";
import { type TranslationKey, useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import {
  fetchSystemHealth,
  fetchVersionStatus,
  type HealthPayload,
  type VersionCheckPayload,
} from "@/lib/version-status";

const PHOENIX_URL =
  process.env.NEXT_PUBLIC_PHOENIX_URL || "http://localhost:6006";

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

export function StatusDashboard() {
  const { t } = useI18n();
  const { autoCheckUpdates, hydrated } = usePreferences();

  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);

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
          database: { status: "error", detail: t("status.healthUnreachable") },
          pgvector: { status: "error", detail: t("status.healthUnreachable") },
          phoenix: { status: "offline", detail: t("status.healthUnreachable") },
        },
      });
    }
    setHealthLoading(false);
  }, [t]);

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
  const phoenixStatus: PillStatus = healthLoading
    ? "loading"
    : health?.checks.phoenix?.status === "ok"
      ? "ok"
      : "offline";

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
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
            {t("status.title")}
          </h1>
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
                {/* Backend API */}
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
                  <p className="mt-2 font-mono text-xs text-[var(--text-muted)]">
                    {health?.version && health.version !== "unknown"
                      ? t("status.version", { version: health.version })
                      : t("status.waitingApi")}
                  </p>
                </div>

                {/* PostgreSQL 16 */}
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
                  <p className="mt-2 text-xs text-[var(--text-muted)]">
                    {health?.checks.database.detail || t("status.postgresDesc")}
                  </p>
                </div>

                {/* pgvector */}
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
                  <p className="mt-2 font-mono text-xs text-[var(--text-muted)]">
                    {health?.checks.pgvector.version
                      ? t("status.pgvectorInstalled", {
                          version: health.checks.pgvector.version,
                        })
                      : health?.checks.pgvector.detail ||
                        t("status.pgvectorDesc")}
                  </p>
                </div>

                {/* Arize Phoenix */}
                <div className="flex min-h-[104px] flex-col justify-between rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Activity
                        className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {t("status.phoenix")}
                      </span>
                    </div>
                    <StatusPill status={phoenixStatus} />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <p className="truncate text-xs text-[var(--text-muted)]">
                      {t("status.phoenixDesc")}
                    </p>
                    <a
                      href={PHOENIX_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-semibold text-[var(--accent-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                    >
                      {t("status.openExternal")}
                      <ExternalLink
                        className="h-3 w-3"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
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
