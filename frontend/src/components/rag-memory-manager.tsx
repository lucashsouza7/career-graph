"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { TopNav } from "@/components/top-nav";
import { formatFileSize, formatLocalTimestamp } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

interface ActiveProfile {
  id: string;
  filename: string;
  detected_language: string;
  file_size_bytes: number;
  created_at: string | null;
}

interface RagFact {
  id: string;
  category: string;
  content: string;
  context_note: string | null;
  source: string;
  created_at: string | null;
  updated_at: string | null;
}

interface FactsListResponse {
  facts: RagFact[];
  total: number;
  categories: string[];
  sources: string[];
  active_profile: ActiveProfile | null;
}

interface SemanticSearchResult {
  id: string;
  category: string;
  content: string;
  context_note: string | null;
  source: string;
  similarity_score: number;
}

interface SemanticSearchResponse {
  query: string;
  results: SemanticSearchResult[];
}

interface BackupImportResponse {
  mode: "merge" | "replace";
  facts_added: number;
  facts_skipped: number;
  facts_replaced: number;
  profile_restored: boolean;
  total_active_facts: number;
}

interface FeedbackMessage {
  kind: "success" | "error";
  text: string;
}

const MAX_BACKUP_BYTES = 10 * 1024 * 1024;
const CATEGORY_SUGGESTIONS = [
  "skill",
  "experience",
  "project",
  "metric",
  "education",
  "certification",
  "language",
  "preference",
] as const;

function extractErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") {
    return fallback;
  }
  const record = payload as Record<string, unknown>;
  if (typeof record.message === "string" && record.message.trim()) {
    return record.message;
  }
  if (typeof record.detail === "string" && record.detail.trim()) {
    return record.detail;
  }
  if (record.detail && typeof record.detail === "object") {
    if (Array.isArray(record.detail) && record.detail.length > 0) {
      const first = record.detail[0] as Record<string, unknown>;
      if (typeof first?.msg === "string") {
        return first.msg;
      }
    } else {
      const detailRecord = record.detail as Record<string, unknown>;
      if (typeof detailRecord.message === "string" && detailRecord.message.trim()) {
        return detailRecord.message;
      }
    }
  }
  return fallback;
}

async function apiRequest<T>(
  path: string,
  options?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T | null; error: string | null }> {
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
      return { ok: true, status: 204, data: null, error: null };
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        data: null,
        error: extractErrorMessage(
          payload,
          `Request failed with status ${response.status}.`,
        ),
      };
    }

    return { ok: true, status: response.status, data: payload as T, error: null };
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: null,
    };
  }
}

function parseFilenameFromHeader(header: string | null): string | null {
  if (!header) {
    return null;
  }
  const match = header.match(/filename="?([^";]+)"?/i);
  return match?.[1] ?? null;
}

function FeedbackBanner({ feedback }: { feedback: FeedbackMessage | null }) {
  if (!feedback) {
    return null;
  }
  const classes =
    feedback.kind === "success"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
      : "border-rose-500/30 bg-rose-500/10 text-rose-200";

  return (
    <div role="status" className={`rounded-lg border px-3.5 py-2.5 text-sm ${classes}`}>
      {feedback.text}
    </div>
  );
}

export function RagMemoryManager() {
  const { t } = useI18n();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  // Facts & Profile data
  const [facts, setFacts] = useState<RagFact[]>([]);
  const [totalFacts, setTotalFacts] = useState(0);
  const [categories, setCategories] = useState<string[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [activeProfile, setActiveProfile] = useState<ActiveProfile | null>(null);

  // Search & Filter state
  const [searchMode, setSearchMode] = useState<"keyword" | "semantic">("keyword");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedSource, setSelectedSource] = useState("");
  const [semanticResults, setSemanticResults] = useState<SemanticSearchResult[] | null>(
    null,
  );
  const [searching, setSearching] = useState(false);

  // Add Fact state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newCategory, setNewCategory] = useState("skill");
  const [newContent, setNewContent] = useState("");
  const [newContextNote, setNewContextNote] = useState("");
  const [savingNew, setSavingNew] = useState(false);

  // Inline Edit & Delete state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editContextNote, setEditContextNote] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Backup Export / Import state
  const [exporting, setExporting] = useState(false);
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [restoreProfile, setRestoreProfile] = useState(true);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [selectedFileSize, setSelectedFileSize] = useState<number>(0);
  const [parsedBackup, setParsedBackup] = useState<Record<string, unknown> | null>(null);
  const [importFileError, setImportFileError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<BackupImportResponse | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadFacts = useCallback(
    async (opts?: { category?: string; source?: string; q?: string }) => {
      setLoading(true);
      setLoadError(null);

      const params = new URLSearchParams();
      const cat = opts?.category ?? selectedCategory;
      const src = opts?.source ?? selectedSource;
      const query = opts?.q ?? (searchMode === "keyword" ? searchQuery : "");

      if (cat) params.set("category", cat);
      if (src) params.set("source", src);
      if (query.trim()) params.set("q", query.trim());

      const qs = params.toString();
      const res = await apiRequest<FactsListResponse>(
        `api/v1/rag/facts${qs ? `?${qs}` : ""}`,
      );

      setLoading(false);

      if (!res.ok || !res.data) {
        setLoadError(
          res.error ??
            (res.status === 0
              ? t("common.backendUnreachable")
              : t("memory.errLoadFacts")),
        );
        return;
      }

      setFacts(res.data.facts);
      setTotalFacts(res.data.total);
      setCategories(res.data.categories ?? []);
      setSources(res.data.sources ?? []);
      setActiveProfile(res.data.active_profile ?? null);
    },
    [selectedCategory, selectedSource, searchMode, searchQuery, t],
  );

  useEffect(() => {
    if (searchMode === "keyword") {
      setSemanticResults(null);
      void loadFacts({
        category: selectedCategory,
        source: selectedSource,
        q: searchQuery,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategory, selectedSource, searchMode]);

  async function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);

    if (searchMode === "keyword") {
      setSemanticResults(null);
      await loadFacts({
        category: selectedCategory,
        source: selectedSource,
        q: searchQuery,
      });
      return;
    }

    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSemanticResults(null);
      setFeedback({ kind: "error", text: t("memory.errSemanticEmpty") });
      return;
    }

    setSearching(true);
    const res = await apiRequest<SemanticSearchResponse>("api/v1/rag/search", {
      method: "POST",
      body: JSON.stringify({ query: trimmed, limit: 20 }),
    });
    setSearching(false);

    if (!res.ok || !res.data) {
      setFeedback({
        kind: "error",
        text:
          res.error ??
          (res.status === 0
            ? t("common.backendUnreachable")
            : t("memory.errSemanticFailed")),
      });
      return;
    }

    setSemanticResults(res.data.results);
  }

  function handleClearSearch() {
    setSearchQuery("");
    setSemanticResults(null);
    if (searchMode === "keyword") {
      void loadFacts({ category: selectedCategory, source: selectedSource, q: "" });
    }
  }

  async function handleAddFact(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);

    const category = newCategory.trim();
    const content = newContent.trim();
    const contextNote = newContextNote.trim();

    if (!category || !content) {
      setFeedback({ kind: "error", text: t("memory.errCategoryContentRequired") });
      return;
    }

    setSavingNew(true);
    const res = await apiRequest<RagFact>("api/v1/rag/facts", {
      method: "POST",
      body: JSON.stringify({
        category,
        content,
        context_note: contextNote || null,
      }),
    });
    setSavingNew(false);

    if (!res.ok) {
      setFeedback({
        kind: "error",
        text:
          res.error ??
          (res.status === 0 ? t("common.backendUnreachable") : t("memory.errSaveFact")),
      });
      return;
    }

    setNewContent("");
    setNewContextNote("");
    setShowAddForm(false);
    setSemanticResults(null);
    await loadFacts();
    setFeedback({ kind: "success", text: t("memory.factSaved") });
  }

  function startEdit(fact: RagFact) {
    setFeedback(null);
    setConfirmDeleteId(null);
    setEditingId(fact.id);
    setEditCategory(fact.category);
    setEditContent(fact.content);
    setEditContextNote(fact.context_note ?? "");
  }

  function cancelEdit() {
    setEditingId(null);
    setEditCategory("");
    setEditContent("");
    setEditContextNote("");
  }

  async function handleSaveEdit(factId: string) {
    setFeedback(null);
    const category = editCategory.trim();
    const content = editContent.trim();
    const contextNote = editContextNote.trim();

    if (!category || !content) {
      setFeedback({ kind: "error", text: t("memory.errEditEmpty") });
      return;
    }

    setSavingEdit(true);
    const res = await apiRequest<RagFact>(`api/v1/rag/facts/${factId}`, {
      method: "PATCH",
      body: JSON.stringify({
        category,
        content,
        context_note: contextNote || null,
      }),
    });
    setSavingEdit(false);

    if (!res.ok) {
      setFeedback({
        kind: "error",
        text:
          res.error ??
          (res.status === 0
            ? t("common.backendUnreachable")
            : t("memory.errUpdateFact")),
      });
      return;
    }

    cancelEdit();
    setSemanticResults(null);
    await loadFacts();
    setFeedback({ kind: "success", text: t("memory.factUpdated") });
  }

  async function handleDeleteFact(factId: string) {
    setFeedback(null);
    setDeletingId(factId);
    const res = await apiRequest<null>(`api/v1/rag/facts/${factId}`, {
      method: "DELETE",
    });
    setDeletingId(null);

    if (!res.ok) {
      setFeedback({
        kind: "error",
        text:
          res.error ??
          (res.status === 0
            ? t("common.backendUnreachable")
            : t("memory.errDeleteFact")),
      });
      return;
    }

    setConfirmDeleteId(null);
    if (semanticResults) {
      setSemanticResults((prev) => (prev ? prev.filter((item) => item.id !== factId) : null));
    }
    await loadFacts();
    setFeedback({ kind: "success", text: t("memory.factDeleted") });
  }

  async function handleExportJson() {
    setFeedback(null);
    setExporting(true);
    try {
      const response = await fetch("/api/backend/api/v1/rag/backup/export", {
        cache: "no-store",
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as unknown;
        setFeedback({
          kind: "error",
          text: extractErrorMessage(
            payload,
            t("memory.exportFailed", { status: response.status }),
          ),
        });
        return;
      }

      const blob = await response.blob();
      const today = new Date().toISOString().slice(0, 10);
      const filename =
        parseFilenameFromHeader(response.headers.get("content-disposition")) ??
        `careergraph-backup-${today}.json`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setFeedback({
        kind: "success",
        text: t("memory.exportSuccess", { filename }),
      });
    } catch {
      setFeedback({ kind: "error", text: t("memory.exportUnreachable") });
    } finally {
      setExporting(false);
    }
  }

  async function handleBackupFileChange(event: ChangeEvent<HTMLInputElement>) {
    setImportFileError(null);
    setImportSummary(null);
    setParsedBackup(null);
    setSelectedFileName(null);
    setSelectedFileSize(0);

    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    if (!file.name.toLowerCase().endsWith(".json")) {
      setImportFileError(t("memory.errInvalidJsonExt"));
      return;
    }

    if (file.size > MAX_BACKUP_BYTES) {
      setImportFileError(
        t("memory.errBackupTooLarge", { size: formatFileSize(file.size) }),
      );
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setImportFileError(t("memory.errBackupNotObject"));
        return;
      }
      setSelectedFileName(file.name);
      setSelectedFileSize(file.size);
      setParsedBackup(parsed as Record<string, unknown>);
    } catch {
      setImportFileError(t("memory.errBackupParse"));
    }
  }

  async function handleRunImport(event: FormEvent) {
    event.preventDefault();
    setImportFileError(null);
    setImportSummary(null);
    setFeedback(null);

    if (!parsedBackup) {
      setImportFileError(t("memory.errChooseBackup"));
      return;
    }

    setImporting(true);
    const res = await apiRequest<BackupImportResponse>("api/v1/rag/backup/import", {
      method: "POST",
      body: JSON.stringify({
        mode: importMode,
        restore_profile: restoreProfile,
        backup: parsedBackup,
      }),
    });
    setImporting(false);

    if (!res.ok || !res.data) {
      setImportFileError(
        res.error ??
          (res.status === 0
            ? t("common.backendUnreachable")
            : t("memory.errImportFailed")),
      );
      return;
    }

    setImportSummary(res.data);
    setParsedBackup(null);
    setSelectedFileName(null);
    setSelectedFileSize(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setSemanticResults(null);
    await loadFacts();
  }

  const displayedItems: Array<RagFact & { similarity_score?: number }> = semanticResults
    ? semanticResults
        .filter((item) => (!selectedCategory ? true : item.category === selectedCategory))
        .filter((item) => (!selectedSource ? true : item.source === selectedSource))
        .map((item) => {
          const match = facts.find((f) => f.id === item.id);
          return {
            id: item.id,
            category: item.category,
            content: item.content,
            context_note: item.context_note,
            source: item.source,
            created_at: match?.created_at ?? null,
            updated_at: match?.updated_at ?? null,
            similarity_score: item.similarity_score,
          };
        })
    : facts;

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-between px-6 py-12">
      <div className="space-y-6">
        <TopNav />

        {/* Header & Active Base CV Summary */}
        <section
          aria-label={t("memory.summaryAria")}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-white">{t("memory.title")}</h2>
              <p className="mt-1 text-sm text-slate-400">{t("memory.subtitle")}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportJson()}
                disabled={exporting}
                className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {exporting ? t("memory.exporting") : t("memory.exportJson")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowImportPanel((prev) => !prev);
                  setImportFileError(null);
                }}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-100 transition hover:bg-slate-700"
              >
                {showImportPanel ? t("memory.closeImport") : t("memory.importJson")}
              </button>
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-3 text-sm">
            {activeProfile ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-slate-200">
                  <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    {t("memory.activeBaseCv")}
                  </span>
                  <span className="font-medium text-white">{activeProfile.filename}</span>
                  <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-xs font-medium uppercase text-slate-300">
                    {activeProfile.detected_language || "en"}
                  </span>
                  <span className="text-xs text-slate-400">
                    {formatFileSize(activeProfile.file_size_bytes)}
                  </span>
                  {activeProfile.created_at && (
                    <span className="text-xs text-slate-400">
                      {t("memory.uploadedAt", {
                        ts: formatLocalTimestamp(activeProfile.created_at) ?? "—",
                      })}
                    </span>
                  )}
                </div>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                  {t("memory.storedFactsCount", { count: totalFacts })}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
                <span>{t("memory.noActiveCv")}</span>
                <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-200">
                  {t("memory.storedFactsCount", { count: totalFacts })}
                </span>
              </div>
            )}
          </div>

          {/* JSON Backup Import Panel */}
          {showImportPanel && (
            <form
              onSubmit={handleRunImport}
              className="mt-4 space-y-4 rounded-lg border border-slate-700 bg-slate-950/80 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-medium text-white">
                    {t("memory.importTitle")}
                  </h3>
                  <p className="text-xs text-slate-400">{t("memory.importDesc")}</p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="rag-backup-file"
                  className="block text-xs font-medium text-slate-300"
                >
                  {t("memory.backupFileLabel")}
                </label>
                <input
                  ref={fileInputRef}
                  id="rag-backup-file"
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void handleBackupFileChange(e)}
                  className="mt-1 block w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border file:border-slate-700 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-100 hover:file:bg-slate-700"
                />
                {selectedFileName && (
                  <p className="mt-1 text-xs text-emerald-300">
                    {t("memory.fileReady", {
                      name: selectedFileName,
                      size: formatFileSize(selectedFileSize),
                    })}
                  </p>
                )}
              </div>

              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-slate-300">
                  {t("memory.importMode")}
                </legend>
                <div className="flex flex-wrap gap-3">
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200">
                    <input
                      type="radio"
                      name="import-mode"
                      value="merge"
                      checked={importMode === "merge"}
                      onChange={() => setImportMode("merge")}
                      className="accent-sky-500"
                    />
                    <span>{t("memory.modeMerge")}</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-200">
                    <input
                      type="radio"
                      name="import-mode"
                      value="replace"
                      checked={importMode === "replace"}
                      onChange={() => setImportMode("replace")}
                      className="accent-amber-500"
                    />
                    <span>{t("memory.modeReplace")}</span>
                  </label>
                </div>
              </fieldset>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={restoreProfile}
                  onChange={(e) => setRestoreProfile(e.target.checked)}
                  className="accent-sky-500"
                />
                <span>{t("memory.restoreProfile")}</span>
              </label>

              {importFileError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
                >
                  {importFileError}
                </div>
              )}

              {importSummary && (
                <div
                  role="status"
                  className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"
                >
                  {t("memory.importComplete", {
                    mode: importSummary.mode,
                    added: importSummary.facts_added,
                    skipped: importSummary.facts_skipped,
                    replaced: importSummary.facts_replaced,
                    profileMsg: importSummary.profile_restored
                      ? t("memory.profileRestored")
                      : t("memory.profileUnchanged"),
                    total: importSummary.total_active_facts,
                  })}
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={importing || !parsedBackup}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-3.5 py-2 text-xs font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {importing ? t("memory.importing") : t("memory.runImport")}
                </button>
              </div>
            </form>
          )}
        </section>

        <FeedbackBanner feedback={feedback} />

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            {loadError}
          </div>
        )}

        {/* Search, Filter & Add Fact Bar */}
        <section
          aria-label={t("memory.searchSectionAria")}
          className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5 shadow-sm"
        >
          <form onSubmit={handleSearchSubmit} className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  searchMode === "keyword"
                    ? t("memory.keywordPlaceholder")
                    : t("memory.semanticPlaceholder")
                }
                aria-label={t("memory.searchAria")}
                className="min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
              <div
                role="group"
                aria-label={t("memory.searchModeAria")}
                className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setSearchMode("keyword")}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    searchMode === "keyword"
                      ? "bg-slate-800 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {t("memory.modeKeyword")}
                </button>
                <button
                  type="button"
                  onClick={() => setSearchMode("semantic")}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    searchMode === "semantic"
                      ? "bg-sky-500/20 text-sky-200"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {t("memory.modeSemantic")}
                </button>
              </div>
              <button
                type="submit"
                disabled={searching || loading}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-100 transition hover:bg-slate-700 disabled:opacity-50"
              >
                {searching ? t("common.searching") : t("common.search")}
              </button>
              {(searchQuery || semanticResults) && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="rounded-lg border border-slate-800 px-3 py-2 text-sm text-slate-400 transition hover:text-slate-200"
                >
                  {t("common.clear")}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={t("memory.filterCategoryAria")}
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
                >
                  <option value="">{t("memory.allCategories")}</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={t("memory.filterSourceAria")}
                  value={selectedSource}
                  onChange={(e) => setSelectedSource(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
                >
                  <option value="">{t("memory.allSources")}</option>
                  {sources.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setShowAddForm((prev) => !prev)}
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25"
              >
                {showAddForm ? t("common.cancel") : t("memory.addFactBtn")}
              </button>
            </div>
          </form>

          {/* Add Fact Form */}
          {showAddForm && (
            <form
              onSubmit={handleAddFact}
              className="space-y-3 border-t border-slate-800 pt-4"
            >
              <h3 className="text-sm font-medium text-white">
                {t("memory.addFactTitle")}
              </h3>
              <div>
                <label
                  htmlFor="new-fact-category"
                  className="block text-xs font-medium text-slate-300"
                >
                  {t("memory.categoryLabel")}
                </label>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {CATEGORY_SUGGESTIONS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNewCategory(preset)}
                      className={`rounded-full border px-2.5 py-0.5 text-xs transition ${
                        newCategory === preset
                          ? "border-sky-500/50 bg-sky-500/20 text-sky-200"
                          : "border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  id="new-fact-category"
                  type="text"
                  maxLength={64}
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder={t("memory.categoryPlaceholder")}
                  className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none sm:max-w-xs"
                />
              </div>

              <div>
                <label
                  htmlFor="new-fact-content"
                  className="block text-xs font-medium text-slate-300"
                >
                  {t("memory.factContentLabel", { count: newContent.length })}
                </label>
                <textarea
                  id="new-fact-content"
                  rows={3}
                  maxLength={4000}
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder={t("memory.factContentPlaceholder")}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="new-fact-context"
                  className="block text-xs font-medium text-slate-300"
                >
                  {t("memory.contextNoteLabel")}
                </label>
                <input
                  id="new-fact-context"
                  type="text"
                  maxLength={255}
                  value={newContextNote}
                  onChange={(e) => setNewContextNote(e.target.value)}
                  placeholder={t("memory.contextNotePlaceholder")}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={savingNew}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-4 py-2 text-xs font-medium text-emerald-100 transition hover:bg-emerald-500/30 disabled:opacity-50"
                >
                  {savingNew ? t("memory.savingEmbedding") : t("memory.saveFact")}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Facts List */}
        <section aria-label={t("memory.storedFactsAria")} className="space-y-3">
          {semanticResults && (
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                {t("memory.semanticMatches", {
                  count: displayedItems.length,
                  query: searchQuery.trim(),
                })}
              </span>
            </div>
          )}

          {loading ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
              {t("memory.loadingFacts")}
            </div>
          ) : displayedItems.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
              {totalFacts === 0 ? t("memory.emptyAll") : t("memory.emptyFiltered")}
            </div>
          ) : (
            displayedItems.map((fact) => {
              const isEditing = editingId === fact.id;
              const isConfirmingDelete = confirmDeleteId === fact.id;
              const displayTs = formatLocalTimestamp(fact.updated_at ?? fact.created_at);

              return (
                <article
                  key={fact.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 shadow-sm"
                >
                  {isEditing ? (
                    <div className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-medium text-slate-300">
                            {t("memory.categoryLabel")}
                          </label>
                          <input
                            type="text"
                            maxLength={64}
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-300">
                            {t("memory.contextNoteLabel")}
                          </label>
                          <input
                            type="text"
                            maxLength={255}
                            value={editContextNote}
                            onChange={(e) => setEditContextNote(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-300">
                          {t("memory.contentCounter", { count: editContent.length })}
                        </label>
                        <textarea
                          rows={3}
                          maxLength={4000}
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveEdit(fact.id)}
                          disabled={savingEdit}
                          className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:opacity-50"
                        >
                          {savingEdit ? t("common.saving") : t("memory.saveChanges")}
                        </button>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          disabled={savingEdit}
                          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-700"
                        >
                          {t("common.cancel")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-full border border-sky-500/30 bg-sky-500/15 px-2.5 py-0.5 text-xs font-medium text-sky-200">
                            {fact.category}
                          </span>
                          <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs text-slate-300">
                            {fact.source}
                          </span>
                          {typeof fact.similarity_score === "number" && (
                            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                              {t("onboarding.matchBadge", {
                                pct: `${Math.round(fact.similarity_score * 100)}%`,
                              })}
                            </span>
                          )}
                        </div>
                        {displayTs && (
                          <span className="text-xs text-slate-400">
                            {t("memory.updatedAt", { ts: displayTs })}
                          </span>
                        )}
                      </div>

                      <p className="whitespace-pre-wrap text-sm text-slate-100">
                        {fact.content}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="text-xs text-slate-400">
                          {fact.context_note ? (
                            <span>
                              {t("memory.contextPrefix", { note: fact.context_note })}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2">
                          {isConfirmingDelete ? (
                            <>
                              <span className="text-xs text-rose-300">
                                {t("memory.deleteConfirm")}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleDeleteFact(fact.id)}
                                disabled={deletingId === fact.id}
                                className="rounded-lg border border-rose-500/40 bg-rose-500/20 px-2.5 py-1 text-xs font-medium text-rose-200 transition hover:bg-rose-500/30 disabled:opacity-50"
                              >
                                {deletingId === fact.id
                                  ? t("common.deleting")
                                  : t("common.confirm")}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                disabled={deletingId === fact.id}
                                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700"
                              >
                                {t("common.cancel")}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => startEdit(fact)}
                                className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
                              >
                                {t("common.edit")}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(null);
                                  setConfirmDeleteId(fact.id);
                                }}
                                className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                              >
                                {t("common.delete")}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </section>
      </div>
    </main>
  );
}
