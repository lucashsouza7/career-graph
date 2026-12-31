"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  Eye,
  EyeOff,
  FileJson,
  KeyRound,
  Lock,
  ShieldCheck,
  Upload,
  X,
} from "lucide-react";
import { type TranslationKey, useI18n } from "@/lib/i18n";
import { useToast } from "@/lib/toast";

interface WorkspaceBackupModalProps {
  open: boolean;
  onClose: () => void;
}

type BackupTab = "export" | "import";
type ImportMode = "merge" | "replace";

interface ImportResponse {
  imported?: boolean;
  counts?: {
    job_postings?: number;
    jobs?: number;
    rag_facts?: number;
    facts?: number;
    chat_sessions?: number;
    sessions?: number;
  };
}

interface ErrorResponsePayload {
  error?: string;
  detail?: string | { error?: string };
}

const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
const MIN_PASSPHRASE_LENGTH = 6;

function extractErrorCode(payload: ErrorResponsePayload | null): string {
  if (!payload) return "";
  if (typeof payload.error === "string") return payload.error;
  if (typeof payload.detail === "string") return payload.detail;
  if (payload.detail && typeof payload.detail.error === "string") {
    return payload.detail.error;
  }
  return "";
}

export function WorkspaceBackupModal({
  open,
  onClose,
}: WorkspaceBackupModalProps) {
  const { t } = useI18n();
  const { notify } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<BackupTab>("export");
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);

  // Export state
  const [includeLlmKeys, setIncludeLlmKeys] = useState(true);
  const [exportPassphrase, setExportPassphrase] = useState("");
  const [showExportPassphrase, setShowExportPassphrase] = useState(false);

  // Import state
  const [importMode, setImportMode] = useState<ImportMode>("merge");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [hasEncryptedKeys, setHasEncryptedKeys] = useState(false);
  const [importPassphrase, setImportPassphrase] = useState("");
  const [showImportPassphrase, setShowImportPassphrase] = useState(false);

  const [fieldError, setFieldError] = useState<TranslationKey | null>(null);

  useEffect(() => {
    if (!open) {
      setFieldError(null);
      setSelectedFile(null);
      setHasEncryptedKeys(false);
      setImportPassphrase("");
      setExportPassphrase("");
      setShowExportPassphrase(false);
      setShowImportPassphrase(false);
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !exporting && !importing) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, exporting, importing, onClose]);

  if (!open) {
    return null;
  }

  const handleExport = async () => {
    setFieldError(null);
    if (includeLlmKeys && exportPassphrase.length < MIN_PASSPHRASE_LENGTH) {
      setFieldError("backup.passphraseTooShort");
      return;
    }

    setExporting(true);
    try {
      const response = includeLlmKeys
        ? await fetch("/api/backend/api/v1/system/backup/export", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            cache: "no-store",
            body: JSON.stringify({
              include_llm_keys: true,
              passphrase: exportPassphrase,
            }),
          })
        : await fetch("/api/backend/api/v1/system/backup/export", {
            method: "GET",
            cache: "no-store",
          });

      if (!response.ok) {
        let errCode = "";
        try {
          const errPayload = (await response.json()) as ErrorResponsePayload;
          errCode = extractErrorCode(errPayload);
        } catch {
          // Non-JSON error body
        }
        if (response.status === 423 || errCode === "vault_locked") {
          notify({ variant: "error", titleKey: "backup.exportVaultLocked" });
        } else if (
          errCode === "passphrase_too_short" ||
          errCode === "backup_passphrase_required"
        ) {
          setFieldError("backup.passphraseTooShort");
        } else {
          notify({ variant: "error", titleKey: "backup.exportError" });
        }
        return;
      }

      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") || "";
      const filenameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const today = new Date().toISOString().slice(0, 10);
      const filename =
        filenameMatch?.[1] || `careergraph-workspace-backup-${today}.json`;

      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);

      setExportPassphrase("");
      notify({ variant: "success", titleKey: "backup.exportSuccess" });
    } catch {
      notify({ variant: "error", titleKey: "backup.exportError" });
    } finally {
      setExporting(false);
    }
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    setFieldError(null);
    setHasEncryptedKeys(false);
    setImportPassphrase("");

    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setSelectedFile(null);
      notify({ variant: "error", titleKey: "backup.importTooLarge" });
      return;
    }
    if (!file.name.toLowerCase().endsWith(".json")) {
      setSelectedFile(null);
      notify({ variant: "error", titleKey: "backup.importInvalidFile" });
      return;
    }

    try {
      const rawText = await file.text();
      const parsed: unknown = JSON.parse(rawText);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setSelectedFile(null);
        notify({ variant: "error", titleKey: "backup.importInvalidFile" });
        return;
      }
      const record = parsed as Record<string, unknown>;
      const containsEncryptedBundle = Boolean(record.encrypted_llm_bundle);
      setHasEncryptedKeys(containsEncryptedBundle);
      setSelectedFile(file);
    } catch {
      setSelectedFile(null);
      notify({ variant: "error", titleKey: "backup.importInvalidFile" });
    }
  };

  const handleImport = async () => {
    if (!selectedFile) {
      notify({ variant: "error", titleKey: "backup.importInvalidFile" });
      return;
    }
    if (hasEncryptedKeys && !importPassphrase.trim()) {
      setFieldError("backup.importPassphraseRequired");
      return;
    }

    setImporting(true);
    setFieldError(null);
    try {
      const rawText = await selectedFile.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        notify({ variant: "error", titleKey: "backup.importInvalidFile" });
        return;
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        notify({ variant: "error", titleKey: "backup.importInvalidFile" });
        return;
      }

      const body: Record<string, unknown> = {
        mode: importMode,
        backup: parsed,
      };
      if (hasEncryptedKeys && importPassphrase) {
        body.passphrase = importPassphrase;
      }

      const response = await fetch("/api/backend/api/v1/system/backup/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        let errCode = "";
        try {
          const errPayload = (await response.json()) as ErrorResponsePayload;
          errCode = extractErrorCode(errPayload);
        } catch {
          // Non-JSON error body
        }
        if (errCode === "invalid_backup_passphrase") {
          setFieldError("backup.importInvalidPassphrase");
        } else if (errCode === "backup_passphrase_required") {
          setHasEncryptedKeys(true);
          setFieldError("backup.importPassphraseRequired");
        } else {
          notify({ variant: "error", titleKey: "backup.importError" });
        }
        return;
      }

      const data = (await response.json()) as ImportResponse;
      const counts = data.counts ?? {};
      const params = {
        jobs: counts.job_postings ?? counts.jobs ?? 0,
        facts: counts.rag_facts ?? counts.facts ?? 0,
        chats: counts.chat_sessions ?? counts.sessions ?? 0,
      };

      notify({
        variant: "success",
        titleKey: "backup.importSuccessReloading",
        params,
      });

      setSelectedFile(null);
      setHasEncryptedKeys(false);
      setImportPassphrase("");
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

      window.setTimeout(() => {
        window.location.reload();
      }, 600);
    } catch {
      notify({ variant: "error", titleKey: "backup.importError" });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-backup-modal-title"
    >
      <button
        type="button"
        aria-label={t("common.close")}
        onClick={() => {
          if (!exporting && !importing) onClose();
        }}
        className="fixed inset-0 bg-black/55"
      />

      <div
        className="relative z-10 flex max-h-[90vh] w-full max-w-[540px] flex-col overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
        style={{ boxShadow: "var(--shadow-lg)" }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="min-w-0">
            <h2
              id="workspace-backup-modal-title"
              className="font-display text-base font-semibold tracking-tight text-[var(--text-primary)]"
            >
              {t("backup.modalTitle")}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {t("backup.modalSubtitle")}
            </p>
          </div>
          <button
            type="button"
            disabled={exporting || importing}
            onClick={onClose}
            aria-label={t("common.close")}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Security Notice */}
          <div className="flex items-start gap-2.5 rounded-[var(--radius-sm)] border border-[var(--accent-primary)]/30 bg-[var(--accent-soft)] p-3 text-xs text-[var(--text-primary)]">
            <ShieldCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <p className="leading-relaxed">{t("backup.securityNotice")}</p>
          </div>

          {/* Export / Import Tabs */}
          <div
            role="tablist"
            aria-label={t("backup.modalTitle")}
            className="grid grid-cols-2 gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "export"}
              onClick={() => {
                setActiveTab("export");
                setFieldError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-[5px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                activeTab === "export"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Download
                className="h-3.5 w-3.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {t("backup.tabExport")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "import"}
              onClick={() => {
                setActiveTab("import");
                setFieldError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-[5px] px-3 py-1.5 text-xs font-medium transition-colors duration-150 ${
                activeTab === "import"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] font-semibold shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Upload
                className="h-3.5 w-3.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {t("backup.tabImport")}
            </button>
          </div>

          {activeTab === "export" ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleExport();
              }}
              className="space-y-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4"
            >
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                {t("backup.exportDesc")}
              </p>

              {/* Encrypted API Keys & Model Routing Option */}
              <div className="space-y-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={includeLlmKeys}
                    onChange={(event) => {
                      setIncludeLlmKeys(event.target.checked);
                      setFieldError(null);
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent-primary)]"
                  />
                  <span className="min-w-0">
                    <span className="block font-semibold text-[var(--text-primary)]">
                      {t("backup.includeLlmKeysLabel")}
                    </span>
                    <span className="mt-0.5 block leading-relaxed text-[var(--text-muted)]">
                      {t("backup.includeLlmKeysHint")}
                    </span>
                  </span>
                </label>

                {includeLlmKeys && (
                  <div className="pt-1">
                    <label
                      htmlFor="workspace-backup-export-passphrase"
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]"
                    >
                      <Lock
                        className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>{t("backup.passphraseLabel")}</span>
                    </label>
                    <div className="relative">
                      <input
                        id="workspace-backup-export-passphrase"
                        type={showExportPassphrase ? "text" : "password"}
                        minLength={MIN_PASSPHRASE_LENGTH}
                        autoComplete="new-password"
                        aria-invalid={fieldError === "backup.passphraseTooShort"}
                        value={exportPassphrase}
                        onChange={(event) => {
                          setExportPassphrase(event.target.value);
                          if (fieldError === "backup.passphraseTooShort") {
                            setFieldError(null);
                          }
                        }}
                        placeholder={t("backup.passphrasePlaceholder")}
                        className={`w-full rounded-[var(--radius-sm)] border bg-[var(--bg-canvas)] py-2 pl-3 pr-9 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none ${
                          fieldError === "backup.passphraseTooShort"
                            ? "border-[var(--status-danger)] focus:border-[var(--status-danger)]"
                            : "border-[var(--border-subtle)] focus:border-[var(--accent-primary)]"
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setShowExportPassphrase((prev) => !prev)
                        }
                        aria-label={
                          showExportPassphrase
                            ? t("backup.hidePassword")
                            : t("backup.showPassword")
                        }
                        aria-pressed={showExportPassphrase}
                        className="absolute inset-y-0 right-0 inline-flex w-9 items-center justify-center text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-primary)]"
                      >
                        {showExportPassphrase ? (
                          <EyeOff
                            className="h-4 w-4"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <Eye
                            className="h-4 w-4"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </div>
                    {fieldError === "backup.passphraseTooShort" && (
                      <p
                        role="alert"
                        className="mt-1.5 flex items-start gap-1.5 whitespace-pre-line text-xs font-medium text-[var(--status-danger)]"
                      >
                        <AlertCircle
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>{t(fieldError)}</span>
                      </p>
                    )}
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={
                  exporting ||
                  (includeLlmKeys &&
                    exportPassphrase.length < MIN_PASSPHRASE_LENGTH)
                }
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-55"
              >
                <Download
                  className="h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  {exporting ? t("backup.exporting") : t("backup.exportBtn")}
                </span>
              </button>
            </form>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleImport();
              }}
              className="space-y-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4"
            >
              <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                {t("backup.importDesc")}
              </p>

              {/* Import Mode */}
              <div>
                <span className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]">
                  {t("backup.importModeLabel")}
                </span>
                <div
                  role="group"
                  aria-label={t("backup.importModeLabel")}
                  className="grid grid-cols-1 gap-1.5 sm:grid-cols-2"
                >
                  <button
                    type="button"
                    aria-pressed={importMode === "merge"}
                    onClick={() => setImportMode("merge")}
                    className={`rounded-[var(--radius-sm)] border px-3 py-2 text-left text-xs font-medium transition-colors duration-150 ${
                      importMode === "merge"
                        ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)] font-semibold"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {t("backup.importModeMerge")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={importMode === "replace"}
                    onClick={() => setImportMode("replace")}
                    className={`rounded-[var(--radius-sm)] border px-3 py-2 text-left text-xs font-medium transition-colors duration-150 ${
                      importMode === "replace"
                        ? "border-[var(--status-warning)] bg-[var(--status-warning-soft)] text-[var(--status-warning)] font-semibold"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {t("backup.importModeReplace")}
                  </button>
                </div>
              </div>

              {/* File Picker */}
              <div>
                <label
                  htmlFor="workspace-backup-file"
                  className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]"
                >
                  {t("backup.importFileLabel")}
                </label>
                <input
                  ref={fileInputRef}
                  id="workspace-backup-file"
                  type="file"
                  accept=".json,application/json"
                  onChange={(event) => void handleFileChange(event)}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-3 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--accent-primary)] hover:bg-[var(--bg-surface-subtle)]"
                >
                  <FileJson
                    className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {selectedFile
                      ? selectedFile.name
                      : t("backup.importSelectFile")}
                  </span>
                </button>
              </div>

              {/* Conditional Backup Password Input when encrypted_llm_bundle is present */}
              {hasEncryptedKeys && (
                <div className="space-y-2 rounded-[var(--radius-sm)] border border-[var(--accent-primary)]/35 bg-[var(--bg-surface)] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-primary)]">
                    <KeyRound
                      className="h-3.5 w-3.5 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{t("backup.importEncryptedBadge")}</span>
                  </div>
                  <div>
                    <label
                      htmlFor="workspace-backup-import-passphrase"
                      className="mb-1.5 block text-xs font-medium text-[var(--text-primary)]"
                    >
                      {t("backup.importPassphraseLabel")}
                    </label>
                    <div className="relative">
                      <input
                        id="workspace-backup-import-passphrase"
                        type={showImportPassphrase ? "text" : "password"}
                        autoComplete="current-password"
                        aria-invalid={
                          fieldError === "backup.importInvalidPassphrase" ||
                          fieldError === "backup.importPassphraseRequired"
                        }
                        value={importPassphrase}
                        onChange={(event) => {
                          setImportPassphrase(event.target.value);
                          if (
                            fieldError === "backup.importPassphraseRequired" ||
                            fieldError === "backup.importInvalidPassphrase"
                          ) {
                            setFieldError(null);
                          }
                        }}
                        placeholder={t("backup.importPassphrasePlaceholder")}
                        className={`w-full rounded-[var(--radius-sm)] border bg-[var(--bg-canvas)] py-2 pl-3 pr-9 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none ${
                          fieldError === "backup.importInvalidPassphrase" ||
                          fieldError === "backup.importPassphraseRequired"
                            ? "border-[var(--status-danger)] focus:border-[var(--status-danger)]"
                            : "border-[var(--border-subtle)] focus:border-[var(--accent-primary)]"
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setShowImportPassphrase((prev) => !prev)
                        }
                        aria-label={
                          showImportPassphrase
                            ? t("backup.hidePassword")
                            : t("backup.showPassword")
                        }
                        aria-pressed={showImportPassphrase}
                        className="absolute inset-y-0 right-0 inline-flex w-9 items-center justify-center text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-primary)]"
                      >
                        {showImportPassphrase ? (
                          <EyeOff
                            className="h-4 w-4"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <Eye
                            className="h-4 w-4"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    </div>
                    {(fieldError === "backup.importInvalidPassphrase" ||
                      fieldError === "backup.importPassphraseRequired") && (
                      <p
                        role="alert"
                        className="mt-1.5 flex items-start gap-1.5 whitespace-pre-line text-xs font-medium text-[var(--status-danger)]"
                      >
                        <AlertCircle
                          className="mt-0.5 h-3.5 w-3.5 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>{t(fieldError)}</span>
                      </p>
                    )}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  importing ||
                  !selectedFile ||
                  (hasEncryptedKeys && !importPassphrase.trim())
                }
                className="inline-flex min-h-[38px] w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Upload
                  className="h-4 w-4 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  {importing ? t("backup.importing") : t("backup.importBtn")}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
