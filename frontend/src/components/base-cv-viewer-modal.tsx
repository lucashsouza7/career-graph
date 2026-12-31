"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, FileText, X } from "lucide-react";
import { formatFileSize, formatLocalTimestamp } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useToast } from "@/lib/toast";

interface BaseCvPayload {
  id: string;
  filename: string;
  detected_language: string;
  file_size_bytes: number;
  created_at: string | null;
  raw_text: string;
}

interface BaseCvViewerModalProps {
  open: boolean;
  onClose: () => void;
}

function normalizeBaseCvPayload(raw: unknown): BaseCvPayload | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const root = raw as Record<string, unknown>;
  const source =
    root.base_cv &&
    typeof root.base_cv === "object" &&
    !Array.isArray(root.base_cv)
      ? (root.base_cv as Record<string, unknown>)
      : root;

  const filename =
    typeof source.filename === "string" ? source.filename : "";
  if (!filename && typeof source.raw_text !== "string") {
    return null;
  }

  return {
    id: typeof source.id === "string" ? source.id : "",
    filename: filename || "base-cv",
    detected_language:
      typeof source.detected_language === "string" &&
      source.detected_language.trim()
        ? source.detected_language
        : "unknown",
    file_size_bytes:
      typeof source.file_size_bytes === "number" ? source.file_size_bytes : 0,
    created_at:
      typeof source.created_at === "string" ? source.created_at : null,
    raw_text: typeof source.raw_text === "string" ? source.raw_text : "",
  };
}

export function BaseCvViewerModal({ open, onClose }: BaseCvViewerModalProps) {
  const { t } = useI18n();
  const { notify } = useToast();

  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [cvData, setCvData] = useState<BaseCvPayload | null>(null);
  const [copied, setCopied] = useState(false);

  const loadBaseCv = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    setLoadFailed(false);
    try {
      const response = await fetch("/api/backend/api/v1/rag/base-cv", {
        method: "GET",
        cache: "no-store",
      });
      if (response.status === 404) {
        setCvData(null);
        setNotFound(true);
        return;
      }
      if (!response.ok) {
        setLoadFailed(true);
        return;
      }
      const raw: unknown = await response.json();
      const parsed = normalizeBaseCvPayload(raw);
      if (!parsed) {
        setNotFound(true);
        setCvData(null);
        return;
      }
      setCvData(parsed);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }
    setCopied(false);
    void loadBaseCv();
  }, [open, loadBaseCv]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  async function handleCopyText() {
    const text = cvData?.raw_text?.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(cvData!.raw_text);
      setCopied(true);
      notify({ variant: "success", titleKey: "baseCvViewer.copiedToast" });
      window.setTimeout(() => {
        setCopied(false);
      }, 1800);
    } catch {
      notify({ variant: "error", titleKey: "baseCvViewer.copyErrorToast" });
    }
  }

  const uploadedTs = cvData?.created_at
    ? formatLocalTimestamp(cvData.created_at)
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t("baseCvViewer.modalAria")}
    >
      <button
        type="button"
        aria-label={t("common.close")}
        onClick={onClose}
        className="fixed inset-0 bg-black/50"
      />

      <div
        className="relative z-10 flex max-h-[88vh] w-full max-w-[820px] flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
        style={{ boxShadow: "var(--shadow-md)" }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <FileText
                className="h-4 w-4"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <h2 className="truncate font-display text-base font-semibold text-[var(--text-primary)]">
              {t("baseCvViewer.modalTitle")}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={loading || !cvData?.raw_text?.trim()}
              onClick={() => void handleCopyText()}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {copied ? (
                <>
                  <Check
                    className="h-3.5 w-3.5"
                    strokeWidth={2}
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
                  <span>{t("baseCvViewer.copyTextBtn")}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label={t("common.close")}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body (CLS = 0 fixed minimum height during loading) */}
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
          {loading ? (
            <div className="space-y-4" aria-busy="true">
              <div className="grid grid-cols-2 gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 sm:grid-cols-4">
                {[0, 1, 2, 3].map((slot) => (
                  <div key={slot} className="space-y-1.5">
                    <div className="h-3 w-14 animate-pulse rounded bg-[var(--bg-surface)]" />
                    <div className="h-4 w-24 animate-pulse rounded bg-[var(--bg-surface)]" />
                  </div>
                ))}
              </div>
              <div className="min-h-[340px] space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                <div className="h-3.5 w-3/4 animate-pulse rounded bg-[var(--bg-surface-subtle)]" />
                <div className="h-3.5 w-full animate-pulse rounded bg-[var(--bg-surface-subtle)]" />
                <div className="h-3.5 w-11/12 animate-pulse rounded bg-[var(--bg-surface-subtle)]" />
                <div className="h-3.5 w-5/6 animate-pulse rounded bg-[var(--bg-surface-subtle)]" />
                <div className="h-3.5 w-full animate-pulse rounded bg-[var(--bg-surface-subtle)]" />
                <div className="h-3.5 w-2/3 animate-pulse rounded bg-[var(--bg-surface-subtle)]" />
              </div>
            </div>
          ) : loadFailed ? (
            <div className="flex min-h-[340px] flex-col items-center justify-center gap-3 rounded-[var(--radius-md)] border border-[var(--status-danger)]/35 bg-[var(--status-danger-soft)] p-6 text-center">
              <p className="text-sm font-medium text-[var(--status-danger)]">
                {t("baseCvViewer.loadError")}
              </p>
              <button
                type="button"
                onClick={() => void loadBaseCv()}
                className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                {t("common.retry")}
              </button>
            </div>
          ) : notFound || !cvData ? (
            <div className="flex min-h-[340px] items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6 text-center">
              <p className="text-sm text-[var(--text-muted)]">
                {t("baseCvViewer.notFound")}
              </p>
            </div>
          ) : (
            <>
              {/* Metadata Summary Strip */}
              <dl className="grid grid-cols-1 gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div className="min-w-0">
                  <dt className="text-[11px] font-medium text-[var(--text-muted)]">
                    {t("baseCvViewer.filenameLabel")}
                  </dt>
                  <dd
                    title={cvData.filename}
                    className="mt-0.5 truncate font-mono font-semibold text-[var(--text-primary)]"
                  >
                    {cvData.filename}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-[var(--text-muted)]">
                    {t("baseCvViewer.languageLabel")}
                  </dt>
                  <dd className="mt-0.5">
                    <span className="inline-flex rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-[var(--text-primary)]">
                      {cvData.detected_language}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-[var(--text-muted)]">
                    {t("baseCvViewer.sizeLabel")}
                  </dt>
                  <dd className="mt-0.5 font-mono tabular-nums text-[var(--text-primary)]">
                    {formatFileSize(cvData.file_size_bytes)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] font-medium text-[var(--text-muted)]">
                    {t("baseCvViewer.uploadedLabel")}
                  </dt>
                  <dd className="mt-0.5 font-mono tabular-nums text-[var(--text-primary)]">
                    {uploadedTs ?? "--"}
                  </dd>
                </div>
              </dl>

              {/* Extracted Raw Text Container */}
              <div className="flex min-h-0 flex-1 flex-col gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {t("baseCvViewer.extractedTextLabel")}
                </span>
                <div className="min-h-[340px] max-h-[55vh] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  {cvData.raw_text.trim() ? (
                    <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--text-primary)]">
                      {cvData.raw_text}
                    </pre>
                  ) : (
                    <p className="text-xs text-[var(--text-muted)]">
                      {t("baseCvViewer.emptyText")}
                    </p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
