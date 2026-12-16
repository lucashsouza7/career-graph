"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { TailorPanel } from "@/components/tailor-panel";
import { TopNav } from "@/components/top-nav";
import { formatLocalTimestamp } from "@/lib/format";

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
  generic: "Generic ATS",
};

const LAYER_LABELS: Record<string, string> = {
  layer1_api: "Layer 1: Public API",
  layer1_html: "Layer 1: Static HTML",
  layer2_playwright: "Layer 2: Headless Browser",
  browser_extension: "Browser Extension",
  manual_paste: "Manual Paste",
  blocked: "Paused (Manual Paste Needed)",
};

function getAtsLabel(platform: string, rules?: AtsRules | null): string {
  if (rules?.display_name) {
    return rules.display_name;
  }
  return ATS_PLATFORM_LABELS[platform] ?? platform;
}

function getLayerLabel(layer: string): string {
  return LAYER_LABELS[layer] ?? layer;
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
      error: "Could not reach the backend API. Check that the backend container is running.",
    };
  }
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    ingested: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    needs_manual_paste: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    failed: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  };
  const labels: Record<string, string> = {
    ingested: "Ingested",
    needs_manual_paste: "Needs Paste",
    failed: "Failed",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        styles[status] ?? "border-slate-700 bg-slate-800 text-slate-300"
      }`}
    >
      {labels[status] ?? status}
    </span>
  );
}

export function JobIngestion() {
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

  const loadJobs = useCallback(async () => {
    setJobsLoading(true);
    setJobsError(null);
    const res = await apiJson<{ jobs: JobPostingSummary[] }>("api/v1/jobs?limit=50");
    setJobsLoading(false);

    if (!res.ok || !res.data) {
      setJobsError(res.error ?? "Could not load recent jobs.");
      return;
    }

    setJobs(res.data.jobs);
  }, []);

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
          text: `Paste at least ${MIN_MANUAL_TEXT_CHARS} characters of the job description.`,
        });
        return;
      }
      if (trimmedText.length > MAX_MANUAL_TEXT_CHARS) {
        setIngestFeedback({
          kind: "error",
          text: `Job description exceeds the ${MAX_MANUAL_TEXT_CHARS.toLocaleString("en-US")} character limit.`,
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
          text: res.error ?? "Could not save the pasted job description.",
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
        text: "Saved job description and detected target CV language.",
      });
      return;
    }

    const trimmedUrl = jobUrl.trim();
    if (!trimmedUrl) {
      setIngestFeedback({
        kind: "error",
        text: "Enter a public job URL before clicking Ingest Job.",
      });
      return;
    }
    if (trimmedUrl.length > MAX_URL_CHARS) {
      setIngestFeedback({
        kind: "error",
        text: `URL exceeds the ${MAX_URL_CHARS.toLocaleString("en-US")} character limit.`,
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
        text: res.error ?? "Could not ingest this job URL.",
      });
      return;
    }

    setActiveJob(res.data);
    syncFallbackFields(res.data);
    upsertJobSummary(res.data);

    if (res.data.status === "needs_manual_paste") {
      setIngestFeedback({
        kind: "error",
        text: "Automated reading paused because this site requires login or anti-bot verification. Paste the job text below to continue.",
      });
    } else {
      setJobUrl("");
      setIngestFeedback({
        kind: "success",
        text: `Ingested job via ${getLayerLabel(res.data.ingestion_layer)} (${getAtsLabel(
          res.data.ats_platform,
          res.data.ats_rules,
        )}).`,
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
        text: `Paste at least ${MIN_MANUAL_TEXT_CHARS} characters of the job description.`,
      });
      return;
    }
    if (trimmedText.length > MAX_MANUAL_TEXT_CHARS) {
      setFallbackFeedback({
        kind: "error",
        text: `Job description exceeds the ${MAX_MANUAL_TEXT_CHARS.toLocaleString("en-US")} character limit.`,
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
        text: res.error ?? "Could not save the manual job description.",
      });
      return;
    }

    setActiveJob(res.data);
    upsertJobSummary(res.data);
    setFallbackText("");
    setIngestFeedback({
      kind: "success",
      text: "Saved manual job description and updated language detection.",
    });
  }

  async function handleInspectJob(jobId: string) {
    setInspectBusyId(jobId);
    setIngestFeedback(null);
    const res = await apiJson<JobPostingResponse>(`api/v1/jobs/${jobId}`);
    setInspectBusyId(null);

    if (!res.ok || !res.data) {
      setJobsError(res.error ?? "Could not load job details.");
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
      setJobsError(res.error ?? "Could not delete job posting.");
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
          aria-label="Job URL Ingestion"
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-medium text-white">
                Job Ingestion &amp; ATS Inspector
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Paste any public job URL—or paste the text directly—to extract clean
                requirements, detect ATS formatting rules, and lock the target CV language.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setManualMode((prev) => !prev);
                setIngestFeedback(null);
              }}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
            >
              {manualMode
                ? "Use a public job URL instead"
                : "Paste job text directly instead"}
            </button>
          </div>

          <form onSubmit={handleIngestSubmit} className="mt-5 space-y-4">
            {!manualMode ? (
              <div>
                <label
                  htmlFor="job-url-input"
                  className="block text-xs font-medium text-slate-300"
                >
                  Public Job URL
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
                    {ingestBusy ? "Ingesting..." : "Ingest Job"}
                  </button>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  Tries public ATS APIs and static HTML first, falls back to headless
                  Chromium for SPAs, and pauses cleanly if a login wall or CAPTCHA appears.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="direct-title"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Job Title (optional)
                    </label>
                    <input
                      id="direct-title"
                      type="text"
                      value={directTitle}
                      onChange={(event) => setDirectTitle(event.target.value)}
                      placeholder="Senior Backend Engineer"
                      disabled={ingestBusy}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="direct-company"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Company (optional)
                    </label>
                    <input
                      id="direct-company"
                      type="text"
                      value={directCompany}
                      onChange={(event) => setDirectCompany(event.target.value)}
                      placeholder="Acme Corp"
                      disabled={ingestBusy}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="direct-location"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Location (optional)
                    </label>
                    <input
                      id="direct-location"
                      type="text"
                      value={directLocation}
                      onChange={(event) => setDirectLocation(event.target.value)}
                      placeholder="Remote"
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
                    Job Description Text
                  </label>
                  <textarea
                    id="direct-manual-text"
                    rows={6}
                    value={directManualText}
                    onChange={(event) => setDirectManualText(event.target.value)}
                    placeholder="Paste the full job description here (minimum 40 characters)..."
                    disabled={ingestBusy}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-60"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">
                    {directManualText.trim().length.toLocaleString("en-US")} /{" "}
                    {MAX_MANUAL_TEXT_CHARS.toLocaleString("en-US")} characters
                  </span>
                  <button
                    type="submit"
                    disabled={ingestBusy}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {ingestBusy ? "Saving..." : "Save Job Text"}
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
            aria-label="Manual Paste Fallback"
            className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-6 shadow-sm"
          >
            <div className="space-y-2 border-b border-amber-500/20 pb-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-medium text-amber-100">
                  Automated Reading Paused — Manual Paste Needed
                </h3>
                <StatusBadge status={activeJob.status} />
              </div>
              <p className="text-sm text-amber-100/90">
                {activeJob.block_reason ||
                  "This site requires login or anti-bot verification."}
              </p>
              <p className="text-xs text-amber-200/80">
                CareerGraph never automates portal logins or bypasses CAPTCHAs. Copy the
                job description in your browser and paste it below to keep the detected ATS
                profile ({getAtsLabel(activeJob.ats_platform, activeJob.ats_rules)}).
              </p>
            </div>

            <form onSubmit={handleFallbackPasteSubmit} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="fallback-title"
                    className="block text-xs font-medium text-amber-100"
                  >
                    Job Title (optional)
                  </label>
                  <input
                    id="fallback-title"
                    type="text"
                    value={fallbackTitle}
                    onChange={(event) => setFallbackTitle(event.target.value)}
                    placeholder="Senior Software Engineer"
                    disabled={fallbackBusy}
                    className="mt-1 w-full rounded-lg border border-amber-500/30 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none disabled:opacity-60"
                  />
                </div>
                <div>
                  <label
                    htmlFor="fallback-company"
                    className="block text-xs font-medium text-amber-100"
                  >
                    Company (optional)
                  </label>
                  <input
                    id="fallback-company"
                    type="text"
                    value={fallbackCompany}
                    onChange={(event) => setFallbackCompany(event.target.value)}
                    placeholder="Company name"
                    disabled={fallbackBusy}
                    className="mt-1 w-full rounded-lg border border-amber-500/30 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none disabled:opacity-60"
                  />
                </div>
                <div>
                  <label
                    htmlFor="fallback-location"
                    className="block text-xs font-medium text-amber-100"
                  >
                    Location (optional)
                  </label>
                  <input
                    id="fallback-location"
                    type="text"
                    value={fallbackLocation}
                    onChange={(event) => setFallbackLocation(event.target.value)}
                    placeholder="Remote / Hybrid"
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
                  Pasted Job Description
                </label>
                <textarea
                  id="fallback-raw-text"
                  rows={6}
                  value={fallbackText}
                  onChange={(event) => setFallbackText(event.target.value)}
                  placeholder="Paste the full job description text here (minimum 40 characters)..."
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
                  {fallbackText.trim().length.toLocaleString("en-US")} characters
                </span>
                <button
                  type="submit"
                  disabled={fallbackBusy}
                  className="rounded-lg border border-amber-400/50 bg-amber-500/20 px-4 py-2 text-sm font-medium text-amber-100 transition hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {fallbackBusy ? "Saving..." : "Save Manual Job Description"}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Active Job Result Card */}
        {activeJob && (
          <section
            aria-label="Active Job Details"
            className="space-y-5 rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-medium text-white">
                    {activeJob.title || "Untitled Job Posting"}
                  </h3>
                  <StatusBadge status={activeJob.status} />
                </div>
                <p className="text-sm text-slate-300">
                  {[activeJob.company, activeJob.location].filter(Boolean).join(" • ") ||
                    "Company and location not specified"}
                </p>
                {safeResolvedUrl && (
                  <p className="text-xs text-slate-400">
                    Resolved URL:{" "}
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
                Ingested:{" "}
                <code className="text-slate-300">
                  {formatLocalTimestamp(activeJob.created_at) ?? "—"}
                </code>
              </span>
            </div>

            {/* Metadata Badges */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-medium text-sky-200">
                <span>ATS: {getAtsLabel(activeJob.ats_platform, activeJob.ats_rules)}</span>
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
                Job Language: {activeJob.job_language}
              </span>

              <span
                className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${
                  hasLanguageOverride
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                    : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                }`}
              >
                Target CV Language: {activeJob.target_cv_language}
              </span>
            </div>

            {hasLanguageOverride && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                <span className="font-medium">Language override detected:</span>{" "}
                {activeJob.language_override_reason ||
                  `Job posting is in ${activeJob.job_language}, but requests a CV in ${activeJob.target_cv_language}.`}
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
                  ATS Rules Profile — {activeJob.ats_rules.display_name}
                </h4>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    activeJob.ats_rules.strict_single_column
                      ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                      : "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                  }`}
                >
                  {activeJob.ats_rules.strict_single_column
                    ? "Strict single-column layout"
                    : "Standard layout supported"}
                </span>
              </div>

              <dl className="mt-3 space-y-3 text-xs">
                <div>
                  <dt className="font-medium text-slate-300">Keyword Strategy</dt>
                  <dd className="mt-0.5 text-slate-400">
                    {activeJob.ats_rules.keyword_strategy}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-slate-300">Parser Notes</dt>
                  <dd className="mt-0.5 text-slate-400">
                    {activeJob.ats_rules.parser_notes}
                  </dd>
                </div>
                {activeJob.ats_rules.layout_rules.length > 0 && (
                  <div>
                    <dt className="font-medium text-slate-300">Layout Rules</dt>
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
                    Clean Job Description Preview
                  </h4>
                  <span className="text-xs text-slate-500">
                    {activeJob.description_text.length.toLocaleString("en-US")} characters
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
          aria-label="Recent Ingested Jobs"
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-medium text-white">Recent Ingested Jobs</h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Select any posting to inspect its ATS rules, language target, or complete a
                manual paste.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadJobs()}
              disabled={jobsLoading}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {jobsLoading ? "Refreshing..." : "Refresh"}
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
            <p className="mt-4 text-sm text-slate-400">Loading recent jobs...</p>
          ) : jobs.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">
              No job postings ingested yet. Paste a public job URL above to get started.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-slate-800/80">
              {jobs.map((job) => {
                const host = getUrlHost(job.resolved_url ?? job.source_url);
                const displayTitle =
                  job.title ||
                  (host ? `Job from ${host}` : "Manual Paste Job");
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
                            Browser Extension
                          </span>
                        )}
                        <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                          CV: {job.target_cv_language}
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
                          ? "Loading..."
                          : job.status === "needs_manual_paste"
                            ? "Paste Text"
                            : "Inspect"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteJob(job.id)}
                        disabled={deletingId === job.id}
                        aria-label={`Delete ${displayTitle}`}
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {deletingId === job.id ? "..." : "Delete"}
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
        Local-first privacy: resumes, job postings, RAG memory, and API keys stay on your
        machine.
      </footer>
    </main>
  );
}
