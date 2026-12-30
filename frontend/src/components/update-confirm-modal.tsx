"use client";

import { useEffect, useState } from "react";
import { Check, Copy, ShieldCheck, Terminal, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";

interface UpdateConfirmModalProps {
  open: boolean;
  onClose: () => void;
  updateCommand?: string;
}

type OsFamily = "unix" | "windows";

const DEFAULT_MANUAL_CMD = "git pull --ff-only && docker compose pull && docker compose up -d";

function detectOsFamily(): OsFamily {
  if (typeof navigator === "undefined") {
    return "unix";
  }
  const source = `${navigator.platform || ""} ${navigator.userAgent || ""}`.toLowerCase();
  return source.includes("win") ? "windows" : "unix";
}

function getOsScriptCommand(osFamily: OsFamily): string {
  return osFamily === "windows" ? ".\\scripts\\update.ps1" : "./scripts/update.sh";
}

export function UpdateConfirmModal({
  open,
  onClose,
  updateCommand,
}: UpdateConfirmModalProps) {
  const { t } = useI18n();
  const [osFamily, setOsFamily] = useState<OsFamily>(() => detectOsFamily());
  const [copiedPrimary, setCopiedPrimary] = useState(false);
  const [copiedManual, setCopiedManual] = useState(false);

  const primaryCommand = getOsScriptCommand(osFamily);
  const manualCommand = updateCommand?.trim() || DEFAULT_MANUAL_CMD;

  useEffect(() => {
    if (!open) {
      setCopiedPrimary(false);
      setCopiedManual(false);
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const handleCopy = async (text: string, kind: "primary" | "manual") => {
    try {
      await navigator.clipboard.writeText(text);
      if (kind === "primary") {
        setCopiedPrimary(true);
        window.setTimeout(() => setCopiedPrimary(false), 2000);
      } else {
        setCopiedManual(true);
        window.setTimeout(() => setCopiedManual(false), 2000);
      }
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-confirm-modal-title"
    >
      <button
        type="button"
        aria-label={t("common.close")}
        onClick={onClose}
        className="fixed inset-0 bg-black/50"
      />

      <div
        className="relative z-10 w-full max-w-[540px] rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
        style={{ boxShadow: "var(--shadow-md)" }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="min-w-0">
            <h2
              id="update-confirm-modal-title"
              className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)]"
            >
              {t("version.modal.title")}
            </h2>
            <p className="mt-0.5 text-sm font-medium text-[var(--text-primary)]">
              {t("version.modal.question")}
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

        {/* Body */}
        <div className="space-y-4 px-5 py-4">
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">
            {t("version.modal.dockerNote")}
          </p>

          <div className="flex items-start gap-2.5 rounded-[var(--radius-sm)] border border-[var(--status-success)]/25 bg-[var(--status-success-soft)] px-3 py-2.5 text-xs text-[var(--status-success)]">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{t("version.modal.dataSafeNote")}</span>
          </div>

          {/* Primary Action: OS-Aware Copyable Update Script Command */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Terminal
                  className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{t("version.modal.osCommandLabel")}</span>
              </span>
              <div
                className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
                role="group"
                aria-label={t("version.modal.osToggleAria")}
              >
                <button
                  type="button"
                  onClick={() => {
                    setOsFamily("unix");
                    setCopiedPrimary(false);
                  }}
                  aria-pressed={osFamily === "unix"}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors duration-150 ${
                    osFamily === "unix"
                      ? "bg-[var(--accent-primary)] text-[var(--text-on-accent)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {t("version.modal.osUnix")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOsFamily("windows");
                    setCopiedPrimary(false);
                  }}
                  aria-pressed={osFamily === "windows"}
                  className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors duration-150 ${
                    osFamily === "windows"
                      ? "bg-[var(--accent-primary)] text-[var(--text-on-accent)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {t("version.modal.osWindows")}
                </button>
              </div>
            </div>

            <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5">
              <code className="block truncate font-mono text-sm font-semibold text-[var(--text-primary)]">
                {primaryCommand}
              </code>
            </div>

            <button
              type="button"
              onClick={() => void handleCopy(primaryCommand, "primary")}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)]"
            >
              {copiedPrimary ? (
                <>
                  <Check
                    className="h-4 w-4 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{t("version.modal.commandCopied")}</span>
                </>
              ) : (
                <>
                  <Copy
                    className="h-4 w-4 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{t("version.modal.copyPrimaryBtn")}</span>
                </>
              )}
            </button>

            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              {t("version.modal.stepsHint")}
            </p>
          </div>

          {/* Secondary: Manual 1-line Docker Compose command */}
          <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3.5">
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)]">
              <Terminal
                className="h-3.5 w-3.5 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{t("version.modal.orCopyLabel")}</span>
            </span>
            <div className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
              <code className="flex-1 truncate font-mono text-xs text-[var(--text-primary)]">
                {manualCommand}
              </code>
              <button
                type="button"
                onClick={() => void handleCopy(manualCommand, "manual")}
                aria-label={t("version.copyCommandAria")}
                className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-[var(--accent-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
              >
                {copiedManual ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{t("common.copied")}</span>
                  </>
                ) : (
                  <>
                    <Copy
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{t("common.copy")}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-[var(--border-subtle)] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[36px] items-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
          >
            {t("common.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
