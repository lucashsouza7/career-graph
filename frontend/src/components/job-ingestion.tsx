"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { TailorPanel } from "@/components/tailor-panel";
import { TopNav } from "@/components/top-nav";
import { formatLocalTimestamp } from "@/lib/format";
import { type TranslationKey, useI18n } from "@/lib/i18n";

interface AtsRules {
  display_name: string;
  layout_rules: string[];
  keyword_strategy: string;
  parser_notes: string;
  strict_single_column: boolean;
}

interface JobPostingSummary {
  id: string;
  source_url: string | null;
  resolved_url: string | null;
  ats_platform: string;
  ats_rules?: AtsRules | null;
  title: string | null;
  company: string | null;
  location: string | null;
  job_language: string;
  target_cv_language: string;
  language_override_reason?: string | null;
  ingestion_layer: string;
  status: string;
  block_reason: string | null;
  created_at: string;
  updated_at?: string;
}

interface JobPostingResponse extends JobPostingSummary {
  ats_rules: AtsRules;
  description_text: string | null;
  language_override_reason: string | null;
  updated_at: string;
}

interface FeedbackMessage {
  kind: "success" | "error";
  text: string;
}

const MIN_MANUAL_TEXT_CHARS = 40;
const MAX_MANUAL_TEXT_CHARS = 100_000;
const MAX_URL_CHARS = 2_048;

const ATS_PLATFORM_LABELS: Record<string, string> = {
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

const LAYER_KEYS: Record<string, TranslationKey> = {
  layer1_api: "jobs.layer.layer1_api",
  layer1_html: "jobs.layer.layer1_html",
  layer2_playwright: "jobs.layer.layer2_playwright",
  browser_extension: "jobs.layer.browser_extension",
  manual_paste: "jobs.layer.manual_paste",
  blocked: "jobs.layer.blocked",
};

const STATUS_KEYS: Record<string, TranslationKey> = {
  ingested: "jobs.status.ingested",
  needs_manual_paste: "jobs.status.needs_manual_paste",
  failed: "jobs.status.failed",
};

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

function getUrlHost(url: string | null | undefined): string | null {
  if (!url) {
    return null;
  }
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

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

async function apiJson<T>(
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

function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  const styles: Record<string, string> = {
    ingested: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    needs_manual_paste: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    failed: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  };
  const labelKey = STATUS_KEYS[status];

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        styles[status] ?? "border-slate-700 bg-slate-800 text-slate-300"
      }`}
    >
      {labelKey ? t(labelKey) : status}
    </span>
  );
}

export function JobIngestion() {
  const { locale, t } = useI18n();
  const numberLocale = locale === "pt-BR" ? "pt-BR" : "en-US";

  // Ingestion form state
  const [manualMode, setManualMode] = useState(false);
  const [jobUrl, setJobUrl] = useState("");
  const [directTitle, setDirectTitle] = useState("");
  const [directCompany, setDirectCompany] = useState("");
  const [directLocation, setDirectLocation] = useState("");
  const [directManualText, setDirectManualText] = useState("");
  const [ingestBusy, setIngestBusy] = useState(false);
  const [ingestFeedback, setIngestFeedback] = useState<FeedbackMessage | null>(null);

  // Active job detail state
  const [activeJob, setActiveJob] = useState<JobPostingResponse | null>(null);
  const [inspectBusyId, setInspectBusyId] = useState<string | null>(null);

  // Ethical fallback manual-paste form state
  const [fallbackTitle, setFallbackTitle] = useState("");
  const [fallbackCompany, setFallbackCompany] = useState("");
  const [fallbackLocation, setFallbackLocation] = useState("");
  const [fallbackText, setFallbackText] = useState("");
  const [fallbackBusy, setFallbackBusy] = useState(false);
  const [fallbackFeedback, setFallbackFeedback] = useState<FeedbackMessage | null>(null);

  // Recent jobs list state
  const [jobs, setJobs] = useState<JobPostingSummary[]>([]);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function getAtsLabel(platform: string, rules?: AtsRules | null): string {
    if (rules?.display_name) {
      return rules.display_name;
    }
    if (platform === "generic") {
      return t("common.ats.generic");
    }
    return ATS_PLATFORM_LABELS[platform] ?? platform;
  }

  function getLayerLabel(layer: string): string {
    const key = LAYER_KEYS[layer];
    return key ? t(key) : layer;
  }

  const loadJobs = useCallback(async () => {
    setJobsLoading(true);
    setJobsError(null);
    const res = await apiJson<{ jobs: JobPostingSummary[] }>("api/v1/jobs?limit=50");
    setJobsLoading(false);

    if (!res.ok || !res.data) {
      setJobsError(
        res.error ??
          (res.status === 0 ? t("common.backendUnreachable") : t("jobs.loadJobsError")),
      );
      return;
    }

    setJobs(res.data.jobs);
  }, [t]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  function syncFallbackFields(job: JobPostingResponse) {
    setFallbackTitle(job.title ?? "");
    setFallbackCompany(job.company ?? "");
    setFallbackLocation(job.location ?? "");
    setFallbackText("");
    setFallbackFeedback(null);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedJobId = params.get("jobId")?.trim();
    if (!requestedJobId || !/^[A-Za-z0-9-]+$/.test(requestedJobId)) {
      return;
    }

    let cancelled = false;
    async function loadSelectedJobFromQuery(targetId: string) {
      setInspectBusyId(targetId);
      const res = await apiJson<JobPostingResponse>(`api/v1/jobs/${targetId}`);
      if (cancelled) {
        return;
      }
      setInspectBusyId(null);
      if (res.ok && res.data) {
        setActiveJob(res.data);
        syncFallbackFields(res.data);
      } else if (res.error) {
        setJobsError(res.error);
      }
    }

    void loadSelectedJobFromQuery(requestedJobId);
    return () => {
      cancelled = true;
    };
  }, []);

  function upsertJobSummary(job: JobPostingResponse) {
    setJobs((prev) => {
      const nextSummary: JobPostingSummary = {
        id: job.id,
        source_url: job.source_url,
        resolved_url: job.resolved_url,
        ats_platform: job.ats_platform,
        ats_rules: job.ats_rules,
        title: job.title,
        company: job.company,
        location: job.location,
        job_language: job.job_language,
        target_cv_language: job.target_cv_language,
        language_override_reason: job.language_override_reason,
        ingestion_layer: job.ingestion_layer,
        status: job.status,
        block_reason: job.block_reason,
        created_at: job.created_at,
        updated_at: job.updated_at,
      };
      const remaining = prev.filter((item) => item.id !== job.id);
      return [nextSummary, ...remaining];
    });
  }

  async function handleIngestSubmit(event: FormEvent) {
    event.preventDefault();
    setIngestFeedback(null);

    if (manualMode) {
      const trimmedText = directManualText.trim();
      if (trimmedText.length < MIN_MANUAL_TEXT_CHARS) {
        setIngestFeedback({
          kind: "error",
          text: t("jobs.minCharsError", { min: MIN_MANUAL_TEXT_CHARS }),
        });
        return;
      }
      if (trimmedText.length > MAX_MANUAL_TEXT_CHARS) {
        setIngestFeedback({
          kind: "error",
          text: t("jobs.maxCharsError", {
            max: MAX_MANUAL_TEXT_CHARS.toLocaleString(numberLocale),
          }),
        });
        return;
      }

      setIngestBusy(true);
      const res = await apiJson<JobPostingResponse>("api/v1/jobs/ingest", {
        method: "POST",
        body: JSON.stringify({
          url: null,
          manual_text: trimmedText,
          title: directTitle.trim() || null,
          company: directCompany.trim() || null,
          location: directLocation.trim() || null,
        }),
      });
      setIngestBusy(false);

      if (!res.ok || !res.data) {
        setIngestFeedback({
          kind: "error",
          text:
            res.error ??
            (res.status === 0
              ? t("common.backendUnreachable")
              : t("jobs.saveManualError")),
        });
        return;
      }

      setActiveJob(res.data);
      syncFallbackFields(res.data);
      upsertJobSummary(res.data);
      setDirectTitle("");
      setDirectCompany("");
      setDirectLocation("");
      setDirectManualText("");
      setIngestFeedback({
        kind: "success",
        text: t("jobs.saveManualSuccess"),
      });
      return;
    }

    const trimmedUrl = jobUrl.trim();
    if (!trimmedUrl) {
      setIngestFeedback({ kind: "error", text: t("jobs.enterUrlError") });
      return;
    }
    if (trimmedUrl.length > MAX_URL_CHARS) {
      setIngestFeedback({
        kind: "error",
        text: t("jobs.maxUrlError", {
          max: MAX_URL_CHARS.toLocaleString(numberLocale),
        }),
      });
      return;
    }

    setIngestBusy(true);
    const res = await apiJson<JobPostingResponse>("api/v1/jobs/ingest", {
      method: "POST",
      body: JSON.stringify({
        url: trimmedUrl,
        manual_text: null,
        title: null,
        company: null,
        location: null,
      }),
    });
    setIngestBusy(false);

    if (!res.ok || !res.data) {
      setIngestFeedback({
        kind: "error",
        text:
          res.error ??
          (res.status === 0 ? t("common.backendUnreachable") : t("jobs.ingestError")),
      });
      return;
    }

    setActiveJob(res.data);
    syncFallbackFields(res.data);
    upsertJobSummary(res.data);

    if (res.data.status === "needs_manual_paste") {
      setIngestFeedback({ kind: "error", text: t("jobs.blockedNotice") });
    } else {
      setJobUrl("");
      setIngestFeedback({
        kind: "success",
        text: t("jobs.ingestedVia", {
          layer: getLayerLabel(res.data.ingestion_layer),
          ats: getAtsLabel(res.data.ats_platform, res.data.ats_rules),
        }),
      });
    }
  }

  async function handleFallbackPasteSubmit(event: FormEvent) {
    event.preventDefault();
    if (!activeJob) {
      return;
    }
    setFallbackFeedback(null);

    const trimmedText = fallbackText.trim();
    if (trimmedText.length < MIN_MANUAL_TEXT_CHARS) {
      setFallbackFeedback({
        kind: "error",
        text: t("jobs.minCharsError", { min: MIN_MANUAL_TEXT_CHARS }),
      });
      return;
    }
    if (trimmedText.length > MAX_MANUAL_TEXT_CHARS) {
      setFallbackFeedback({
        kind: "error",
        text: t("jobs.maxCharsError", {
          max: MAX_MANUAL_TEXT_CHARS.toLocaleString(numberLocale),
        }),
      });
      return;
    }

    setFallbackBusy(true);
    const res = await apiJson<JobPostingResponse>(
      `api/v1/jobs/${activeJob.id}/manual-paste`,
      {
        method: "POST",
        body: JSON.stringify({
          raw_text: trimmedText,
          title: fallbackTitle.trim() || null,
          company: fallbackCompany.trim() || null,
          location: fallbackLocation.trim() || null,
        }),
      },
    );
    setFallbackBusy(false);

    if (!res.ok || !res.data) {
      setFallbackFeedback({
        kind: "error",
        text:
          res.error ??
          (res.status === 0
            ? t("common.backendUnreachable")
            : t("jobs.saveFallbackError")),
      });
      return;
    }

    setActiveJob(res.data);
    upsertJobSummary(res.data);
    setFallbackText("");
    setIngestFeedback({ kind: "success", text: t("jobs.saveFallbackSuccess") });
  }

  async function handleInspectJob(jobId: string) {
    setInspectBusyId(jobId);
    setIngestFeedback(null);
    const res = await apiJson<JobPostingResponse>(`api/v1/jobs/${jobId}`);
    setInspectBusyId(null);

    if (!res.ok || !res.data) {
      setJobsError(
        res.error ??
          (res.status === 0
            ? t("common.backendUnreachable")
            : t("jobs.loadJobDetailError")),
      );
      return;
    }

    setActiveJob(res.data);
    syncFallbackFields(res.data);
  }

  async function handleDeleteJob(jobId: string) {
    setDeletingId(jobId);
    setJobsError(null);
    const res = await apiJson<null>(`api/v1/jobs/${jobId}`, {
      method: "DELETE",
    });
    setDeletingId(null);

    if (!res.ok) {
      setJobsError(
        res.error ??
          (res.status === 0
            ? t("common.backendUnreachable")
            : t("jobs.deleteJobError")),
      );
      return;
    }

    setJobs((prev) => prev.filter((item) => item.id !== jobId));
    if (activeJob?.id === jobId) {
      setActiveJob(null);
    }
  }

  const safeResolvedUrl = getSafeExternalUrl(
    activeJob?.resolved_url ?? activeJob?.source_url,
  );
  const hasLanguageOverride =
    Boolean(activeJob) &&
    activeJob!.job_language !== "unknown" &&
    activeJob!.target_cv_language !== "unknown" &&
    activeJob!.target_cv_language !== activeJob!.job_language;

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-between px-6 py-12">
      <div className="space-y-8">
        <TopNav />

        {/* Ingestion Form Card */}
        <section
          aria-label={t("jobs.formAria")}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-medium text-white">{t("jobs.title")}</h2>
              <p className="mt-1 text-sm text-slate-400">{t("jobs.subtitle")}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setManualMode((prev) => !prev);
                setIngestFeedback(null);
              }}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
            >
              {manualMode ? t("jobs.useUrlInstead") : t("jobs.pasteTextInstead")}
            </button>
          </div>

          <form onSubmit={handleIngestSubmit} className="mt-5 space-y-4">
            {!manualMode ? (
              <div>
                <label
                  htmlFor="job-url-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  {t("jobs.publicUrlLabel")}
                </label>
                <div className="mt-1.5 flex flex-col gap-2.5 sm:flex-row">
                  <input
                    id="job-url-input"
                    type="url"
                    value={jobUrl}
                    onChange={(event) => setJobUrl(event.target.value)}
                    placeholder="https://boards.greenhouse.io/company/jobs/12345"
                    disabled={ingestBusy}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={ingestBusy}
                    className="shrink-0 rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {ingestBusy ? t("jobs.ingestingBtn") : t("jobs.ingestBtn")}
                  </button>
                </div>
                <p className="mt-2 text-xs text-slate-500">{t("jobs.urlHelper")}</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="direct-title"
                      className="block text-xs font-medium text-slate-300"
                    >
                      {t("jobs.jobTitleOptional")}
                    </label>
                    <input
                      id="direct-title"
                      type="text"
                      value={directTitle}
                      onChange={(event) => setDirectTitle(event.target.value)}
                      placeholder={t("jobs.placeholderTitle")}
                      disabled={ingestBusy}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="direct-company"
                      className="block text-xs font-medium text-slate-300"
                    >
                      {t("jobs.companyOptional")}
                    </label>
                    <input
                      id="direct-company"
                      type="text"
                      value={directCompany}
                      onChange={(event) => setDirectCompany(event.target.value)}
                      placeholder={t("jobs.placeholderCompany")}
                      disabled={ingestBusy}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="direct-location"
                      className="block text-xs font-medium text-slate-300"
                    >
                      {t("jobs.locationOptional")}
                    </label>
                    <input
                      id="direct-location"
                      type="text"
                      value={directLocation}
                      onChange={(event) => setDirectLocation(event.target.value)}
                      placeholder={t("jobs.placeholderLocation")}
                      disabled={ingestBusy}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-60"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="direct-manual-text"
                    className="block text-xs font-medium text-slate-300"
                  >
                    {t("jobs.jobDescLabel")}
                  </label>
                  <textarea
                    id="direct-manual-text"
                    rows={6}
                    value={directManualText}
                    onChange={(event) => setDirectManualText(event.target.value)}
                    placeholder={t("jobs.jobDescPlaceholder")}
                    disabled={ingestBusy}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-60"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">
                    {t("jobs.charsProgress", {
                      current: directManualText.trim().length.toLocaleString(numberLocale),
                      max: MAX_MANUAL_TEXT_CHARS.toLocaleString(numberLocale),
                    })}
                  </span>
                  <button
                    type="submit"
                    disabled={ingestBusy}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {ingestBusy ? t("common.saving") : t("jobs.saveJobText")}
                  </button>
                </div>
              </div>
            )}

            {ingestFeedback && (
              <div
                role={ingestFeedback.kind === "error" ? "alert" : "status"}
                className={`rounded-lg border px-3.5 py-2.5 text-sm ${
                  ingestFeedback.kind === "success"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-200"
                }`}
              >
                {ingestFeedback.text}
              </div>
            )}
          </form>
        </section>

        {/* Ethical Fallback Card */}
        {activeJob && activeJob.status === "needs_manual_paste" && (
          <section
            aria-label={t("jobs.fallbackAria")}
            className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-6 shadow-sm"
          >
            <div className="space-y-2 border-b border-amber-500/20 pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-medium text-amber-100">
                  {t("jobs.fallbackTitle")}
                </h3>
                <StatusBadge status={activeJob.status} />
              </div>
              <p className="text-sm text-amber-100/90">
                {activeJob.block_reason || t("jobs.fallbackDefaultReason")}
              </p>
              <p className="text-xs text-amber-200/80">
                {t("jobs.fallbackExplanation", {
                  ats: getAtsLabel(activeJob.ats_platform, activeJob.ats_rules),
                })}
              </p>
            </div>

            <form onSubmit={handleFallbackPasteSubmit} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="fallback-title"
                    className="block text-xs font-medium text-amber-100"
                  >
                    {t("jobs.jobTitleOptional")}
                  </label>
                  <input
                    id="fallback-title"
                    type="text"
                    value={fallbackTitle}
                    onChange={(event) => setFallbackTitle(event.target.value)}
                    placeholder={t("jobs.placeholderFallbackTitle")}
                    disabled={fallbackBusy}
                    className="mt-1 w-full rounded-lg border border-amber-500/30 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none disabled:opacity-60"
                  />
                </div>
                <div>
                  <label
                    htmlFor="fallback-company"
                    className="block text-xs font-medium text-amber-100"
                  >
                    {t("jobs.companyOptional")}
                  </label>
                  <input
                    id="fallback-company"
                    type="text"
                    value={fallbackCompany}
                    onChange={(event) => setFallbackCompany(event.target.value)}
                    placeholder={t("jobs.placeholderFallbackCompany")}
                    disabled={fallbackBusy}
                    className="mt-1 w-full rounded-lg border border-amber-500/30 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none disabled:opacity-60"
                  />
                </div>
                <div>
                  <label
                    htmlFor="fallback-location"
                    className="block text-xs font-medium text-amber-100"
                  >
                    {t("jobs.locationOptional")}
                  </label>
                  <input
                    id="fallback-location"
                    type="text"
                    value={fallbackLocation}
                    onChange={(event) => setFallbackLocation(event.target.value)}
                    placeholder={t("jobs.placeholderFallbackLocation")}
                    disabled={fallbackBusy}
                    className="mt-1 w-full rounded-lg border border-amber-500/30 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="fallback-raw-text"
                  className="block text-xs font-medium text-amber-100"
                >
                  {t("jobs.pastedJobDescLabel")}
                </label>
                <textarea
                  id="fallback-raw-text"
                  rows={6}
                  value={fallbackText}
                  onChange={(event) => setFallbackText(event.target.value)}
                  placeholder={t("jobs.jobDescPlaceholder")}
                  disabled={fallbackBusy}
                  className="mt-1 w-full rounded-lg border border-amber-500/30 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none disabled:opacity-60"
                />
              </div>

              {fallbackFeedback && (
                <div
                  role={fallbackFeedback.kind === "error" ? "alert" : "status"}
                  className={`rounded-lg border px-3.5 py-2.5 text-sm ${
                    fallbackFeedback.kind === "success"
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                      : "border-rose-500/30 bg-rose-500/10 text-rose-200"
                  }`}
                >
                  {fallbackFeedback.text}
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-amber-200/80">
                  {t("jobs.charsCount", {
                    count: fallbackText.trim().length.toLocaleString(numberLocale),
                  })}
                </span>
                <button
                  type="submit"
                  disabled={fallbackBusy}
                  className="rounded-lg border border-amber-400/50 bg-amber-500/20 px-4 py-2 text-sm font-medium text-amber-100 transition hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {fallbackBusy ? t("common.saving") : t("jobs.saveFallbackBtn")}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Active Job Result Card */}
        {activeJob && (
          <section
            aria-label={t("jobs.activeJobAria")}
            className="space-y-5 rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-medium text-white">
                    {activeJob.title || t("jobs.untitledJob")}
                  </h3>
                  <StatusBadge status={activeJob.status} />
                </div>
                <p className="text-sm text-slate-300">
                  {[activeJob.company, activeJob.location].filter(Boolean).join(" • ") ||
                    t("jobs.companyLocationUnspecified")}
                </p>
                {safeResolvedUrl && (
                  <p className="text-xs text-slate-400">
                    {t("jobs.resolvedUrl")}{" "}
                    <a
                      href={safeResolvedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="break-all text-sky-400 hover:text-sky-300 hover:underline"
                    >
                      {safeResolvedUrl}
                    </a>
                  </p>
                )}
              </div>

              <span className="text-xs text-slate-400">
                {t("jobs.ingestedAt")}{" "}
                <code className="text-slate-300">
                  {formatLocalTimestamp(activeJob.created_at) ?? "—"}
                </code>
              </span>
            </div>

            {/* Metadata Badges */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-medium text-sky-200">
                <span>
                  {t("jobs.atsPrefix", {
                    ats: getAtsLabel(activeJob.ats_platform, activeJob.ats_rules),
                  })}
                </span>
                <code className="text-[11px] text-sky-300/80">
                  ({activeJob.ats_platform})
                </code>
              </span>

              <span
                className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${
                  activeJob.ingestion_layer === "browser_extension"
                    ? "border-violet-500/40 bg-violet-500/15 text-violet-200"
                    : "border-slate-700 bg-slate-800 text-slate-200"
                }`}
              >
                {getLayerLabel(activeJob.ingestion_layer)}
              </span>

              <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-200">
                {t("jobs.jobLanguage", { lang: activeJob.job_language })}
              </span>

              <span
                className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${
                  hasLanguageOverride
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                    : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                }`}
              >
                {t("jobs.targetCvLanguage", { lang: activeJob.target_cv_language })}
              </span>
            </div>

            {hasLanguageOverride && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                <span className="font-medium">{t("jobs.languageOverrideTitle")}</span>{" "}
                {activeJob.language_override_reason ||
                  t("jobs.languageOverrideFallback", {
                    jobLang: activeJob.job_language,
                    targetLang: activeJob.target_cv_language,
                  })}
              </div>
            )}

            {/* Tailor CV Panel (Agents 1-4 + Downloads) */}
            {activeJob.status === "ingested" && (
              <TailorPanel jobId={activeJob.id} />
            )}

            {/* ATS Rules Profile */}
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <h4 className="text-sm font-medium text-white">
                  {t("jobs.atsRulesTitle", { name: activeJob.ats_rules.display_name })}
                </h4>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    activeJob.ats_rules.strict_single_column
                      ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                      : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                  }`}
                >
                  {activeJob.ats_rules.strict_single_column
                    ? t("jobs.strictSingleColumn")
                    : t("jobs.standardLayout")}
                </span>
              </div>

              <dl className="mt-3 space-y-3 text-xs">
                <div>
                  <dt className="font-medium text-slate-300">
                    {t("jobs.keywordStrategy")}
                  </dt>
                  <dd className="mt-0.5 text-slate-400">
                    {activeJob.ats_rules.keyword_strategy}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-300">{t("jobs.parserNotes")}</dt>
                  <dd className="mt-0.5 text-slate-400">
                    {activeJob.ats_rules.parser_notes}
                  </dd>
                </div>
                {activeJob.ats_rules.layout_rules.length > 0 && (
                  <div>
                    <dt className="font-medium text-slate-300">{t("jobs.layoutRules")}</dt>
                    <dd className="mt-1">
                      <ul className="list-disc space-y-1 pl-4 text-slate-400">
                        {activeJob.ats_rules.layout_rules.map((rule, index) => (
                          <li key={index}>{rule}</li>
                        ))}
                      </ul>
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {/* Clean Job Description Preview */}
            {activeJob.description_text && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h4 className="text-sm font-medium text-white">
                    {t("jobs.cleanDescTitle")}
                  </h4>
                  <span className="text-xs text-slate-500">
                    {t("jobs.charsCount", {
                      count: activeJob.description_text.length.toLocaleString(
                        numberLocale,
                      ),
                    })}
                  </span>
                </div>
                <div className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950 p-4 text-xs leading-relaxed text-slate-300">
                  {activeJob.description_text}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Recent Ingested Jobs List */}
        <section
          aria-label={t("jobs.recentJobsAria")}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-medium text-white">
                {t("jobs.recentJobsTitle")}
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {t("jobs.recentJobsSubtitle")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadJobs()}
              disabled={jobsLoading}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {jobsLoading ? t("common.refreshing") : t("common.refresh")}
            </button>
          </div>

          {jobsError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200"
            >
              {jobsError}
            </div>
          )}

          {jobsLoading && jobs.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">{t("jobs.loadingRecent")}</p>
          ) : jobs.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">{t("jobs.noRecentJobs")}</p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-800/80">
              {jobs.map((job) => {
                const host = getUrlHost(job.resolved_url ?? job.source_url);
                const displayTitle =
                  job.title ||
                  (host ? t("jobs.jobFromHost", { host }) : t("jobs.manualPasteJob"));
                const isSelected = activeJob?.id === job.id;

                return (
                  <li
                    key={job.id}
                    className={`flex flex-wrap items-center justify-between gap-3 py-3.5 ${
                      isSelected ? "rounded-lg bg-slate-800/40 px-3 -mx-3" : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-slate-100">
                          {displayTitle}
                        </span>
                        {job.company && (
                          <span className="text-xs text-slate-400">
                            — {job.company}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-200">
                          {getAtsLabel(job.ats_platform, job.ats_rules)}
                        </span>
                        <StatusBadge status={job.status} />
                        {job.ingestion_layer === "browser_extension" && (
                          <span className="rounded-full border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[11px] font-medium text-violet-200">
                            {t("jobs.layer.browser_extension")}
                          </span>
                        )}
                        <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                          {t("jobs.cvLangBadge", { lang: job.target_cv_language })}
                        </span>
                        <span className="text-slate-500">
                          {formatLocalTimestamp(job.created_at) ?? "—"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleInspectJob(job.id)}
                        disabled={inspectBusyId === job.id}
                        className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {inspectBusyId === job.id
                          ? t("common.loading")
                          : job.status === "needs_manual_paste"
                            ? t("jobs.pasteTextBtn")
                            : t("jobs.inspectBtn")}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteJob(job.id)}
                        disabled={deletingId === job.id}
                        aria-label={t("jobs.deleteAria", { title: displayTitle })}
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {deletingId === job.id ? "..." : t("common.delete")}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <footer className="mt-10 border-t border-slate-800/80 pt-5 text-xs text-slate-500">
        {t("common.footerPrivacyJobs")}
      </footer>
    </main>
  );
}
