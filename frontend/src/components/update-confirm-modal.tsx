"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  Download,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";

interface UpdateConfirmModalProps {
  open: boolean;
  onClose: () => void;
  updateCommand?: string;
}

type ClientOs = "macos" | "windows" | "linux";

const STRICT_UPDATE_CMD = "git pull --ff-only && docker compose up --build -d";

function detectClientOs(): ClientOs {
  if (typeof navigator === "undefined") {
    return "linux";
  }
  const source = `${navigator.platform || ""} ${navigator.userAgent || ""}`.toLowerCase();
  if (source.includes("mac")) {
    return "macos";
  }
  if (source.includes("win")) {
    return "windows";
  }
  return "linux";
}

function getScriptSpec(os: ClientOs): {
  filename: string;
  mimeType: string;
  content: string;
} {
  if (os === "macos") {
    return {
      filename: "update-careergraph.command",
      mimeType: "text/x-shellscript",
      content: `#!/usr/bin/env bash\n${STRICT_UPDATE_CMD}\n`,
    };
  }
  if (os === "windows") {
    return {
      filename: "update-careergraph.ps1",
      mimeType: "text/plain",
      content: `${STRICT_UPDATE_CMD}\n`,
    };
  }
  return {
    filename: "update-careergraph.sh",
    mimeType: "text/x-shellscript",
    content: `#!/usr/bin/env bash\n${STRICT_UPDATE_CMD}\n`,
  };
}

export function UpdateConfirmModal({
  open,
  onClose,
  updateCommand,
}: UpdateConfirmModalProps) {
  const { t } = useI18n();
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [downloaded, setDownloaded] = useState(false);

  const clientOs = useMemo(() => detectClientOs(), []);
  const scriptSpec = useMemo(() => getScriptSpec(clientOs), [clientOs]);
  const copyCommand = updateCommand?.trim() || STRICT_UPDATE_CMD;

  useEffect(() => {
    if (!open) {
      setCopiedCmd(false);
      setDownloaded(false);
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

  const handleDownloadScript = () => {
    const blob = new Blob([scriptSpec.content], { type: scriptSpec.mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = scriptSpec.filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 3000);
  };

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(copyCommand);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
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
        className="relative z-10 w-full max-w-[520px] rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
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

          {/* Option 1: 1-click OS updater script */}
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={handleDownloadScript}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)]"
            >
              {downloaded ? (
                <>
                  <Check
                    className="h-4 w-4 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>
                    {t("version.modal.scriptDownloaded", {
                      filename: scriptSpec.filename,
                    })}
                  </span>
                </>
              ) : (
                <>
                  <Download
                    className="h-4 w-4 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>
                    {t("version.modal.downloadScriptBtn", {
                      filename: scriptSpec.filename,
                    })}
                  </span>
                </>
              )}
            </button>
            <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
              {t("version.modal.scriptHint")}
            </p>
          </div>

          {/* Option 2: 1-line terminal command */}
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
                {copyCommand}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyCommand()}
                aria-label={t("version.copyCommandAria")}
                className="inline-flex shrink-0 items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-[var(--accent-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
              >
                {copiedCmd ? (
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
            {t("common.cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
