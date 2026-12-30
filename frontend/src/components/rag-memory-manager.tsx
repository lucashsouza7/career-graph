"use client";

import {
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Archive,
  Database,
  Download,
  Eye,
  FileText,
  Languages,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { BaseCvViewerModal } from "@/components/base-cv-viewer-modal";
import { formatFileSize, formatLocalTimestamp } from "@/lib/format";
import { type TranslationKey, useI18n } from "@/lib/i18n";
import { useToast } from "@/lib/toast";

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
  content_pt?: string | null;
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
  content_pt?: string | null;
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

interface TranslationModalState {
  open: boolean;
  running: boolean;
  stopped: boolean;
  current: number;
  total: number;
  translatedCount: number;
  failedCount: number;
  latestPreview: string | null;
}

const MAX_BACKUP_BYTES = 10 * 1024 * 1024;
const PAGE_SIZE = 50;

const CANONICAL_CATEGORIES: ReadonlyArray<{
  id: string;
  labelKey: TranslationKey;
}> = [
  { id: "experience", labelKey: "memory.cat.experience" },
  { id: "skill", labelKey: "memory.cat.skill" },
  { id: "metric", labelKey: "memory.cat.metric" },
  { id: "project", labelKey: "memory.cat.project" },
  { id: "education", labelKey: "memory.cat.education" },
  { id: "certification", labelKey: "memory.cat.certification" },
  { id: "language", labelKey: "memory.cat.language" },
  { id: "other", labelKey: "memory.cat.other" },
];

const CANONICAL_CATEGORY_MAP: Record<string, TranslationKey> = {
  experience: "memory.cat.experience",
  skill: "memory.cat.skill",
  metric: "memory.cat.metric",
  project: "memory.cat.project",
  education: "memory.cat.education",
  certification: "memory.cat.certification",
  language: "memory.cat.language",
  other: "memory.cat.other",
};

const CANONICAL_SOURCE_MAP: Record<string, TranslationKey> = {
  base_cv: "memory.source.base_cv",
  interview: "memory.source.interview",
  manual: "memory.source.manual",
  batch_hitl: "memory.source.batch_hitl",
  hitl: "memory.source.hitl",
};

async function apiRequest<T>(
  path: string,
  options?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T | null }> {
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
      return { ok: true, status: 204, data: null };
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    if (!response.ok) {
      return { ok: false, status: response.status, data: null };
    }

    return { ok: true, status: response.status, data: payload as T };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

function parseFilenameFromHeader(header: string | null): string | null {
  if (!header) return null;
  const match = header.match(/filename="?([^";]+)"?/i);
  return match?.[1] ?? null;
}

function formatCustomCategory(cat: string): string {
  return cat
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function RagMemoryManager() {
  const { t, locale } = useI18n();
  const { notify } = useToast();

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  // Facts & Profile data
  const [allFacts, setAllFacts] = useState<RagFact[]>([]);
  const [totalFacts, setTotalFacts] = useState(0);
  const [sources, setSources] = useState<string[]>([]);
  const [activeProfile, setActiveProfile] = useState<ActiveProfile | null>(
    null,
  );

  // Search & Filter state
  const [searchMode, setSearchMode] = useState<"keyword" | "semantic">(
    "keyword",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedSource, setSelectedSource] = useState("");
  const [semanticResults, setSemanticResults] = useState<
    SemanticSearchResult[] | null
  >(null);
  const [searching, setSearching] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  // Add Fact Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newCategory, setNewCategory] = useState("skill");
  const [newContent, setNewContent] = useState("");
  const [newContextNote, setNewContextNote] = useState("");
  const [savingNew, setSavingNew] = useState(false);

  // Edit Fact Modal state
  const [editingFact, setEditingFact] = useState<RagFact | null>(null);
  const [editCategory, setEditCategory] = useState("");
  const [editContent, setEditContent] = useState("");
  const [editContextNote, setEditContextNote] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete Confirmation state
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Active Base CV Viewer Modal state
  const [cvViewerOpen, setCvViewerOpen] = useState(false);

  // Backup & Restore Modal state
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [restoreProfile, setRestoreProfile] = useState(true);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [selectedFileSize, setSelectedFileSize] = useState<number>(0);
  const [parsedBackup, setParsedBackup] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [importFileErrorKey, setImportFileErrorKey] = useState<{
    key: TranslationKey;
    params?: Record<string, string | number>;
  } | null>(null);
  const [importing, setImporting] = useState(false);
  const [isDraggingBackup, setIsDraggingBackup] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Automatic Bilingual Translation Progress Modal state
  const [translationModal, setTranslationModal] =
    useState<TranslationModalState>({
      open: false,
      running: false,
      stopped: false,
      current: 0,
      total: 0,
      translatedCount: 0,
      failedCount: 0,
      latestPreview: null,
    });
  const translationAbortRef = useRef(false);
  const autoBackfillAttemptedRef = useRef(false);

  const getCategoryLabel = useCallback(
    (category: string): string => {
      const normalized = category.trim().toLowerCase();
      const key = CANONICAL_CATEGORY_MAP[normalized];
      return key ? t(key) : formatCustomCategory(category);
    },
    [t],
  );

  const getSourceLabel = useCallback(
    (source: string): string => {
      const normalized = source.trim().toLowerCase();
      const key = CANONICAL_SOURCE_MAP[normalized];
      return key ? t(key) : formatCustomCategory(source);
    },
    [t],
  );

  // Debounce keyword search by 150ms
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedKeyword(searchQuery.trim());
    }, 150);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Escape key closes open modals
  useEffect(() => {
    if (!addModalOpen && !editingFact && !backupModalOpen) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (!savingNew) setAddModalOpen(false);
        if (!savingEdit) setEditingFact(null);
        if (!importing && !exporting) setBackupModalOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    addModalOpen,
    editingFact,
    backupModalOpen,
    savingNew,
    savingEdit,
    importing,
    exporting,
  ]);

  const loadFacts = useCallback(
    async (opts?: { q?: string; source?: string }): Promise<RagFact[] | null> => {
      setLoading(true);
      setLoadFailed(false);

      const params = new URLSearchParams();
      const src = opts?.source ?? selectedSource;
      const query = opts?.q ?? (searchMode === "keyword" ? debouncedKeyword : "");
      if (src) params.set("source", src);
      if (query.trim()) params.set("q", query.trim());

      const qs = params.toString();
      const res = await apiRequest<FactsListResponse>(
        `api/v1/rag/facts${qs ? `?${qs}` : ""}`,
      );
      setLoading(false);

      if (!res.ok || !res.data) {
        setLoadFailed(true);
        notify({
          variant: "error",
          titleKey:
            res.status === 0
              ? "common.backendUnreachable"
              : "memory.errLoadFacts",
        });
        return null;
      }

      setAllFacts(res.data.facts);
      setTotalFacts(res.data.total);
      setSources(res.data.sources ?? []);
      setActiveProfile(res.data.active_profile ?? null);
      return res.data.facts;
    },
    [selectedSource, searchMode, debouncedKeyword, notify],
  );

  const translateFactsBatch = useCallback(
    async (
      factsToTranslate: RagFact[],
      sourceLocale?: "en" | "pt-BR",
    ): Promise<void> => {
      if (factsToTranslate.length === 0) return;

      translationAbortRef.current = false;
      const total = factsToTranslate.length;
      setTranslationModal({
        open: true,
        running: true,
        stopped: false,
        current: 0,
        total,
        translatedCount: 0,
        failedCount: 0,
        latestPreview: null,
      });

      let translatedCount = 0;
      let failedCount = 0;
      let llmUnavailable = false;

      for (let idx = 0; idx < total; idx += 1) {
        if (translationAbortRef.current) {
          break;
        }
        const fact = factsToTranslate[idx];
        setTranslationModal((prev) => ({
          ...prev,
          current: idx + 1,
        }));

        const res = await apiRequest<RagFact>(
          `api/v1/rag/facts/${fact.id}/translate`,
          {
            method: "POST",
            body: JSON.stringify(
              sourceLocale ? { source_locale: sourceLocale } : {},
            ),
          },
        );

        if (res.ok && res.data) {
          translatedCount += 1;
          const previewText =
            locale === "pt-BR"
              ? res.data.content_pt || res.data.content
              : res.data.content;
          setAllFacts((prev) =>
            prev.map((item) => (item.id === res.data!.id ? res.data! : item)),
          );
          setTranslationModal((prev) => ({
            ...prev,
            translatedCount,
            latestPreview: previewText,
          }));
        } else {
          failedCount += 1;
          setTranslationModal((prev) => ({
            ...prev,
            failedCount,
          }));
          if (res.status === 423 || res.status === 503 || res.status === 0) {
            llmUnavailable = true;
            break;
          }
        }
      }

      setTranslationModal((prev) => ({
        ...prev,
        open: false,
        running: false,
        stopped: translationAbortRef.current,
      }));

      if (llmUnavailable && translatedCount === 0) {
        notify({
          variant: "warning",
          titleKey: "memory.translatingUnavailable",
        });
      } else if (translatedCount > 0 && failedCount === 0) {
        notify({
          variant: "success",
          titleKey: "memory.translatingDone",
          params: { count: translatedCount },
        });
      } else if (translatedCount > 0) {
        notify({
          variant: "info",
          titleKey: "memory.translatingPartial",
          params: { done: translatedCount, total, failed: failedCount },
        });
      }
    },
    [locale, notify],
  );

  useEffect(() => {
    if (searchMode === "keyword") {
      setSemanticResults(null);
      setVisibleLimit(PAGE_SIZE);
      void loadFacts({ source: selectedSource, q: debouncedKeyword }).then(
        (facts) => {
          if (
            facts &&
            !autoBackfillAttemptedRef.current &&
            !selectedSource &&
            !debouncedKeyword
          ) {
            autoBackfillAttemptedRef.current = true;
            const untranslated = facts.filter(
              (f) => !f.content_pt || !f.content_pt.trim(),
            );
            if (untranslated.length > 0) {
              void translateFactsBatch(untranslated);
            }
          }
        },
      );
    }
  }, [
    searchMode,
    selectedSource,
    debouncedKeyword,
    loadFacts,
    translateFactsBatch,
  ]);

  // Compute category pill counts across active facts (or semantic results)
  const categoryPills = useMemo(() => {
    const baseList = semanticResults
      ? semanticResults.filter((item) =>
          selectedSource ? item.source === selectedSource : true,
        )
      : allFacts;

    const counts = new Map<string, number>();
    for (const item of baseList) {
      const normalized = item.category.trim().toLowerCase() || "other";
      counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
    }

    const pills: Array<{ id: string; label: string; count: number }> = [
      { id: "", label: t("memory.allCategories"), count: baseList.length },
    ];

    const seen = new Set<string>();
    for (const canonical of CANONICAL_CATEGORIES) {
      seen.add(canonical.id);
      pills.push({
        id: canonical.id,
        label: t(canonical.labelKey),
        count: counts.get(canonical.id) ?? 0,
      });
    }

    // Include any custom categories returned by the backend
    for (const [cat, count] of counts.entries()) {
      if (!seen.has(cat)) {
        pills.push({
          id: cat,
          label: formatCustomCategory(cat),
          count,
        });
      }
    }

    return pills;
  }, [allFacts, semanticResults, selectedSource, t]);

  const displayedItems = useMemo<
    Array<RagFact & { similarity_score?: number }>
  >(() => {
    const list: Array<RagFact & { similarity_score?: number }> = semanticResults
      ? semanticResults
          .filter((item) =>
            selectedSource ? item.source === selectedSource : true,
          )
          .map((item) => {
            const match = allFacts.find((f) => f.id === item.id);
            return {
              id: item.id,
              category: item.category,
              content: item.content,
              content_pt: item.content_pt ?? match?.content_pt ?? null,
              context_note: item.context_note,
              source: item.source,
              created_at: match?.created_at ?? null,
              updated_at: match?.updated_at ?? null,
              similarity_score: item.similarity_score,
            };
          })
      : allFacts;

    if (!selectedCategory) {
      return list;
    }
    return list.filter(
      (item) =>
        (item.category.trim().toLowerCase() || "other") === selectedCategory,
    );
  }, [allFacts, semanticResults, selectedCategory, selectedSource]);

  const visibleItems = useMemo(
    () => displayedItems.slice(0, visibleLimit),
    [displayedItems, visibleLimit],
  );

  async function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();

    if (searchMode === "keyword") {
      setSemanticResults(null);
      await loadFacts({ source: selectedSource, q: searchQuery });
      return;
    }

    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSemanticResults(null);
      notify({ variant: "warning", titleKey: "memory.errSemanticEmpty" });
      return;
    }

    setSearching(true);
    const res = await apiRequest<SemanticSearchResponse>("api/v1/rag/search", {
      method: "POST",
      body: JSON.stringify({ query: trimmed, limit: 25 }),
    });
    setSearching(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "memory.errSemanticFailed",
      });
      return;
    }

    setVisibleLimit(PAGE_SIZE);
    setSemanticResults(res.data.results);
  }

  function handleClearFilters() {
    setSearchQuery("");
    setDebouncedKeyword("");
    setSelectedCategory("");
    setSelectedSource("");
    setSemanticResults(null);
    setVisibleLimit(PAGE_SIZE);
    if (searchMode === "keyword") {
      void loadFacts({ source: "", q: "" });
    }
  }

  async function handleAddFact(event: FormEvent) {
    event.preventDefault();
    const category = newCategory.trim();
    const content = newContent.trim();
    const contextNote = newContextNote.trim();

    if (!category || !content) {
      notify({
        variant: "error",
        titleKey: "memory.errCategoryContentRequired",
      });
      return;
    }

    setSavingNew(true);
    const res = await apiRequest<RagFact>("api/v1/rag/facts", {
      method: "POST",
      body: JSON.stringify({
        category,
        content,
        content_pt: locale === "pt-BR" ? content : null,
        context_note: contextNote || null,
      }),
    });
    setSavingNew(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0 ? "common.backendUnreachable" : "memory.errSaveFact",
      });
      return;
    }

    setNewContent("");
    setNewContextNote("");
    setAddModalOpen(false);
    setSemanticResults(null);
    await loadFacts();
    await translateFactsBatch([res.data], locale);
  }

  function openEditModal(fact: RagFact) {
    setConfirmDeleteId(null);
    setEditingFact(fact);
    setEditCategory(fact.category);
    setEditContent(
      locale === "pt-BR" ? fact.content_pt || fact.content : fact.content,
    );
    setEditContextNote(fact.context_note ?? "");
  }

  async function handleSaveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editingFact) return;

    const category = editCategory.trim();
    const content = editContent.trim();
    const contextNote = editContextNote.trim();

    if (!category || !content) {
      notify({ variant: "error", titleKey: "memory.errEditEmpty" });
      return;
    }

    setSavingEdit(true);
    const patchBody =
      locale === "pt-BR"
        ? {
            category,
            content: editingFact.content,
            content_pt: content,
            context_note: contextNote || null,
          }
        : {
            category,
            content,
            context_note: contextNote || null,
          };
    const res = await apiRequest<RagFact>(`api/v1/rag/facts/${editingFact.id}`, {
      method: "PATCH",
      body: JSON.stringify(patchBody),
    });
    setSavingEdit(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "memory.errUpdateFact",
      });
      return;
    }

    setEditingFact(null);
    setSemanticResults(null);
    await loadFacts();
    await translateFactsBatch([res.data], locale);
  }

  async function handleDeleteFact(factId: string) {
    setDeletingId(factId);
    const res = await apiRequest<null>(`api/v1/rag/facts/${factId}`, {
      method: "DELETE",
    });
    setDeletingId(null);

    if (!res.ok) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "memory.errDeleteFact",
      });
      return;
    }

    setConfirmDeleteId(null);
    if (semanticResults) {
      setSemanticResults((prev) =>
        prev ? prev.filter((item) => item.id !== factId) : null,
      );
    }
    await loadFacts();
    notify({ variant: "success", titleKey: "memory.factDeleted" });
  }

  async function handleExportJson() {
    setExporting(true);
    try {
      const response = await fetch("/api/backend/api/v1/rag/backup/export", {
        cache: "no-store",
      });
      if (!response.ok) {
        notify({
          variant: "error",
          titleKey: "memory.exportFailed",
          params: { status: response.status },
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

      notify({
        variant: "success",
        titleKey: "memory.exportSuccess",
        params: { filename },
      });
    } catch {
      notify({ variant: "error", titleKey: "memory.exportUnreachable" });
    } finally {
      setExporting(false);
    }
  }

  async function processBackupFile(file: File | null | undefined) {
    setImportFileErrorKey(null);
    setParsedBackup(null);
    setSelectedFileName(null);
    setSelectedFileSize(0);

    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".json")) {
      setImportFileErrorKey({ key: "memory.errInvalidJsonExt" });
      return;
    }

    if (file.size > MAX_BACKUP_BYTES) {
      setImportFileErrorKey({
        key: "memory.errBackupTooLarge",
        params: { size: formatFileSize(file.size) },
      });
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        setImportFileErrorKey({ key: "memory.errBackupNotObject" });
        return;
      }
      setSelectedFileName(file.name);
      setSelectedFileSize(file.size);
      setParsedBackup(parsed as Record<string, unknown>);
    } catch {
      setImportFileErrorKey({ key: "memory.errBackupParse" });
    }
  }

  async function handleBackupFileChange(event: ChangeEvent<HTMLInputElement>) {
    await processBackupFile(event.target.files?.[0]);
  }

  function handleBackupDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDraggingBackup(false);
    void processBackupFile(event.dataTransfer.files?.[0]);
  }

  async function handleRunImport(event: FormEvent) {
    event.preventDefault();
    setImportFileErrorKey(null);

    if (!parsedBackup) {
      setImportFileErrorKey({ key: "memory.errChooseBackup" });
      return;
    }

    setImporting(true);
    const res = await apiRequest<BackupImportResponse>(
      "api/v1/rag/backup/import",
      {
        method: "POST",
        body: JSON.stringify({
          mode: importMode,
          restore_profile: restoreProfile,
          backup: parsedBackup,
        }),
      },
    );
    setImporting(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "memory.errImportFailed",
      });
      return;
    }

    setParsedBackup(null);
    setSelectedFileName(null);
    setSelectedFileSize(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    setSemanticResults(null);
    setBackupModalOpen(false);
    const refreshedFacts = await loadFacts();

    notify({
      variant: "success",
      titleKey: "memory.importComplete",
      params: {
        mode: res.data.mode,
        added: res.data.facts_added,
        skipped: res.data.facts_skipped,
        replaced: res.data.facts_replaced,
        profileMsg: res.data.profile_restored
          ? t("memory.profileRestored")
          : t("memory.profileUnchanged"),
        total: res.data.total_active_facts,
      },
    });

    if (refreshedFacts) {
      const untranslated = refreshedFacts.filter(
        (f) => !f.content_pt || !f.content_pt.trim(),
      );
      if (untranslated.length > 0) {
        await translateFactsBatch(untranslated);
      }
    }
  }

  const hasActiveFilters = Boolean(
    searchQuery.trim() || selectedCategory || selectedSource || semanticResults,
  );

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:py-8">
      {/* Clean Header + 2 Action Buttons */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
            {t("memory.title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("memory.subtitle")}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setImportFileErrorKey(null);
              setBackupModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <Archive className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t("memory.backupBtn")}</span>
          </button>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>{t("memory.addFactBtn")}</span>
          </button>
        </div>
      </div>

      {/* Compact Active Base CV & Count Strip */}
      <section
        aria-label={t("memory.summaryAria")}
        className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs"
      >
        {activeProfile ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-[var(--text-primary)]">
            <FileText
              className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="font-semibold text-[var(--text-muted)]">
              {t("memory.activeBaseCv")}
            </span>
            <span className="truncate font-semibold">
              {activeProfile.filename}
            </span>
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-[var(--text-muted)]">
              {activeProfile.detected_language || "en"}
            </span>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              {formatFileSize(activeProfile.file_size_bytes)}
            </span>
            {activeProfile.created_at && (
              <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                {t("memory.uploadedAt", {
                  ts: formatLocalTimestamp(activeProfile.created_at) ?? "",
                })}
              </span>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-[var(--text-muted)]">
            <Database className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{t("memory.noActiveCv")}</span>
          </div>
        )}

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {activeProfile && (
            <button
              type="button"
              onClick={() => setCvViewerOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <Eye
                className="h-3.5 w-3.5 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{t("baseCvViewer.openBtn")}</span>
            </button>
          )}

          <span
            className="shrink-0 rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums"
            style={{
              backgroundColor: "var(--status-success-soft)",
              color: "var(--status-success)",
            }}
          >
            {t("memory.storedFactsCount", { count: totalFacts })}
          </span>
        </div>
      </section>

      {/* Search & Filter Toolbar (CLS = 0) */}
      <section
        aria-label={t("memory.searchSectionAria")}
        className="mb-5 space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
      >
        <form
          onSubmit={handleSearchSubmit}
          className="flex flex-wrap items-center gap-2.5"
        >
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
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
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            />
          </div>

          {/* Keyword vs Semantic Toggle */}
          <div
            role="group"
            aria-label={t("memory.searchModeAria")}
            className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={searchMode === "keyword"}
              onClick={() => setSearchMode("keyword")}
              className={`rounded-[5px] px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                searchMode === "keyword"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {t("memory.modeKeyword")}
            </button>
            <button
              type="button"
              aria-pressed={searchMode === "semantic"}
              onClick={() => setSearchMode("semantic")}
              className={`inline-flex items-center gap-1 rounded-[5px] px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                searchMode === "semantic"
                  ? "bg-[var(--accent-soft)] text-[var(--accent-soft-text)] shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Sparkles className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
              <span>{t("memory.modeSemantic")}</span>
            </button>
          </div>

          {searchMode === "semantic" && (
            <button
              type="submit"
              disabled={searching}
              className="rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
            >
              {searching ? t("common.searching") : t("common.search")}
            </button>
          )}

          <select
            aria-label={t("memory.filterSourceAria")}
            value={selectedSource}
            onChange={(e) => setSelectedSource(e.target.value)}
            className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <option value="">{t("memory.allSources")}</option>
            {sources.map((src) => (
              <option key={src} value={src}>
                {getSourceLabel(src)}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              {t("common.clear")}
            </button>
          )}
        </form>

        {/* Horizontal Category Filter Pills with Counts */}
        <div
          role="group"
          aria-label={t("memory.filterCategoryAria")}
          className="flex flex-wrap items-center gap-1.5 pt-1"
        >
          {categoryPills.map((pill) => {
            const active = selectedCategory === pill.id;
            return (
              <button
                key={pill.id || "all"}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setSelectedCategory(pill.id);
                  setVisibleLimit(PAGE_SIZE);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                  active
                    ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] font-semibold text-[var(--accent-soft-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{pill.label}</span>
                <span className="font-mono text-[11px] tabular-nums opacity-80">
                  {pill.count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Facts List */}
      <section aria-label={t("memory.storedFactsAria")} className="space-y-3">
        {semanticResults && (
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span>
              {t("memory.semanticMatches", {
                count: displayedItems.length,
                query: searchQuery.trim(),
              })}
            </span>
          </div>
        )}

        {loading && allFacts.length === 0 ? (
          <div className="space-y-3" aria-hidden="true">
            {[1, 2, 3, 4].map((slot) => (
              <div
                key={slot}
                className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex gap-2">
                    <div className="h-5 w-20 rounded-full bg-[var(--bg-surface-subtle)]" />
                    <div className="h-5 w-16 rounded-full bg-[var(--bg-surface-subtle)]" />
                  </div>
                  <div className="h-4 w-36 rounded bg-[var(--bg-surface-subtle)]" />
                </div>
                <div className="mt-3 h-4 w-11/12 rounded bg-[var(--bg-surface-subtle)]" />
                <div className="mt-2 h-4 w-2/3 rounded bg-[var(--bg-surface-subtle)]" />
              </div>
            ))}
          </div>
        ) : loadFailed && allFacts.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
            <p className="text-sm text-[var(--text-muted)]">
              {t("memory.errLoadFacts")}
            </p>
            <button
              type="button"
              onClick={() => void loadFacts()}
              className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
            >
              {t("common.retry")}
            </button>
          </div>
        ) : displayedItems.length === 0 ? (
          <div className="flex flex-col items-center gap-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
            <p className="max-w-md text-sm text-[var(--text-muted)]">
              {totalFacts === 0
                ? t("memory.emptyAll")
                : t("memory.emptyFiltered")}
            </p>
            {totalFacts === 0 ? (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)]"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>{t("memory.addFactBtn")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBackupModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                >
                  <Archive className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{t("memory.backupBtn")}</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleClearFilters}
                className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
              >
                {t("memory.clearFilters")}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3">
              {visibleItems.map((fact) => {
                const isConfirmingDelete = confirmDeleteId === fact.id;
                const displayTs = formatLocalTimestamp(
                  fact.updated_at ?? fact.created_at,
                );

                return (
                  <article
                    key={fact.id}
                    className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 transition-colors duration-150 hover:border-[var(--border-strong)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-soft-text)]">
                          {getCategoryLabel(fact.category)}
                        </span>
                        <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                          {getSourceLabel(fact.source)}
                        </span>
                        {typeof fact.similarity_score === "number" && (
                          <span
                            className="rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums"
                            style={{
                              backgroundColor: "var(--status-success-soft)",
                              color: "var(--status-success)",
                            }}
                          >
                            {t("onboarding.matchBadge", {
                              pct: `${Math.round(fact.similarity_score * 100)}%`,
                            })}
                          </span>
                        )}
                      </div>

                      {displayTs && (
                        <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                          {displayTs}
                        </span>
                      )}
                    </div>

                    <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-primary)]">
                      {locale === "pt-BR"
                        ? fact.content_pt || fact.content
                        : fact.content}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                      <div className="min-w-0 flex-1 text-xs text-[var(--text-muted)]">
                        {fact.context_note
                          ? t("memory.contextPrefix", {
                              note: fact.context_note,
                            })
                          : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {isConfirmingDelete ? (
                          <>
                            <span
                              className="text-xs font-semibold"
                              style={{ color: "var(--status-danger)" }}
                            >
                              {t("memory.deleteConfirm")}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleDeleteFact(fact.id)}
                              disabled={deletingId === fact.id}
                              className="rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs font-semibold disabled:opacity-50"
                              style={{
                                backgroundColor: "var(--status-danger-soft)",
                                borderColor: "var(--status-danger)",
                                color: "var(--status-danger)",
                              }}
                            >
                              {deletingId === fact.id
                                ? t("common.deleting")
                                : t("common.confirm")}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              disabled={deletingId === fact.id}
                              className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)]"
                            >
                              {t("common.cancel")}
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(fact)}
                              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface)]"
                            >
                              <Pencil
                                className="h-3 w-3"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>{t("common.edit")}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(fact.id)}
                              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs font-semibold transition-opacity hover:opacity-90"
                              style={{
                                backgroundColor: "var(--status-danger-soft)",
                                borderColor: "var(--status-danger)",
                                color: "var(--status-danger)",
                              }}
                            >
                              <Trash2
                                className="h-3 w-3"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>{t("common.delete")}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Pagination / Load More (>50 facts) */}
            {displayedItems.length > visibleLimit && (
              <div className="flex flex-col items-center gap-2 pt-3">
                <p className="text-xs text-[var(--text-muted)]">
                  {t("memory.showingCount", {
                    shown: visibleItems.length,
                    total: displayedItems.length,
                  })}
                </p>
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
                >
                  {t("memory.loadMore", {
                    remaining: displayedItems.length - visibleLimit,
                  })}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* ADD FACT MODAL */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="presentation"
          onClick={(event) => {
            if (!savingNew && event.target === event.currentTarget) {
              setAddModalOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-fact-modal-title"
            className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
            style={{ boxShadow: "var(--shadow-md)" }}
          >
            <div className="flex items-start justify-between gap-3">
              <h2
                id="add-fact-modal-title"
                className="font-display text-lg font-semibold text-[var(--text-primary)]"
              >
                {t("memory.addFactTitle")}
              </h2>
              <button
                type="button"
                disabled={savingNew}
                onClick={() => setAddModalOpen(false)}
                aria-label={t("common.close")}
                className="rounded-[var(--radius-sm)] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleAddFact} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="new-fact-category"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  {t("memory.categoryLabel")}
                </label>
                <select
                  id="new-fact-category"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  {CANONICAL_CATEGORIES.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {t(preset.labelKey)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="new-fact-content"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  {t("memory.factContentLabel", { count: newContent.length })}
                </label>
                <textarea
                  id="new-fact-content"
                  rows={4}
                  maxLength={4000}
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder={t("memory.factContentPlaceholder")}
                  className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                />
              </div>

              <div>
                <label
                  htmlFor="new-fact-context"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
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
                  className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
                <button
                  type="button"
                  disabled={savingNew}
                  onClick={() => setAddModalOpen(false)}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="submit"
                  disabled={savingNew}
                  className="rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                >
                  {savingNew
                    ? t("memory.savingEmbedding")
                    : t("memory.saveFact")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT FACT MODAL */}
      {editingFact && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="presentation"
          onClick={(event) => {
            if (!savingEdit && event.target === event.currentTarget) {
              setEditingFact(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-fact-modal-title"
            className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
            style={{ boxShadow: "var(--shadow-md)" }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="edit-fact-modal-title"
                  className="font-display text-lg font-semibold text-[var(--text-primary)]"
                >
                  {t("memory.editFactTitle")}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {t("memory.editFactSubtitle")}
                </p>
              </div>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setEditingFact(null)}
                aria-label={t("common.close")}
                className="rounded-[var(--radius-sm)] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="edit-fact-category"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    {t("memory.categoryLabel")}
                  </label>
                  <select
                    id="edit-fact-category"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  >
                    {CANONICAL_CATEGORIES.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {t(preset.labelKey)}
                      </option>
                    ))}
                    {editCategory &&
                      !CANONICAL_CATEGORY_MAP[editCategory.trim().toLowerCase()] && (
                        <option value={editCategory}>
                          {formatCustomCategory(editCategory)}
                        </option>
                      )}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="edit-fact-context"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    {t("memory.contextNoteLabel")}
                  </label>
                  <input
                    id="edit-fact-context"
                    type="text"
                    maxLength={255}
                    value={editContextNote}
                    onChange={(e) => setEditContextNote(e.target.value)}
                    className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="edit-fact-content"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  {t("memory.contentCounter", { count: editContent.length })}
                </label>
                <textarea
                  id="edit-fact-content"
                  rows={4}
                  maxLength={4000}
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditingFact(null)}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                >
                  {t("common.cancel")}
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                >
                  {savingEdit ? t("common.saving") : t("memory.saveChanges")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BACKUP & RESTORE MODAL */}
      {backupModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="presentation"
          onClick={(event) => {
            if (
              !importing &&
              !exporting &&
              event.target === event.currentTarget
            ) {
              setBackupModalOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="backup-modal-title"
            className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
            style={{ boxShadow: "var(--shadow-md)" }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="backup-modal-title"
                  className="font-display text-lg font-semibold text-[var(--text-primary)]"
                >
                  {t("memory.backupModalTitle")}
                </h2>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {t("memory.backupModalDesc")}
                </p>
              </div>
              <button
                type="button"
                disabled={importing || exporting}
                onClick={() => setBackupModalOpen(false)}
                aria-label={t("common.close")}
                className="rounded-[var(--radius-sm)] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Zero-Secret Export Card */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                <div className="min-w-0 flex-1">
                  <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                    {t("memory.exportSectionTitle")}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {t("memory.exportSectionDesc")}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => void handleExportJson()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>
                    {exporting ? t("memory.exporting") : t("memory.exportJson")}
                  </span>
                </button>
              </div>

              {/* Restore / Import Form */}
              <form
                onSubmit={handleRunImport}
                className="space-y-4 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4"
              >
                <div>
                  <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                    {t("memory.importTitle")}
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    {t("memory.importDesc")}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="rag-backup-file"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    {t("memory.backupFileLabel")}
                  </label>
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingBackup(true);
                    }}
                    onDragLeave={() => setIsDraggingBackup(false)}
                    onDrop={handleBackupDrop}
                    className={`mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-[var(--radius-sm)] border-2 border-dashed px-4 py-5 text-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                      isDraggingBackup
                        ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent-primary)]"
                    }`}
                  >
                    <Upload
                      className="h-5 w-5 text-[var(--accent-primary)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <p className="mt-2 text-xs font-semibold text-[var(--text-primary)]">
                      {t("memory.importDropzoneTitle")}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                      {t("memory.importDropzoneHint")}
                    </p>
                    <input
                      ref={fileInputRef}
                      id="rag-backup-file"
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => void handleBackupFileChange(e)}
                      className="sr-only"
                    />
                  </div>
                  {selectedFileName && (
                    <p
                      className="mt-2 text-xs font-semibold"
                      style={{ color: "var(--status-success)" }}
                    >
                      {t("memory.fileReady", {
                        name: selectedFileName,
                        size: formatFileSize(selectedFileSize),
                      })}
                    </p>
                  )}
                </div>

                <fieldset className="space-y-2">
                  <legend className="text-xs font-semibold text-[var(--text-primary)]">
                    {t("memory.importMode")}
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    <label className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]">
                      <input
                        type="radio"
                        name="import-mode"
                        value="merge"
                        checked={importMode === "merge"}
                        onChange={() => setImportMode("merge")}
                        className="accent-[var(--accent-primary)]"
                      />
                      <span>{t("memory.modeMerge")}</span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]">
                      <input
                        type="radio"
                        name="import-mode"
                        value="replace"
                        checked={importMode === "replace"}
                        onChange={() => setImportMode("replace")}
                        className="accent-[var(--accent-primary)]"
                      />
                      <span>{t("memory.modeReplace")}</span>
                    </label>
                  </div>
                </fieldset>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={restoreProfile}
                    onChange={(e) => setRestoreProfile(e.target.checked)}
                    className="accent-[var(--accent-primary)]"
                  />
                  <span>{t("memory.restoreProfile")}</span>
                </label>

                {importFileErrorKey && (
                  <p
                    role="alert"
                    className="rounded-[var(--radius-sm)] border px-3 py-2 text-xs font-medium"
                    style={{
                      backgroundColor: "var(--status-danger-soft)",
                      borderColor: "var(--status-danger)",
                      color: "var(--status-danger)",
                    }}
                  >
                    {t(importFileErrorKey.key, importFileErrorKey.params)}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={importing || !parsedBackup}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>
                      {importing
                        ? t("memory.importing")
                        : t("memory.runImport")}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* BILINGUAL MEMORY TRANSLATION PROGRESS MODAL */}
      {translationModal.open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="memory-translation-modal-title"
            className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
            style={{ boxShadow: "var(--shadow-md)" }}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                <Languages className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h2
                  id="memory-translation-modal-title"
                  className="font-display text-base font-semibold text-[var(--text-primary)]"
                >
                  {t("memory.translatingTitle")}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {t("memory.translatingDesc")}
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between text-xs font-medium text-[var(--text-primary)]">
                <span className="inline-flex items-center gap-1.5">
                  <RefreshCw
                    className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  {t("memory.translatingProgress", {
                    current: Math.max(1, translationModal.current),
                    total: translationModal.total,
                  })}
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {translationModal.current}/{translationModal.total}
                </span>
              </div>

              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-subtle)]">
                <div
                  className="h-full rounded-full bg-[var(--accent-primary)] transition-all duration-200"
                  style={{
                    width: `${
                      translationModal.total > 0
                        ? Math.round(
                            (translationModal.current / translationModal.total) *
                              100,
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>

              {translationModal.latestPreview && (
                <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {t("memory.translatingLatest")}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--text-primary)]">
                    {translationModal.latestPreview}
                  </p>
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => {
                    translationAbortRef.current = true;
                  }}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                >
                  <Square className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                  <span>{t("memory.translatingStop")}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <BaseCvViewerModal
        open={cvViewerOpen}
        onClose={() => setCvViewerOpen(false)}
      />
    </main>
  );
}
