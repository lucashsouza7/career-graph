"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { TopNav } from "@/components/top-nav";
import { formatLocalTimestamp } from "@/lib/format";
import { type TranslationKey, useI18n } from "@/lib/i18n";

type ApplicationStatus = "generated" | "applied" | "interview" | "rejected";
type ViewMode = "table" | "kanban";

interface TrackerCounts {
  generated: number;
  applied: number;
  interview: number;
  rejected: number;
}

interface TrackerBatchOption {
  batch_id: string;
  created_at: string;
  total_items: number;
}

interface TrackerItem {
  run_id: string;
  job_id: string;
  batch_id: string | null;
  job_title: string | null;
  company: string | null;
  location: string | null;
  source_url: string | null;
  ats_platform: string;
  target_language: string;
  tailoring_level: string;
  recruiter_score: number | null;
  anti_hallucination_passed: boolean;
  parser_audit_passed: boolean;
  export_filename_stem: string | null;
  has_pdf: boolean;
  has_docx: boolean;
  has_markdown: boolean;
  has_cover_letter: boolean;
  has_recruiter_message: boolean;
  application_status: ApplicationStatus;
  tracker_notes: string | null;
  applied_at: string | null;
  status_updated_at: string | null;
  created_at: string;
  completed_at: string | null;
}

interface TrackerListResponse {
  total: number;
  counts: TrackerCounts;
  available_ats_platforms: string[];
  available_batches: TrackerBatchOption[];
  items: TrackerItem[];
}

interface FeedbackBanner {
  kind: "success" | "error";
  text: string;
}

const STATUSES: ReadonlyArray<ApplicationStatus> = [
  "generated",
  "applied",
  "interview",
  "rejected",
];

const STATUS_LABEL_KEYS: Record<ApplicationStatus, TranslationKey> = {
  generated: "tracker.status.generated",
  applied: "tracker.status.applied",
  interview: "tracker.status.interview",
  rejected: "tracker.status.rejected",
};

const STATUS_STYLES: Record<ApplicationStatus, string> = {
  generated: "border-slate-600 bg-slate-800/80 text-slate-200",
  applied: "border-sky-500/40 bg-sky-500/15 text-sky-200",
  interview: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
  rejected: "border-rose-500/40 bg-rose-500/15 text-rose-200",
};

const ATS_LABELS: Record<string, string> = {
  gupy: "Gupy",
  workday: "Workday",
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  linkedin: "LinkedIn",
  smartrecruiters: "SmartRecruiters",
  bamboohr: "BambooHR",
  icims: "iCIMS",
  indeed: "Indeed",
  glassdoor: "Glassdoor",
};

const MAX_NOTES_LENGTH = 2000;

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

function getSafeExternalUrl(url: string | null | undefined): string | null {
  if (!url) {
    return null;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function ApplicationTracker() {
  const { locale, t } = useI18n();
  const numberLocale = locale === "pt-BR" ? "pt-BR" : "en-US";

  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  // Data
  const [items, setItems] = useState<TrackerItem[]>([]);
  const [counts, setCounts] = useState<TrackerCounts>({
    generated: 0,
    applied: 0,
    interview: 0,
    rejected: 0,
  });
  const [availableAts, setAvailableAts] = useState<string[]>([]);
  const [availableBatches, setAvailableBatches] = useState<TrackerBatchOption[]>([]);

  // Filters
  const [searchInput, setSearchInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | ApplicationStatus>("");
  const [atsFilter, setAtsFilter] = useState("");
  const [batchFilter, setBatchFilter] = useState("");

  // Per-row status & notes editing
  const [updatingStatusRunId, setUpdatingStatusRunId] = useState<string | null>(null);
  const [editingNotesRunId, setEditingNotesRunId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [savingNotesRunId, setSavingNotesRunId] = useState<string | null>(null);

  const getAtsLabel = useCallback(
    (platform: string): string => {
      const normalized = platform.toLowerCase();
      if (normalized === "generic") {
        return t("common.ats.generic");
      }
      return ATS_LABELS[normalized] ?? platform;
    },
    [t],
  );

  const loadTracker = useCallback(
    async (opts?: {
      status?: "" | ApplicationStatus;
      ats?: string;
      batchId?: string;
      q?: string;
    }) => {
      setLoading(true);
      setLoadError(null);

      const st = opts?.status ?? statusFilter;
      const ats = opts?.ats ?? atsFilter;
      const batch = opts?.batchId ?? batchFilter;
      const query = opts?.q ?? appliedQuery;

      const params = new URLSearchParams();
      if (st) params.set("status", st);
      if (ats) params.set("ats_platform", ats);
      if (batch) params.set("batch_id", batch);
      if (query.trim()) params.set("q", query.trim());

      const qs = params.toString();
      try {
        const response = await fetch(
          `/api/backend/api/v1/tracker${qs ? `?${qs}` : ""}`,
          { cache: "no-store" },
        );
        const payload = (await response.json().catch(() => null)) as unknown;
        if (!response.ok || !payload || typeof payload !== "object") {
          setLoadError(extractErrorMessage(payload, t("tracker.loadError")));
          return;
        }
        const data = payload as TrackerListResponse;
        setItems(data.items ?? []);
        setCounts(
          data.counts ?? { generated: 0, applied: 0, interview: 0, rejected: 0 },
        );
        setAvailableAts(data.available_ats_platforms ?? []);
        setAvailableBatches(data.available_batches ?? []);
      } catch {
        setLoadError(t("common.backendUnreachable"));
      } finally {
        setLoading(false);
      }
    },
    [statusFilter, atsFilter, batchFilter, appliedQuery, t],
  );

  useEffect(() => {
    void loadTracker();
  }, [loadTracker]);

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    setAppliedQuery(searchInput.trim());
  }

  function handleClearFilters() {
    setSearchInput("");
    setAppliedQuery("");
    setStatusFilter("");
    setAtsFilter("");
    setBatchFilter("");
  }

  async function handleStatusChange(
    item: TrackerItem,
    nextStatus: ApplicationStatus,
  ) {
    if (nextStatus === item.application_status) {
      return;
    }
    setFeedback(null);
    setUpdatingStatusRunId(item.run_id);

    try {
      const response = await fetch(
        `/api/backend/api/v1/tracker/${encodeURIComponent(item.run_id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ application_status: nextStatus }),
          cache: "no-store",
        },
      );
      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok || !payload || typeof payload !== "object") {
        setFeedback({
          kind: "error",
          text: extractErrorMessage(payload, t("tracker.updateError")),
        });
        return;
      }

      const updated = payload as TrackerItem;
      const prevStatus = item.application_status;

      setCounts((prev) => ({
        ...prev,
        [prevStatus]: Math.max(0, prev[prevStatus] - 1),
        [updated.application_status]: prev[updated.application_status] + 1,
      }));

      setItems((prev) => {
        if (statusFilter && updated.application_status !== statusFilter) {
          return prev.filter((row) => row.run_id !== updated.run_id);
        }
        return prev.map((row) =>
          row.run_id === updated.run_id ? updated : row,
        );
      });

      setFeedback({
        kind: "success",
        text: t("tracker.statusUpdated", {
          status: t(STATUS_LABEL_KEYS[updated.application_status]),
        }),
      });
    } catch {
      setFeedback({ kind: "error", text: t("common.backendUnreachable") });
    } finally {
      setUpdatingStatusRunId(null);
    }
  }

  function startEditingNotes(item: TrackerItem) {
    setFeedback(null);
    setEditingNotesRunId(item.run_id);
    setNotesDraft(item.tracker_notes ?? "");
  }

  function cancelEditingNotes() {
    setEditingNotesRunId(null);
    setNotesDraft("");
  }

  async function handleSaveNotes(runId: string) {
    if (notesDraft.length > MAX_NOTES_LENGTH) {
      setFeedback({ kind: "error", text: t("tracker.notesTooLong") });
      return;
    }
    setFeedback(null);
    setSavingNotesRunId(runId);

    try {
      const response = await fetch(
        `/api/backend/api/v1/tracker/${encodeURIComponent(runId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tracker_notes: notesDraft.trim() }),
          cache: "no-store",
        },
      );
      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok || !payload || typeof payload !== "object") {
        setFeedback({
          kind: "error",
          text: extractErrorMessage(payload, t("tracker.notesError")),
        });
        return;
      }

      const updated = payload as TrackerItem;
      setItems((prev) =>
        prev.map((row) => (row.run_id === updated.run_id ? updated : row)),
      );
      cancelEditingNotes();
      setFeedback({ kind: "success", text: t("tracker.notesUpdated") });
    } catch {
      setFeedback({ kind: "error", text: t("common.backendUnreachable") });
    } finally {
      setSavingNotesRunId(null);
    }
  }

  const totalCount =
    counts.generated + counts.applied + counts.interview + counts.rejected;
  const hasActiveFilters = Boolean(
    appliedQuery || statusFilter || atsFilter || batchFilter,
  );

  function renderExportLinks(item: TrackerItem, compact = false) {
    const linkClass = compact
      ? "rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-medium uppercase text-slate-200 transition hover:border-emerald-400 hover:text-emerald-200"
      : "rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium uppercase text-slate-200 transition hover:border-emerald-400 hover:text-emerald-200";
    const deliveryClass = compact
      ? "rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-medium text-sky-200 transition hover:bg-sky-500/25"
      : "rounded-md border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-200 transition hover:bg-sky-500/25";

    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <Link
          href={`/delivery/${encodeURIComponent(item.run_id)}`}
          className={deliveryClass}
        >
          {t("tracker.deliveryLink")}
        </Link>
        {item.has_pdf && (
          <a
            href={`/api/backend/api/v1/tailor/runs/${encodeURIComponent(item.run_id)}/export/pdf`}
            download
            className={linkClass}
          >
            PDF
          </a>
        )}
        {item.has_docx && (
          <a
            href={`/api/backend/api/v1/tailor/runs/${encodeURIComponent(item.run_id)}/export/docx`}
            download
            className={linkClass}
          >
            DOCX
          </a>
        )}
        {item.has_markdown && (
          <a
            href={`/api/backend/api/v1/tailor/runs/${encodeURIComponent(item.run_id)}/export/md`}
            download
            className={linkClass}
          >
            MD
          </a>
        )}
      </div>
    );
  }

  function renderNotesEditor(item: TrackerItem) {
    const isEditing = editingNotesRunId === item.run_id;
    const isSaving = savingNotesRunId === item.run_id;

    if (isEditing) {
      return (
        <div className="mt-2 space-y-2 rounded-lg border border-slate-700 bg-slate-950 p-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>{t("tracker.notesLabel")}</span>
            <span>
              {t("tracker.notesCounter", {
                count: notesDraft.length.toLocaleString(numberLocale),
              })}
            </span>
          </div>
          <textarea
            rows={3}
            maxLength={MAX_NOTES_LENGTH}
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            disabled={isSaving}
            placeholder={t("tracker.notesPlaceholder")}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveNotes(item.run_id)}
              className="rounded-md border border-sky-500/40 bg-sky-500/20 px-2.5 py-1 text-[11px] font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:opacity-50"
            >
              {isSaving ? t("common.saving") : t("common.save")}
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={cancelEditingNotes}
              className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:bg-slate-700"
            >
              {t("common.cancel")}
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="mt-1.5 flex flex-wrap items-start justify-between gap-2 text-xs">
        {item.tracker_notes ? (
          <p className="whitespace-pre-wrap break-words text-slate-300">
            {item.tracker_notes}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => startEditingNotes(item)}
          className="shrink-0 text-[11px] font-medium text-sky-400 transition hover:text-sky-300"
        >
          {item.tracker_notes ? t("tracker.notesEdit") : t("tracker.notesAdd")}
        </button>
      </div>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-6 py-10">
      <div className="space-y-6">
        <TopNav />

        {/* Header & View Toggle */}
        <section className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-white">{t("tracker.title")}</h2>
            <p className="mt-1 text-sm text-slate-400">{t("tracker.subtitle")}</p>
          </div>

          <div
            role="group"
            aria-label={t("tracker.viewModeAria")}
            className="inline-flex rounded-lg border border-slate-700 bg-slate-900 p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewMode === "table"}
              onClick={() => setViewMode("table")}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition ${
                viewMode === "table"
                  ? "bg-sky-500/25 text-sky-100"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {t("tracker.viewTable")}
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "kanban"}
              onClick={() => setViewMode("kanban")}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition ${
                viewMode === "kanban"
                  ? "bg-sky-500/25 text-sky-100"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {t("tracker.viewKanban")}
            </button>
          </div>
        </section>

        {/* Summary KPI Cards */}
        <section
          aria-label={t("tracker.title")}
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <button
            type="button"
            onClick={() => setStatusFilter("")}
            className={`rounded-xl border p-4 text-left transition ${
              statusFilter === ""
                ? "border-sky-500/50 bg-slate-900"
                : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
            }`}
          >
            <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
              {t("tracker.kpi.total")}
            </div>
            <div className="mt-1.5 text-2xl font-semibold text-white">
              {totalCount.toLocaleString(numberLocale)}
            </div>
          </button>

          {STATUSES.map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() =>
                  setStatusFilter((prev) => (prev === status ? "" : status))
                }
                className={`rounded-xl border p-4 text-left transition ${
                  active
                    ? "border-sky-500/50 bg-slate-900"
                    : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    {t(`tracker.kpi.${status}` as TranslationKey)}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLES[status]}`}
                  >
                    {t(STATUS_LABEL_KEYS[status])}
                  </span>
                </div>
                <div className="mt-1.5 text-2xl font-semibold text-white">
                  {counts[status].toLocaleString(numberLocale)}
                </div>
              </button>
            );
          })}
        </section>

        {/* Filters Bar */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 shadow-sm">
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-wrap items-center gap-2.5"
          >
            <input
              type="text"
              maxLength={120}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t("tracker.searchPlaceholder")}
              aria-label={t("tracker.searchAria")}
              className="min-w-[200px] flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />

            <select
              aria-label={t("tracker.filterStatusAria")}
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "" | ApplicationStatus)
              }
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="">{t("tracker.filterStatusAll")}</option>
              {STATUSES.map((st) => (
                <option key={st} value={st}>
                  {t(STATUS_LABEL_KEYS[st])}
                </option>
              ))}
            </select>

            <select
              aria-label={t("tracker.filterAtsAria")}
              value={atsFilter}
              onChange={(e) => setAtsFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="">{t("tracker.filterAtsAll")}</option>
              {availableAts.map((ats) => (
                <option key={ats} value={ats}>
                  {getAtsLabel(ats)}
                </option>
              ))}
            </select>

            <select
              aria-label={t("tracker.filterBatchAria")}
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
            >
              <option value="">{t("tracker.filterBatchAll")}</option>
              {availableBatches.map((batch) => (
                <option key={batch.batch_id} value={batch.batch_id}>
                  {t("tracker.batchOption", {
                    shortId: batch.batch_id.slice(0, 8),
                    count: batch.total_items,
                  })}
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={loading}
              className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-100 transition hover:bg-sky-500/25 disabled:opacity-50"
            >
              {t("common.search")}
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:text-white"
              >
                {t("common.clear")}
              </button>
            )}

            <button
              type="button"
              onClick={() => void loadTracker()}
              disabled={loading}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
            >
              {loading ? t("common.refreshing") : t("common.refresh")}
            </button>
          </form>
        </section>

        {/* Feedback / Error Banners */}
        {feedback && (
          <div
            role="status"
            className={`rounded-lg border px-3.5 py-2.5 text-sm ${
              feedback.kind === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/30 bg-rose-500/10 text-rose-200"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            {loadError}
          </div>
        )}

        {/* Main Content: Loading / Empty / Table or Kanban */}
        {loading && items.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
            {t("tracker.loading")}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/40 p-10 text-center text-sm text-slate-400">
            {hasActiveFilters ? t("tracker.emptyFiltered") : t("tracker.emptyAll")}
          </div>
        ) : viewMode === "table" ? (
          <section className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70 shadow-sm">
            <table className="w-full min-w-[900px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-4 py-3 font-medium">{t("tracker.col.job")}</th>
                  <th className="px-3 py-3 font-medium">{t("tracker.col.ats")}</th>
                  <th className="px-3 py-3 font-medium">{t("tracker.col.batch")}</th>
                  <th className="px-3 py-3 font-medium">{t("tracker.col.lang")}</th>
                  <th className="px-3 py-3 font-medium">{t("tracker.col.score")}</th>
                  <th className="px-3 py-3 font-medium">{t("tracker.col.status")}</th>
                  <th className="px-3 py-3 font-medium">{t("tracker.col.updated")}</th>
                  <th className="px-4 py-3 text-right font-medium">
                    {t("tracker.col.actions")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {items.map((item) => {
                  const title = item.job_title?.trim() || t("tracker.untitledJob");
                  const company =
                    item.company?.trim() || t("tracker.unknownCompany");
                  const safeUrl = getSafeExternalUrl(item.source_url);
                  const updatedTs =
                    formatLocalTimestamp(
                      item.status_updated_at ?? item.completed_at ?? item.created_at,
                    ) ?? "—";
                  const appliedTs = formatLocalTimestamp(item.applied_at);
                  const isUpdating = updatingStatusRunId === item.run_id;

                  return (
                    <tr key={item.run_id} className="align-top hover:bg-slate-900/60">
                      <td className="max-w-xs px-4 py-3">
                        <div className="font-medium text-white">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:text-sky-300 hover:underline"
                            >
                              {title}
                            </a>
                          ) : (
                            title
                          )}
                        </div>
                        <div className="mt-0.5 text-slate-400">
                          {company}
                          {item.location ? ` · ${item.location}` : ""}
                        </div>
                        {(item.has_cover_letter || item.has_recruiter_message) && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {item.has_cover_letter && (
                              <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                                {t("tracker.hasCoverLetter")}
                              </span>
                            )}
                            {item.has_recruiter_message && (
                              <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                                {t("tracker.hasRecruiterMsg")}
                              </span>
                            )}
                          </div>
                        )}
                        {renderNotesEditor(item)}
                      </td>

                      <td className="px-3 py-3 text-slate-200">
                        <span className="rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px]">
                          {getAtsLabel(item.ats_platform)}
                        </span>
                      </td>

                      <td className="px-3 py-3 font-mono text-[11px] text-slate-400">
                        {item.batch_id ? (
                          <Link
                            href={`/batches?batchId=${encodeURIComponent(item.batch_id)}`}
                            className="text-sky-400 hover:underline"
                          >
                            #{item.batch_id.slice(0, 8)}
                          </Link>
                        ) : (
                          t("tracker.singleRun")
                        )}
                      </td>

                      <td className="px-3 py-3 uppercase text-slate-300">
                        {item.target_language}
                      </td>

                      <td className="px-3 py-3 font-medium text-slate-100">
                        {item.recruiter_score !== null
                          ? t("tracker.scoreBadge", { score: item.recruiter_score })
                          : "—"}
                      </td>

                      <td className="px-3 py-3">
                        <select
                          aria-label={t("tracker.statusSelectAria", { job: title })}
                          value={item.application_status}
                          disabled={isUpdating}
                          onChange={(e) =>
                            void handleStatusChange(
                              item,
                              e.target.value as ApplicationStatus,
                            )
                          }
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium focus:border-sky-500 focus:outline-none disabled:opacity-50 ${STATUS_STYLES[item.application_status]}`}
                        >
                          {STATUSES.map((st) => (
                            <option
                              key={st}
                              value={st}
                              className="bg-slate-950 text-slate-100"
                            >
                              {t(STATUS_LABEL_KEYS[st])}
                            </option>
                          ))}
                        </select>
                        {appliedTs && (
                          <div className="mt-1 text-[10px] text-slate-400">
                            {t("tracker.appliedAt", { ts: appliedTs })}
                          </div>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-3 font-mono text-[11px] text-slate-400">
                        {updatedTs}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex justify-end">
                          {renderExportLinks(item)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ) : (
          /* Kanban View: 4 columns */
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {STATUSES.map((columnStatus) => {
              const columnItems = items.filter(
                (item) => item.application_status === columnStatus,
              );
              return (
                <div
                  key={columnStatus}
                  className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/60 p-3.5"
                >
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[columnStatus]}`}
                    >
                      {t(STATUS_LABEL_KEYS[columnStatus])}
                    </span>
                    <span className="text-xs font-semibold text-slate-400">
                      {columnItems.length}
                    </span>
                  </div>

                  <div className="mt-3 space-y-3">
                    {columnItems.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-slate-800 px-3 py-6 text-center text-xs text-slate-500">
                        {t("tracker.kanbanEmpty")}
                      </p>
                    ) : (
                      columnItems.map((item) => {
                        const title =
                          item.job_title?.trim() || t("tracker.untitledJob");
                        const company =
                          item.company?.trim() || t("tracker.unknownCompany");
                        const updatedTs =
                          formatLocalTimestamp(
                            item.status_updated_at ??
                              item.completed_at ??
                              item.created_at,
                          ) ?? "—";
                        const isUpdating = updatingStatusRunId === item.run_id;

                        return (
                          <article
                            key={item.run_id}
                            className="space-y-2.5 rounded-lg border border-slate-800 bg-slate-950/80 p-3 shadow-sm"
                          >
                            <div>
                              <h3 className="text-sm font-medium text-white">
                                {title}
                              </h3>
                              <p className="text-xs text-slate-400">{company}</p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-slate-300">
                                {getAtsLabel(item.ats_platform)}
                              </span>
                              <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 uppercase text-slate-300">
                                {item.target_language}
                              </span>
                              {item.recruiter_score !== null && (
                                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-200">
                                  {t("tracker.scoreBadge", {
                                    score: item.recruiter_score,
                                  })}
                                </span>
                              )}
                            </div>

                            <div>
                              <select
                                aria-label={t("tracker.statusSelectAria", {
                                  job: title,
                                })}
                                value={item.application_status}
                                disabled={isUpdating}
                                onChange={(e) =>
                                  void handleStatusChange(
                                    item,
                                    e.target.value as ApplicationStatus,
                                  )
                                }
                                className="w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:border-sky-500 focus:outline-none disabled:opacity-50"
                              >
                                {STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {t(STATUS_LABEL_KEYS[st])}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {renderNotesEditor(item)}

                            <div className="border-t border-slate-800/80 pt-2">
                              {renderExportLinks(item, true)}
                              <div className="mt-1.5 font-mono text-[10px] text-slate-500">
                                {updatedTs}
                              </div>
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        )}
      </div>

      <footer className="mt-10 border-t border-slate-800/80 pt-5 text-xs text-slate-500">
        {t("common.footerPrivacyJobs")}
      </footer>
    </main>
  );
}
