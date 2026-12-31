"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Copy,
  Puzzle,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { ExtensionInstallGuide } from "@/components/extension-install-guide";
import { useI18n } from "@/lib/i18n";
import { useToast } from "@/lib/toast";
import { fetchVersionStatus } from "@/lib/version-status";

const DEFAULT_LATEST_EXTENSION_VERSION = "0.2.3.1";
const REPO_UPDATE_COMMAND = "./scripts/update.sh";
const CHROME_EXTENSIONS_URL = "chrome://extensions";

function readInstalledExtensionVersion(): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const raw = document.documentElement.dataset.careergraphExtensionVersion;
  if (!raw || !raw.trim()) {
    return null;
  }
  return raw.trim().replace(/^v/i, "");
}

function normalizeVersion(version: string | null | undefined): string {
  const cleaned = (version ?? "").trim().replace(/^v/i, "");
  return cleaned || DEFAULT_LATEST_EXTENSION_VERSION;
}

function compareSemver(a: string, b: string): number {
  const partsA = a
    .trim()
    .replace(/^v/i, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
  const partsB = b
    .trim()
    .replace(/^v/i, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (partsA[i] ?? 0) - (partsB[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export default function AddonPage() {
  const { t } = useI18n();
  const { notify } = useToast();

  const [installedVersion, setInstalledVersion] = useState<string | null>(null);
  const [latestVersion, setLatestVersion] = useState<string>(
    DEFAULT_LATEST_EXTENSION_VERSION,
  );
  const [checking, setChecking] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [copiedCommand, setCopiedCommand] = useState(false);
  const [copiedChromeUrl, setCopiedChromeUrl] = useState(false);

  const checkExtensionStatus = useCallback(
    async (showToast = false) => {
      setChecking(true);
      const detected = readInstalledExtensionVersion();
      setInstalledVersion(detected);

      const versionPayload = await fetchVersionStatus(false);
      const nextLatest = normalizeVersion(
        versionPayload?.extension_latest_version,
      );
      setLatestVersion(nextLatest);
      setChecking(false);

      if (showToast) {
        if (!detected) {
          notify({
            variant: "warning",
            titleKey: "addon.recheckNotDetectedToast",
          });
        } else if (compareSemver(detected, nextLatest) >= 0) {
          notify({
            variant: "success",
            titleKey: "addon.recheckUpToDateToast",
            params: { version: detected },
          });
        } else {
          notify({
            variant: "warning",
            titleKey: "addon.recheckUpdateToast",
            params: { installed: detected, latest: nextLatest },
          });
        }
      }
    },
    [notify],
  );

  useEffect(() => {
    void checkExtensionStatus(false);

    function handleExtensionReady(event: Event) {
      const customEvent = event as CustomEvent<{ version?: string }>;
      const fromDetail = customEvent.detail?.version
        ? customEvent.detail.version.trim().replace(/^v/i, "")
        : null;
      const detected = fromDetail || readInstalledExtensionVersion();
      if (detected) {
        setInstalledVersion(detected);
      }
    }

    window.addEventListener("careergraph:extension-ready", handleExtensionReady);
    document.addEventListener(
      "careergraph:extension-ready",
      handleExtensionReady,
    );
    return () => {
      window.removeEventListener(
        "careergraph:extension-ready",
        handleExtensionReady,
      );
      document.removeEventListener(
        "careergraph:extension-ready",
        handleExtensionReady,
      );
    };
  }, [checkExtensionStatus]);

  useEffect(() => {
    if (!updateModalOpen) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setUpdateModalOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [updateModalOpen]);

  async function copyText(
    value: string,
    onCopied: (state: boolean) => void,
  ): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      onCopied(true);
      window.setTimeout(() => onCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted browser contexts
    }
  }

  const isInstalled = Boolean(installedVersion);
  const hasUpdate = Boolean(
    installedVersion && compareSemver(installedVersion, latestVersion) < 0,
  );
  const isUpToDate = Boolean(installedVersion && !hasUpdate);

  const highlights = [
    t("addon.highlight1"),
    t("addon.highlight2"),
    t("addon.highlight3"),
  ];

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
            {t("addon.title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("addon.subtitle")}
          </p>
        </div>
      </div>

      {/* Live Extension Status Card */}
      <section
        aria-label={t("addon.statusCardAria")}
        className="mb-6 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {t("addon.statusCardTitle")}
              </h2>

              {!isInstalled && (
                <span
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={{
                    backgroundColor: "var(--status-warning-soft)",
                    color: "var(--status-warning)",
                  }}
                >
                  <AlertTriangle
                    className="h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{t("addon.statusNotDetected")}</span>
                </span>
              )}

              {isUpToDate && installedVersion && (
                <span
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums"
                  style={{
                    backgroundColor: "var(--status-success-soft)",
                    color: "var(--status-success)",
                  }}
                >
                  <CheckCircle2
                    className="h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>
                    {t("addon.statusUpToDate", { version: installedVersion })}
                  </span>
                </span>
              )}

              {hasUpdate && installedVersion && (
                <span
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums"
                  style={{
                    backgroundColor: "var(--status-warning-soft)",
                    color: "var(--status-warning)",
                  }}
                >
                  <ArrowUpCircle
                    className="h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>
                    {t("addon.statusUpdateAvailable", {
                      installed: installedVersion,
                      latest: latestVersion,
                    })}
                  </span>
                </span>
              )}
            </div>

            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              {!isInstalled
                ? t("addon.statusNotDetectedDesc")
                : isUpToDate && installedVersion
                  ? t("addon.statusUpToDateDesc", { version: installedVersion })
                  : t("addon.statusUpdateAvailableDesc", {
                      installed: installedVersion ?? "",
                      latest: latestVersion,
                    })}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {hasUpdate && (
              <button
                type="button"
                onClick={() => setUpdateModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <ArrowUpCircle
                  className="h-3.5 w-3.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{t("addon.updateExtensionBtn")}</span>
              </button>
            )}

            <button
              type="button"
              disabled={checking}
              onClick={() => void checkExtensionStatus(true)}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                {checking ? t("addon.rechecking") : t("addon.recheckBtn")}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* v5 Split Workbench Layout (8 cols primary + 4 cols summary rail) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section
          aria-label={t("addon.placeholderTitle")}
          className="min-w-0 space-y-5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:col-span-8"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]">
              <Puzzle className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                {t("addon.placeholderTitle")}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
                {t("addon.placeholderDesc")}
              </p>
            </div>
          </div>

          <ExtensionInstallGuide />
        </section>

        <aside className="min-w-0 space-y-4 lg:col-span-4">
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              {t("addon.highlightsTitle")}
            </h2>
            <ul className="mt-3.5 space-y-3">
              {highlights.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 text-xs leading-relaxed text-[var(--text-muted)]"
                >
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0"
                    style={{ color: "var(--status-success)" }}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center gap-2">
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                {t("setup.privacyTitle")}
              </h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
              {t("setup.privacyBody")}
            </p>
          </div>
        </aside>
      </div>

      {/* 2-Step Extension Update Modal */}
      {updateModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setUpdateModalOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="extension-update-modal-title"
            className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
            style={{ boxShadow: "var(--shadow-md)" }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3
                  id="extension-update-modal-title"
                  className="font-display text-lg font-semibold text-[var(--text-primary)]"
                >
                  {t("addon.updateModalTitle")}
                </h3>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {t("addon.updateModalSubtitle", {
                    installed: installedVersion ?? "",
                    latest: latestVersion,
                  })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUpdateModalOpen(false)}
                aria-label={t("common.close")}
                className="rounded-[var(--radius-sm)] p-1 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Step 1 */}
              <div className="space-y-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {t("addon.updateStep1Title")}
                </p>
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  {t("addon.updateStep1Desc", { latest: latestVersion })}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                  <code className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {REPO_UPDATE_COMMAND} / git pull
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(REPO_UPDATE_COMMAND, setCopiedCommand)
                    }
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)]"
                  >
                    {copiedCommand ? (
                      <Check
                        className="h-3.5 w-3.5"
                        style={{ color: "var(--status-success)" }}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy
                        className="h-3.5 w-3.5"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {copiedCommand ? t("common.copied") : t("common.copy")}
                    </span>
                  </button>
                </div>
              </div>

              {/* Step 2 */}
              <div className="space-y-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {t("addon.updateStep2Title")}
                </p>
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  {t("addon.updateStep2Desc")}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
                  <code className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {CHROME_EXTENSIONS_URL}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(CHROME_EXTENSIONS_URL, setCopiedChromeUrl)
                    }
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)]"
                  >
                    {copiedChromeUrl ? (
                      <Check
                        className="h-3.5 w-3.5"
                        style={{ color: "var(--status-success)" }}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    ) : (
                      <Copy
                        className="h-3.5 w-3.5"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {copiedChromeUrl ? t("common.copied") : t("common.copy")}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
              <button
                type="button"
                onClick={() => setUpdateModalOpen(false)}
                className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
              >
                {t("common.close")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setUpdateModalOpen(false);
                  void checkExtensionStatus(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)]"
              >
                <RefreshCw
                  className="h-3.5 w-3.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{t("addon.updateModalDoneRecheck")}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
