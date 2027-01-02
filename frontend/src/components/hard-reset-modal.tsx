"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { type TranslationKey, useI18n } from "@/lib/i18n";

type BackendResetScope =
  | "base_cv"
  | "rag_memory"
  | "jobs_and_runs"
  | "chat_and_coach"
  | "telemetry"
  | "llm_and_vault";

type ResetCategoryId = BackendResetScope | "browser_preferences";

const ALL_CATEGORIES: ReadonlyArray<ResetCategoryId> = [
  "base_cv",
  "rag_memory",
  "jobs_and_runs",
  "chat_and_coach",
  "telemetry",
  "llm_and_vault",
  "browser_preferences",
];

const BACKEND_SCOPES = new Set<BackendResetScope>([
  "base_cv",
  "rag_memory",
  "jobs_and_runs",
  "chat_and_coach",
  "telemetry",
  "llm_and_vault",
]);

interface ResetPreviewPayload {
  base_cv: { count: number; has_base_cv: boolean };
  rag_memory: { count: number };
  jobs_and_runs: { jobs_count: number; runs_count: number; batches_count: number };
  chat_and_coach: {
    sessions_count: number;
    messages_count: number;
    suggestions_count: number;
  };
  telemetry: { events_count: number };
  llm_and_vault: {
    keys_count: number;
    routes_count: number;
    passphrase_enabled: boolean;
  };
}

interface ResetResponsePayload {
  reset: boolean;
  scopes_cleared: string[];
  deleted_counts: Record<string, number>;
  requires_setup: boolean;
}

interface HardResetModalProps {
  open: boolean;
  onClose: () => void;
  onOpenBackup: () => void;
}

function clearBrowserPreferencesStorage() {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith("careergraph.")) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors.
  }
}

export function HardResetModal({
  open,
  onClose,
  onOpenBackup,
}: HardResetModalProps) {
  const { t } = useI18n();
  const selectAllRef = useRef<HTMLInputElement | null>(null);

  const [preview, setPreview] = useState<ResetPreviewPayload | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);

  const [selected, setSelected] = useState<Set<ResetCategoryId>>(new Set());
  const [confirmText, setConfirmText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorKey, setErrorKey] = useState<TranslationKey | null>(null);

  const loadPreview = useCallback(async () => {
    setPreviewLoading(true);
    setPreviewError(false);
    try {
      const response = await fetch("/api/backend/api/v1/system/reset/preview", {
        method: "GET",
        cache: "no-store",
      });
      if (!response.ok) {
        setPreviewError(true);
        return;
      }
      const data = (await response.json()) as ResetPreviewPayload;
      setPreview(data);
    } catch {
      setPreviewError(true);
    } finally {
      setPreviewLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setSelected(new Set());
      setConfirmText("");
      setErrorKey(null);
      return;
    }
    void loadPreview();
  }, [open, loadPreview]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onClose]);

  const allSelected = selected.size === ALL_CATEGORIES.length;
  const someSelected = selected.size > 0 && selected.size < ALL_CATEGORIES.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected]);

  if (!open) {
    return null;
  }

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(ALL_CATEGORIES));
    }
    setErrorKey(null);
  };

  const toggleCategory = (id: ResetCategoryId) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    setErrorKey(null);
  };

  const getCategoryCountLabel = (id: ResetCategoryId): string => {
    if (id === "browser_preferences") {
      return t("reset.cat.browser_preferences.count");
    }
    if (!preview) {
      return "--";
    }
    switch (id) {
      case "base_cv":
        return preview.base_cv.has_base_cv || preview.base_cv.count > 0
          ? t("reset.cat.base_cv.countPresent")
          : t("reset.cat.base_cv.countEmpty");
      case "rag_memory":
        return t("reset.cat.rag_memory.count", {
          count: preview.rag_memory.count,
        });
      case "jobs_and_runs":
        return t("reset.cat.jobs_and_runs.count", {
          jobs: preview.jobs_and_runs.jobs_count,
          runs: preview.jobs_and_runs.runs_count,
          batches: preview.jobs_and_runs.batches_count,
        });
      case "chat_and_coach":
        return t("reset.cat.chat_and_coach.count", {
          sessions: preview.chat_and_coach.sessions_count,
          messages: preview.chat_and_coach.messages_count,
          suggestions: preview.chat_and_coach.suggestions_count,
        });
      case "telemetry":
        return t("reset.cat.telemetry.count", {
          events: preview.telemetry.events_count,
        });
      case "llm_and_vault":
        return t("reset.cat.llm_and_vault.count", {
          keys: preview.llm_and_vault.keys_count,
          routes: preview.llm_and_vault.routes_count,
        });
    }
  };

  const canSubmit =
    selected.size > 0 && confirmText.trim() === "RESET" && !submitting;

  const handleSubmit = async () => {
    if (selected.size === 0) {
      setErrorKey("reset.errorSelectOne");
      return;
    }
    if (confirmText.trim() !== "RESET") {
      return;
    }

    setSubmitting(true);
    setErrorKey(null);
    try {
      const backendScopes = Array.from(selected).filter(
        (item): item is BackendResetScope =>
          BACKEND_SCOPES.has(item as BackendResetScope),
      );
      const clearBrowserPrefs = selected.has("browser_preferences");

      let requiresSetup = false;

      if (backendScopes.length > 0) {
        const response = await fetch("/api/backend/api/v1/system/reset", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            confirm: "RESET",
            scopes: backendScopes,
          }),
        });
        if (!response.ok) {
          setErrorKey("reset.errorSubmit");
          return;
        }
        const data = (await response.json()) as ResetResponsePayload;
        requiresSetup = Boolean(data.requires_setup);
      }

      if (clearBrowserPrefs) {
        clearBrowserPreferencesStorage();
      }

      onClose();
      if (requiresSetup) {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Intentional full reload to clear client state after Hard Reset.
        window.location.assign("/setup");
      } else {
        window.location.reload();
      }
    } catch {
      setErrorKey("reset.errorSubmit");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hard-reset-modal-title"
    >
      <button
        type="button"
        aria-label={t("common.close")}
        onClick={() => {
          if (!submitting) onClose();
        }}
        className="fixed inset-0 bg-black/60"
      />

      <div
        className="relative z-10 flex max-h-[92vh] w-full max-w-[600px] flex-col overflow-hidden rounded-[var(--radius-md)] border border-[var(--status-danger)]/40 bg-[var(--bg-surface)] text-[var(--text-primary)]"
        style={{ boxShadow: "var(--shadow-lg)" }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex min-w-0 items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--status-danger-soft)] text-[var(--status-danger)]">
              <AlertTriangle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="hard-reset-modal-title"
                className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)]"
              >
                {t("reset.modalTitle")}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {t("reset.modalSubtitle")}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label={t("common.close")}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Quick link to export backup first */}
          <button
            type="button"
            onClick={onOpenBackup}
            className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--accent-primary)]/35 bg-[var(--accent-soft)] px-3.5 py-2.5 text-left text-xs font-medium text-[var(--accent-soft-text)] transition-colors duration-150 hover:opacity-90"
          >
            <span className="flex items-center gap-2">
              <Download className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
              <span>{t("reset.backupShortcut")}</span>
            </span>
          </button>

          {/* Master Select All */}
          <label className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-md)] border border-[var(--status-danger)]/35 bg-[var(--status-danger-soft)]/50 p-3.5">
            <input
              ref={selectAllRef}
              type="checkbox"
              checked={allSelected}
              onChange={toggleSelectAll}
              className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--status-danger)]"
            />
            <div className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">
                {t("reset.selectAllLabel")}
              </span>
              <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                {t("reset.selectAllHint")}
              </span>
            </div>
          </label>

          {/* Preview error banner */}
          {previewError && (
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--status-warning)]/40 bg-[var(--status-warning-soft)] px-3 py-2 text-xs text-[var(--status-warning)]">
              <span>{t("reset.previewError")}</span>
              <button
                type="button"
                onClick={() => void loadPreview()}
                className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-current px-2 py-0.5 text-[11px] font-semibold"
              >
                <RefreshCw className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                {t("common.retry")}
              </button>
            </div>
          )}

          {/* 7 Granular Categories */}
          <div className="space-y-2">
            {ALL_CATEGORIES.map((categoryId) => {
              const checked = selected.has(categoryId);
              const titleKey = `reset.cat.${categoryId}.title` as TranslationKey;
              const descKey = `reset.cat.${categoryId}.desc` as TranslationKey;
              return (
                <label
                  key={categoryId}
                  className={`flex cursor-pointer items-start gap-3 rounded-[var(--radius-sm)] border p-3 transition-colors duration-150 ${
                    checked
                      ? "border-[var(--status-danger)]/50 bg-[var(--status-danger-soft)]/30"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-surface-subtle)]"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCategory(categoryId)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--status-danger)]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {t(titleKey)}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                        {previewLoading && categoryId !== "browser_preferences"
                          ? t("common.loading")
                          : getCategoryCountLabel(categoryId)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
                      {t(descKey)}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>

          {/* Warning summary + Typed RESET confirmation */}
          <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
            {selected.size > 0 && (
              <p className="text-xs font-medium text-[var(--status-danger)]">
                {t("reset.warningSummary", { count: selected.size })}
              </p>
            )}

            <div>
              <label
                htmlFor="hard-reset-confirm-input"
                className="mb-1.5 block text-xs font-semibold text-[var(--text-primary)]"
              >
                {t("reset.confirmLabel")}
              </label>
              <input
                id="hard-reset-confirm-input"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={confirmText}
                onChange={(event) => setConfirmText(event.target.value)}
                placeholder={t("reset.confirmPlaceholder")}
                className="w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--status-danger)] focus:outline-none"
              />
            </div>

            {errorKey && (
              <p role="alert" className="text-xs font-medium text-[var(--status-danger)]">
                {t(errorKey)}
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-5 py-3.5">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] disabled:opacity-50"
          >
            {t("common.cancel")}
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => void handleSubmit()}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--status-danger)] px-4 py-2 text-xs font-semibold text-white transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>
              {submitting
                ? t("reset.submittingBtn")
                : t("reset.submitBtn", { count: selected.size })}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
