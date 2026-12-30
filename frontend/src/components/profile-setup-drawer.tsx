"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpCircle,
  HardDriveDownload,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import { HardResetModal } from "@/components/hard-reset-modal";
import { UpdateConfirmModal } from "@/components/update-confirm-modal";
import { WorkspaceBackupModal } from "@/components/workspace-backup-modal";
import { formatLocalTimestamp } from "@/lib/format";
import { type Locale, useI18n } from "@/lib/i18n";
import {
  type DefaultCvLanguageMode,
  type DefaultTailoringLevel,
  usePreferences,
} from "@/lib/preferences";
import { useTheme } from "@/lib/theme";
import type { HealthPayload, VersionCheckPayload } from "@/lib/version-status";

interface ProfileSetupDrawerProps {
  open: boolean;
  onClose: () => void;
  health: HealthPayload | null;
  versionInfo: VersionCheckPayload | null;
  versionLoading: boolean;
  onCheckVersionNow: () => Promise<void>;
}

const TAILORING_OPTIONS: ReadonlyArray<{
  value: DefaultTailoringLevel;
  labelKey:
    | "common.level.conservative"
    | "common.level.balanced"
    | "common.level.aggressive";
}> = [
  { value: "conservative", labelKey: "common.level.conservative" },
  { value: "balanced", labelKey: "common.level.balanced" },
  { value: "aggressive", labelKey: "common.level.aggressive" },
];

const CV_LANG_OPTIONS: ReadonlyArray<{
  value: DefaultCvLanguageMode;
  labelKey: "drawer.cvLanguageAuto" | "common.lang.en" | "common.lang.pt";
}> = [
  { value: "auto", labelKey: "drawer.cvLanguageAuto" },
  { value: "en", labelKey: "common.lang.en" },
  { value: "pt-BR", labelKey: "common.lang.pt" },
];

const UI_LOCALE_OPTIONS: ReadonlyArray<{ value: Locale; label: string }> = [
  { value: "en", label: "EN" },
  { value: "pt-BR", label: "PT-BR" },
];

export function ProfileSetupDrawer({
  open,
  onClose,
  health,
  versionInfo,
  versionLoading,
  onCheckVersionNow,
}: ProfileSetupDrawerProps) {
  const { locale, setLocale, t } = useI18n();
  const { resolvedTheme, setTheme } = useTheme();
  const {
    defaultTailoringLevel,
    defaultCvLanguageMode,
    autoCheckUpdates,
    setDefaultTailoringLevel,
    setDefaultCvLanguageMode,
    setAutoCheckUpdates,
  } = usePreferences();

  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const anyChildModalOpen = updateModalOpen || backupModalOpen || resetModalOpen;

  useEffect(() => {
    if (!open) {
      setUpdateModalOpen(false);
      setBackupModalOpen(false);
      setResetModalOpen(false);
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !anyChildModalOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, anyChildModalOpen, onClose]);

  if (!open) {
    return null;
  }

  const hasUpdate = versionInfo?.status === "update_available";
  const versionStatus = versionInfo?.status;
  const versionBadgeStyle = versionLoading
    ? "bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]"
    : versionStatus === "update_available"
      ? "bg-[var(--status-warning-soft)] text-[var(--status-warning)]"
      : versionStatus === "up_to_date"
        ? "bg-[var(--status-success-soft)] text-[var(--status-success)]"
        : versionStatus === "rate_limited"
          ? "bg-[var(--status-warning-soft)] text-[var(--status-warning)]"
          : "bg-[var(--bg-surface-subtle)] text-[var(--text-muted)]";

  const versionBadgeLabel = versionLoading
    ? t("version.status.loading")
    : versionStatus === "update_available"
      ? t("version.status.updateAvailable")
      : versionStatus === "up_to_date"
        ? t("version.status.upToDate")
        : versionStatus === "rate_limited"
          ? t("version.status.rateLimited")
          : versionStatus === "disabled" || !autoCheckUpdates
            ? t("version.status.disabled")
            : t("version.status.offline");

  const installedVersion = versionInfo?.current_version
    ? `v${versionInfo.current_version}`
    : health?.version && health.version !== "unknown"
      ? `v${health.version}`
      : "v0.10.0";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-drawer-title"
    >
      <button
        type="button"
        aria-label={t("common.close")}
        onClick={onClose}
        className="fixed inset-0 bg-black/45 transition-opacity duration-200"
      />

      <aside
        className="relative z-10 flex h-full w-full max-w-[400px] flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
        style={{ boxShadow: "var(--shadow-md)" }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="min-w-0">
            <h2
              id="profile-drawer-title"
              className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)]"
            >
              {t("drawer.title")}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {t("drawer.subtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {/* 1. Default Rules */}
          <section aria-label={t("drawer.defaultRulesTitle")} className="space-y-4">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              {t("drawer.defaultRulesTitle")}
            </h3>

            {/* Default Tailoring Level */}
            <div>
              <span className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]">
                {t("drawer.tailoringLevelLabel")}
              </span>
              <div
                role="group"
                aria-label={t("drawer.tailoringLevelLabel")}
                className="grid grid-cols-3 gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1"
              >
                {TAILORING_OPTIONS.map((opt) => {
                  const active = defaultTailoringLevel === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDefaultTailoringLevel(opt.value)}
                      className={`rounded-[5px] px-2 py-1.5 text-xs font-medium transition-colors duration-150 ${
                        active
                          ? "bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-semibold"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {t(opt.labelKey)}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Target CV Language Default */}
            <div>
              <label
                htmlFor="drawer-cv-lang-select"
                className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]"
              >
                {t("drawer.cvLanguageLabel")}
              </label>
              <select
                id="drawer-cv-lang-select"
                value={defaultCvLanguageMode}
                onChange={(event) =>
                  setDefaultCvLanguageMode(
                    event.target.value as DefaultCvLanguageMode,
                  )
                }
                className="w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]"
              >
                {CV_LANG_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.labelKey)}
                  </option>
                ))}
              </select>
            </div>

            {/* Theme + Interface Language */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]">
                  {t("drawer.themeLabel")}
                </span>
                <div
                  role="group"
                  aria-label={t("drawer.themeLabel")}
                  className="grid grid-cols-2 gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1"
                >
                  <button
                    type="button"
                    aria-pressed={resolvedTheme === "light"}
                    onClick={() => setTheme("light")}
                    className={`inline-flex items-center justify-center gap-1 rounded-[5px] px-2 py-1.5 text-xs font-medium transition-colors duration-150 ${
                      resolvedTheme === "light"
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-sm"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    {t("shell.themeLight")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={resolvedTheme === "dark"}
                    onClick={() => setTheme("dark")}
                    className={`inline-flex items-center justify-center gap-1 rounded-[5px] px-2 py-1.5 text-xs font-medium transition-colors duration-150 ${
                      resolvedTheme === "dark"
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    {t("shell.themeDark")}
                  </button>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]">
                  {t("drawer.uiLanguageLabel")}
                </span>
                <div
                  role="group"
                  aria-label={t("drawer.uiLanguageLabel")}
                  className="grid grid-cols-2 gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1"
                >
                  {UI_LOCALE_OPTIONS.map((opt) => {
                    const active = locale === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setLocale(opt.value)}
                        className={`rounded-[5px] px-2 py-1.5 text-xs font-medium transition-colors duration-150 ${
                          active
                            ? "bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-sm"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Auto-check updates on startup */}
            <label className="flex cursor-pointer items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <div className="min-w-0">
                <span className="block text-xs font-medium text-[var(--text-primary)]">
                  {t("drawer.autoCheckLabel")}
                </span>
                <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                  {t("drawer.autoCheckHint")}
                </span>
              </div>
              <input
                type="checkbox"
                checked={autoCheckUpdates}
                onChange={(event) => setAutoCheckUpdates(event.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-primary)]"
              />
            </label>
          </section>

          <hr className="border-[var(--border-subtle)]" />

          {/* 2. Version & Updates */}
          <section
            aria-label={t("drawer.versionTitle")}
            aria-live="polite"
            className="space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {t("drawer.versionTitle")}
              </h3>
              <button
                type="button"
                disabled={versionLoading}
                onClick={() => void onCheckVersionNow()}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3 w-3 ${versionLoading ? "animate-spin" : ""}`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                {versionLoading ? t("version.checking") : t("version.checkNow")}
              </button>
            </div>

            <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                  {installedVersion}
                </span>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${versionBadgeStyle}`}
                >
                  {versionBadgeLabel}
                </span>
              </div>

              {versionInfo?.status === "update_available" &&
                versionInfo.latest_version && (
                  <p className="text-xs text-[var(--text-muted)]">
                    {t("version.updateAvailableHint", {
                      version: versionInfo.latest_version,
                    })}
                  </p>
                )}

              {versionInfo?.status === "up_to_date" && (
                <p className="text-xs text-[var(--text-muted)]">
                  {t("version.upToDateHint")}
                </p>
              )}

              {versionInfo?.status === "offline" && (
                <p className="text-xs text-[var(--text-muted)]">
                  {t("version.offlineHint")}
                </p>
              )}

              {versionInfo?.status === "rate_limited" && (
                <p className="text-xs text-[var(--text-muted)]">
                  {t("version.rateLimitedHint")}
                </p>
              )}

              {(versionInfo?.status === "disabled" ||
                (!versionInfo && !autoCheckUpdates)) && (
                <p className="text-xs text-[var(--text-muted)]">
                  {t("version.disabledHint")}
                </p>
              )}

              <button
                type="button"
                disabled={!hasUpdate}
                onClick={() => setUpdateModalOpen(true)}
                className="inline-flex min-h-[36px] w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-[var(--accent-primary)]"
              >
                <ArrowUpCircle
                  className="h-3.5 w-3.5 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{t("version.updateAppBtn")}</span>
              </button>

              <p className="pt-1 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                {t("version.checkedAt")}:{" "}
                {formatLocalTimestamp(versionInfo?.checked_at) ?? "--"}
              </p>
            </div>
          </section>

          <hr className="border-[var(--border-subtle)]" />

          {/* 3. Backup & Computer Migration */}
          <section aria-label={t("drawer.backupTitle")} className="space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              <HardDriveDownload
                className="h-3.5 w-3.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {t("drawer.backupTitle")}
            </h3>
            <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                {t("drawer.backupDesc")}
              </p>
              <button
                type="button"
                onClick={() => setBackupModalOpen(true)}
                className="inline-flex min-h-[36px] w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
              >
                <HardDriveDownload
                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{t("drawer.backupOpenBtn")}</span>
              </button>
            </div>
          </section>

          <hr className="border-[var(--border-subtle)]" />

          {/* 4. Danger Zone */}
          <section aria-label={t("drawer.dangerTitle")} className="space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--status-danger)]">
              <AlertTriangle
                className="h-3.5 w-3.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {t("drawer.dangerTitle")}
            </h3>
            <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--status-danger)]/35 bg-[var(--status-danger-soft)]/30 p-3.5">
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                {t("drawer.dangerDesc")}
              </p>
              <button
                type="button"
                onClick={() => setResetModalOpen(true)}
                className="inline-flex min-h-[36px] w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-[var(--status-danger)]/50 bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--status-danger)] transition-colors duration-150 hover:bg-[var(--status-danger)] hover:text-white"
              >
                <AlertTriangle
                  className="h-3.5 w-3.5 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{t("drawer.dangerResetBtn")}</span>
              </button>
            </div>
          </section>
        </div>
      </aside>

      <UpdateConfirmModal
        open={updateModalOpen}
        onClose={() => setUpdateModalOpen(false)}
        updateCommand={versionInfo?.update_command}
      />

      <WorkspaceBackupModal
        open={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
      />

      <HardResetModal
        open={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        onOpenBackup={() => {
          setResetModalOpen(false);
          setBackupModalOpen(true);
        }}
      />
    </div>
  );
}
