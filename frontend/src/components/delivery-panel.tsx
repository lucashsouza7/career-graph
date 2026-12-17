"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatLocalTimestamp } from "@/lib/format";

type DeliveryTab = "scorecard" | "diff" | "preview" | "outreach";
type ExportFormat = "pdf" | "docx" | "md";
type OutreachKind = "cover_letter" | "recruiter_message";

interface AgentExecutionMeta {
  provider?: string;
  model?: string;
  used_ollama_fallback?: boolean;
}

interface DeliveryRun {
  id: string;
  job_id: string;
  base_cv_id: string | null;
  status: string;
  tailoring_level: string;
  target_language: string;
  ats_platform: string;
  recruiter_score: number | null;
  anti_hallucination_passed: boolean;
  hallucination_issues: string[];
  revision_count: number;
  matched_keywords: string[];
  missing_gaps: string[];
  recruiter_feedback: string | null;
  changes_summary: string[];
  parser_audit_passed: boolean;
  parser_audit_issues: string[];
  parser_word_count: number;
  parser_page_count: number;
  parser_extracted_text?: string | null;
  export_filename_stem: string | null;
  available_formats: string[];
  agent_execution_meta: Record<string, AgentExecutionMeta>;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

interface DeliveryJob {
  id: string;
  title: string | null;
  company: string | null;
  location: string | null;
  source_url: string | null;
  resolved_url: string | null;
  ats_platform: string;
  ats_rules: Record<string, unknown>;
  job_language: string;
  target_cv_language: string;
  language_override_reason: string | null;
}

interface DeliveryScorecard {
  recruiter_score: number | null;
  anti_hallucination_passed: boolean;
  hallucination_issues: string[];
  revision_count: number;
  recruiter_feedback: string | null;
  required_skills: string[];
  preferred_skills: string[];
  matched_facts: string[];
  matched_keywords: string[];
  missing_gaps: string[];
  tailoring_strategy: string | null;
  parser_audit_passed: boolean;
  parser_audit_issues: string[];
  parser_word_count: number;
  parser_page_count: number;
}

interface ExplainedChange {
  section: string;
  change_type: string;
  summary: string;
  why: string;
}

interface SkillsDiff {
  added_or_highlighted: string[];
  retained: string[];
  missing_from_cv: string[];
}

interface TextDiffHunk {
  op: "equal" | "insert" | "delete" | "replace";
  base_lines: string[];
  tailored_lines: string[];
}

interface ExplainableDiffStats {
  base_word_count: number;
  tailored_word_count: number;
  keywords_matched_count: number;
  missing_gaps_count: number;
}

interface DeliveryExplainableDiff {
  base_cv_available: boolean;
  base_cv_filename: string | null;
  changes_explained: ExplainedChange[];
  skills_diff: SkillsDiff;
  text_diff_hunks: TextDiffHunk[];
  stats: ExplainableDiffStats;
}

interface OutreachDraft {
  text: string;
  language: string;
  generated_at: string;
  llm_meta?: AgentExecutionMeta;
}

interface DeliveryOutreach {
  cover_letter: OutreachDraft | null;
  recruiter_message: OutreachDraft | null;
}

interface DeliveryPayload {
  run: DeliveryRun;
  job: DeliveryJob;
  scorecard: DeliveryScorecard;
  explainable_diff: DeliveryExplainableDiff;
  outreach: DeliveryOutreach;
}

interface OutreachGenerationResponse {
  run_id: string;
  kind: OutreachKind;
  language: string;
  text: string;
  generated_at: string;
  llm_meta?: AgentExecutionMeta;
}

interface OutreachErrorState {
  message: string;
  status: number;
}

interface DeliveryPanelProps {
  runId: string;
}

const TABS: ReadonlyArray<{ id: DeliveryTab; label: string }> = [
  { id: "scorecard", label: "Recruiter Scorecard" },
  { id: "diff", label: "What Changed & Why" },
  { id: "preview", label: "Human vs. Machine" },
  { id: "outreach", label: "Cover Letter & Recruiter Message" },
];

const FORMAT_LABELS: Record<ExportFormat, string> = {
  pdf: "Download PDF",
  docx: "Download DOCX",
  md: "Download Markdown",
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
  generic: "Generic ATS",
};

const LANGUAGE_LABELS: Record<string, string> = {
  en: "English",
  "en-us": "English",
  "en-gb": "English",
  pt: "Portuguese (PT-BR)",
  "pt-br": "Portuguese (PT-BR)",
  es: "Spanish",
};

const AGENT_SLOT_LABELS: Record<string, string> = {
  agent_1: "Agent 1 (Analyst)",
  agent_2: "Agent 2 (Writer)",
  agent_3: "Agent 3 (Recruiter)",
  agent_4: "Agent 4 (Auditor)",
};

function getAtsLabel(platform: string | null | undefined): string {
  if (!platform) {
    return "Generic ATS";
  }
  return ATS_LABELS[platform.toLowerCase()] ?? platform;
}

function getLanguageLabel(code: string | null | undefined): string {
  if (!code) {
    return "Auto";
  }
  return LANGUAGE_LABELS[code.toLowerCase()] ?? code.toUpperCase();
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

function formatRunStatus(status: string): { label: string; className: string } {
  if (status === "completed") {
    return {
      label: "Completed",
      className: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
    };
  }
  if (status === "failed") {
    return {
      label: "Failed",
      className: "border-rose-500/40 bg-rose-500/15 text-rose-200",
    };
  }
  return {
    label: "Running",
    className: "border-sky-500/40 bg-sky-500/15 text-sky-200",
  };
}

function formatChangeTypeBadge(changeType: string): {
  label: string;
  className: string;
} {
  switch (changeType.toLowerCase()) {
    case "added":
      return {
        label: "Added",
        className: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
      };
    case "rewritten":
      return {
        label: "Rewritten",
        className: "border-sky-500/40 bg-sky-500/15 text-sky-200",
      };
    case "reordered":
      return {
        label: "Reordered",
        className: "border-amber-500/40 bg-amber-500/15 text-amber-200",
      };
    case "highlighted":
      return {
        label: "Highlighted",
        className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-200",
      };
    default:
      return {
        label: changeType,
        className: "border-slate-700 bg-slate-900 text-slate-300",
      };
  }
}

function extractApiError(payload: unknown, status: number, fallback: string): string {
  if (payload && typeof payload === "object") {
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
        if (typeof first?.msg === "string" && first.msg.trim()) {
          return first.msg;
        }
      } else {
        const detailRecord = record.detail as Record<string, unknown>;
        if (
          typeof detailRecord.message === "string" &&
          detailRecord.message.trim()
        ) {
          return detailRecord.message;
        }
      }
    }
  }

  if (status === 404) {
    return "This tailoring run could not be found.";
  }
  if (status === 423) {
    return "Your API key vault is locked. Unlock it on the LLM & Vault page before generating outreach drafts.";
  }
  if (status === 409) {
    return "Outreach drafts can only be generated after the tailoring run completes.";
  }
  if (status === 503) {
    return "All configured LLM keys are currently exhausted or unavailable. Check LLM & Vault or start local Ollama.";
  }
  if (status === 502) {
    return "The LLM provider returned an upstream error. Try again or check your provider settings.";
  }
  return fallback;
}

export function DeliveryPanel({ runId }: DeliveryPanelProps) {
  const [data, setData] = useState<DeliveryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DeliveryTab>("scorecard");

  // Clipboard feedback states
  const [copiedRawText, setCopiedRawText] = useState(false);
  const [copiedOutreach, setCopiedOutreach] = useState<
    Record<OutreachKind, boolean>
  >({
    cover_letter: false,
    recruiter_message: false,
  });

  // On-demand outreach generation states (per-card explicit language choice)
  const [outreachLanguages, setOutreachLanguages] = useState<
    Record<OutreachKind, string>
  >({
    cover_letter: "",
    recruiter_message: "",
  });
  const [generatingKind, setGeneratingKind] = useState<
    Record<OutreachKind, boolean>
  >({
    cover_letter: false,
    recruiter_message: false,
  });
  const [outreachErrors, setOutreachErrors] = useState<
    Record<OutreachKind, OutreachErrorState | null>
  >({
    cover_letter: null,
    recruiter_message: null,
  });

  const loadDelivery = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch(
        `/api/backend/api/v1/tailor/runs/${encodeURIComponent(runId)}/delivery`,
        { cache: "no-store" },
      );
      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok || !payload || typeof payload !== "object") {
        setData(null);
        setLoadError(
          extractApiError(
            payload,
            response.status,
            `Could not load delivery details (status ${response.status}).`,
          ),
        );
        return;
      }
      setData(payload as DeliveryPayload);
    } catch {
      setData(null);
      setLoadError(
        "Could not reach the backend API. Check that the backend container is running.",
      );
    } finally {
      setLoading(false);
    }
  }, [runId]);

  useEffect(() => {
    void loadDelivery();
  }, [loadDelivery]);

  async function copyToClipboard(text: string, onSuccess: () => void) {
    if (!text) {
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      onSuccess();
    } catch {
      // Clipboard API may be unavailable in non-secure contexts; fail silently.
    }
  }

  async function handleGenerateOutreach(kind: OutreachKind) {
    const selectedLanguage = outreachLanguages[kind];
    if (!selectedLanguage) {
      setOutreachErrors((prev) => ({
        ...prev,
        [kind]: {
          status: 400,
          message: "Choose a language for this draft before generating.",
        },
      }));
      return;
    }

    setGeneratingKind((prev) => ({ ...prev, [kind]: true }));
    setOutreachErrors((prev) => ({ ...prev, [kind]: null }));

    try {
      const response = await fetch(
        `/api/backend/api/v1/tailor/runs/${encodeURIComponent(runId)}/outreach`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind,
            language: selectedLanguage,
          }),
          cache: "no-store",
        },
      );

      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok || !payload || typeof payload !== "object") {
        setOutreachErrors((prev) => ({
          ...prev,
          [kind]: {
            status: response.status,
            message: extractApiError(
              payload,
              response.status,
              `Could not generate draft (status ${response.status}).`,
            ),
          },
        }));
        return;
      }

      const generated = payload as OutreachGenerationResponse;
      setData((prev) => {
        if (!prev) {
          return prev;
        }
        return {
          ...prev,
          outreach: {
            ...prev.outreach,
            [kind]: {
              text: generated.text,
              language: generated.language,
              generated_at: generated.generated_at,
              llm_meta: generated.llm_meta,
            },
          },
        };
      });
    } catch {
      setOutreachErrors((prev) => ({
        ...prev,
        [kind]: {
          status: 0,
          message:
            "Could not reach the backend API. Check that the backend container is running.",
        },
      }));
    } finally {
      setGeneratingKind((prev) => ({ ...prev, [kind]: false }));
    }
  }

  if (loading) {
    return (
      <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-sm text-slate-400">
        Loading delivery panel...
      </section>
    );
  }

  if (loadError || !data) {
    return (
      <section className="mt-8 space-y-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <Link
            href="/jobs"
            className="text-slate-300 transition hover:text-white"
          >
            &larr; Back to Jobs
          </Link>
          <span className="text-slate-600">|</span>
          <Link
            href="/batches"
            className="text-slate-300 transition hover:text-white"
          >
            &larr; Back to Batch Queue
          </Link>
        </div>

        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-6 text-sm text-rose-200"
        >
          <p className="font-medium">Unable to open Delivery Panel</p>
          <p className="mt-1 text-xs text-rose-200/90">
            {loadError ?? "Tailoring run data is unavailable."}
          </p>
          <button
            type="button"
            onClick={() => void loadDelivery()}
            className="mt-4 rounded-lg border border-rose-400/40 bg-rose-500/20 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-rose-500/30"
          >
            Retry
          </button>
        </div>
      </section>
    );
  }

  const { run, job, scorecard, explainable_diff: diff, outreach } = data;
  const runStatus = formatRunStatus(run.status);
  const completedTimestamp =
    formatLocalTimestamp(run.completed_at ?? run.created_at) ?? "—";
  const jobTitle = job.title?.trim() || "Untitled Role";
  const jobCompany = job.company?.trim() || "Unknown Company";
  const safeJobUrl = getSafeExternalUrl(job.resolved_url ?? job.source_url);
  const exportFormats: ExportFormat[] = (["pdf", "docx", "md"] as const).filter(
    (fmt) =>
      !run.available_formats?.length || run.available_formats.includes(fmt),
  );
  const pdfAvailable =
    run.status === "completed" && exportFormats.includes("pdf");
  const inlinePdfUrl = `/api/backend/api/v1/tailor/runs/${encodeURIComponent(run.id)}/export/pdf?inline=true`;
  const agentEntries = Object.entries(run.agent_execution_meta ?? {});
  const rawExtractedText = run.parser_extracted_text ?? "";

  return (
    <div className="mt-8 space-y-6">
      {/* Navigation Back Links */}
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <Link
          href="/jobs"
          className="text-slate-300 transition hover:text-white"
        >
          &larr; Back to Jobs
        </Link>
        <span className="text-slate-700">|</span>
        <Link
          href="/batches"
          className="text-slate-300 transition hover:text-white"
        >
          &larr; Back to Batch Queue
        </Link>
      </div>

      {/* Delivery Header Card */}
      <section
        aria-label="Delivery summary"
        className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold text-white">
              {jobTitle}
              <span className="font-normal text-slate-400">
                {" "}
                — {jobCompany}
              </span>
            </h2>

            {(job.location || safeJobUrl) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                {job.location && <span>{job.location}</span>}
                {safeJobUrl && (
                  <a
                    href={safeJobUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="max-w-lg truncate text-sky-300 hover:underline"
                  >
                    {safeJobUrl}
                  </a>
                )}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${runStatus.className}`}
              >
                {runStatus.label}
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-xs text-slate-300">
                ATS: {getAtsLabel(job.ats_platform || run.ats_platform)}
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-xs text-slate-300">
                Target: {getLanguageLabel(run.target_language || job.target_cv_language)}
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-xs capitalize text-slate-300">
                {run.tailoring_level}
              </span>
              <span className="text-xs text-slate-400">
                <code className="text-slate-300">{completedTimestamp}</code>
              </span>
            </div>
          </div>

          {run.status === "completed" && exportFormats.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {exportFormats.map((fmt) => (
                <a
                  key={fmt}
                  href={`/api/backend/api/v1/tailor/runs/${encodeURIComponent(run.id)}/export/${fmt}`}
                  download
                  className="inline-flex items-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-100 transition hover:bg-emerald-500/25"
                >
                  {FORMAT_LABELS[fmt]}
                </a>
              ))}
            </div>
          )}
        </div>

        {run.export_filename_stem && run.status === "completed" && (
          <div className="mt-3 text-xs text-slate-400">
            Export file base:{" "}
            <code className="text-slate-300">{run.export_filename_stem}</code>
          </div>
        )}

        {run.error_message && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200"
          >
            {run.error_message}
          </div>
        )}
      </section>

      {/* Accessible 4-Tab Bar */}
      <div
        role="tablist"
        aria-label="Delivery panel sections"
        className="flex flex-wrap gap-2 border-b border-slate-800 pb-3"
      >
        {TABS.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition ${
                isSelected
                  ? "border-sky-500/50 bg-sky-500/20 text-sky-100"
                  : "border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1 — Recruiter Scorecard */}
      {activeTab === "scorecard" && (
        <section
          id="panel-scorecard"
          role="tabpanel"
          aria-labelledby="tab-scorecard"
          className="space-y-6"
        >
          {/* 4-Metric Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Recruiter Score
              </div>
              <div className="mt-2 text-2xl font-semibold text-white">
                {scorecard.recruiter_score !== null
                  ? `${scorecard.recruiter_score} / 100`
                  : "—"}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Overall role alignment
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Anti-Hallucination
              </div>
              <div className="mt-2">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    scorecard.anti_hallucination_passed
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                      : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                  }`}
                >
                  {scorecard.anti_hallucination_passed
                    ? "PASSED (0 issues)"
                    : `FLAGGED (${scorecard.hallucination_issues.length} ${
                        scorecard.hallucination_issues.length === 1
                          ? "issue"
                          : "issues"
                      })`}
                </span>
              </div>
              <div className="mt-1.5 text-xs text-slate-400">
                {scorecard.anti_hallucination_passed
                  ? "Grounded in Base CV and RAG memory"
                  : "Review flagged claims below"}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                ATS Parser Audit
              </div>
              <div className="mt-2">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    scorecard.parser_audit_passed
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                      : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                  }`}
                >
                  {scorecard.parser_audit_passed ? "PASSED" : "NEEDS REVIEW"}
                </span>
              </div>
              <div className="mt-1.5 text-xs text-slate-400">
                {scorecard.parser_page_count}{" "}
                {scorecard.parser_page_count === 1 ? "page" : "pages"} &middot;{" "}
                {scorecard.parser_word_count.toLocaleString("en-US")} words
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Revisions
              </div>
              <div className="mt-2 text-2xl font-semibold text-white">
                {scorecard.revision_count}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                {scorecard.revision_count === 1
                  ? "Drafting revision cycle"
                  : "Drafting revision cycles"}
              </div>
            </div>
          </div>

          {/* Audit Issues */}
          {scorecard.hallucination_issues.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-100">
              <div className="font-medium">
                Anti-Hallucination Issues ({scorecard.hallucination_issues.length})
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-amber-200/90">
                {scorecard.hallucination_issues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            </div>
          )}

          {scorecard.parser_audit_issues.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-100">
              <div className="font-medium">
                ATS Parser Audit Issues ({scorecard.parser_audit_issues.length})
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-amber-200/90">
                {scorecard.parser_audit_issues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Matched Keywords & Missing Gaps */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="text-xs font-medium uppercase tracking-wide text-slate-300">
                Matched Keywords ({scorecard.matched_keywords.length})
              </h3>
              {scorecard.matched_keywords.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {scorecard.matched_keywords.map((keyword, idx) => (
                    <span
                      key={`${keyword}-${idx}`}
                      className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs text-emerald-200"
                    >
                      {keyword}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  No matched keywords recorded.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="text-xs font-medium uppercase tracking-wide text-slate-300">
                Missing Gaps ({scorecard.missing_gaps.length})
              </h3>
              {scorecard.missing_gaps.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {scorecard.missing_gaps.map((gap, idx) => (
                    <span
                      key={`${gap}-${idx}`}
                      className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs text-amber-200"
                    >
                      {gap}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  No missing skill gaps detected.
                </p>
              )}
            </div>
          </div>

          {/* Required vs. Preferred Skills */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="text-xs font-medium uppercase tracking-wide text-slate-300">
                Required Skills ({scorecard.required_skills.length})
              </h3>
              {scorecard.required_skills.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {scorecard.required_skills.map((skill, idx) => (
                    <span
                      key={`${skill}-${idx}`}
                      className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-xs text-sky-200"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  No required skills extracted.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="text-xs font-medium uppercase tracking-wide text-slate-300">
                Preferred Skills ({scorecard.preferred_skills.length})
              </h3>
              {scorecard.preferred_skills.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {scorecard.preferred_skills.map((skill, idx) => (
                    <span
                      key={`${skill}-${idx}`}
                      className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-xs text-slate-300"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  No preferred skills extracted.
                </p>
              )}
            </div>
          </div>

          {/* Matched RAG Facts */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <h3 className="text-xs font-medium uppercase tracking-wide text-slate-300">
              Matched RAG Facts ({scorecard.matched_facts.length})
            </h3>
            {scorecard.matched_facts.length > 0 ? (
              <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-slate-300">
                {scorecard.matched_facts.map((fact, idx) => (
                  <li key={idx}>{fact}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                No additional RAG facts were matched for this run.
              </p>
            )}
          </div>

          {/* Recruiter Feedback & Tailoring Strategy */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="text-xs font-medium uppercase tracking-wide text-slate-300">
                Recruiter Feedback
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                {scorecard.recruiter_feedback?.trim() ||
                  "No recruiter feedback recorded for this run."}
              </p>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="text-xs font-medium uppercase tracking-wide text-slate-300">
                Tailoring Strategy
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">
                {scorecard.tailoring_strategy?.trim() ||
                  "No strategy summary recorded for this run."}
              </p>
            </div>
          </div>

          {/* Agent Execution Meta */}
          {agentEntries.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="text-xs font-medium uppercase tracking-wide text-slate-300">
                Agent Execution
              </h3>
              <div className="mt-3 flex flex-wrap gap-2">
                {agentEntries.map(([slot, meta]) => (
                  <span
                    key={slot}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs text-slate-300"
                  >
                    <span className="font-medium text-slate-100">
                      {AGENT_SLOT_LABELS[slot] ?? slot}:
                    </span>
                    <span>
                      {meta.provider ?? "unknown"}
                      {meta.model ? ` / ${meta.model}` : ""}
                    </span>
                    {meta.used_ollama_fallback && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-200">
                        Ollama fallback
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Tab 2 — What Changed & Why */}
      {activeTab === "diff" && (
        <section
          id="panel-diff"
          role="tabpanel"
          aria-labelledby="tab-diff"
          className="space-y-6"
        >
          {/* Stats Bar */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Base CV Words
              </div>
              <div className="mt-1.5 text-lg font-semibold text-white">
                {diff.base_cv_available
                  ? diff.stats.base_word_count.toLocaleString("en-US")
                  : "—"}
              </div>
              <div className="mt-1 truncate text-xs text-slate-400">
                {diff.base_cv_filename || "Base CV unavailable"}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Tailored CV Words
              </div>
              <div className="mt-1.5 text-lg font-semibold text-white">
                {diff.stats.tailored_word_count.toLocaleString("en-US")}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Tailored Markdown output
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Keywords Matched
              </div>
              <div className="mt-1.5 text-lg font-semibold text-emerald-200">
                {diff.stats.keywords_matched_count.toLocaleString("en-US")}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Aligned with job posting
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Missing Gaps
              </div>
              <div className="mt-1.5 text-lg font-semibold text-amber-200">
                {diff.stats.missing_gaps_count.toLocaleString("en-US")}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Not invented or fabricated
              </div>
            </div>
          </div>

          {/* Structured Change Cards */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-white">
              Explained Changes ({diff.changes_explained.length})
            </h3>
            {diff.changes_explained.length > 0 ? (
              <div className="grid gap-3 md:grid-cols-2">
                {diff.changes_explained.map((change, idx) => {
                  const typeBadge = formatChangeTypeBadge(change.change_type);
                  return (
                    <article
                      key={idx}
                      className="rounded-xl border border-slate-800 bg-slate-900/60 p-4"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-[11px] font-medium text-slate-200">
                          {change.section}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${typeBadge.className}`}
                        >
                          {typeBadge.label}
                        </span>
                      </div>
                      <p className="mt-2.5 text-sm font-medium text-white">
                        {change.summary}
                      </p>
                      <div className="mt-2.5 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-300">
                        <span className="font-semibold text-sky-300">Why: </span>
                        {change.why}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 text-xs text-slate-400">
                No structured change notes were recorded for this run.
              </div>
            )}
          </div>

          {/* Skills Diff */}
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="text-xs font-medium uppercase tracking-wide text-emerald-300">
                Highlighted / Added ({diff.skills_diff.added_or_highlighted.length})
              </h3>
              {diff.skills_diff.added_or_highlighted.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {diff.skills_diff.added_or_highlighted.map((skill, idx) => (
                    <span
                      key={`${skill}-${idx}`}
                      className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs text-emerald-200"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">None highlighted.</p>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="text-xs font-medium uppercase tracking-wide text-slate-300">
                Retained ({diff.skills_diff.retained.length})
              </h3>
              {diff.skills_diff.retained.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {diff.skills_diff.retained.map((skill, idx) => (
                    <span
                      key={`${skill}-${idx}`}
                      className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-xs text-slate-300"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">None listed.</p>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="text-xs font-medium uppercase tracking-wide text-amber-300">
                Missing from CV ({diff.skills_diff.missing_from_cv.length})
              </h3>
              {diff.skills_diff.missing_from_cv.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {diff.skills_diff.missing_from_cv.map((skill, idx) => (
                    <span
                      key={`${skill}-${idx}`}
                      className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs text-amber-200"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  No missing skills flagged.
                </p>
              )}
            </div>
          </div>

          {/* Collapsible Line-by-Line Diff */}
          <details className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <summary className="cursor-pointer text-xs font-semibold text-slate-200">
              Line-by-Line Diff (Base CV vs. Tailored Markdown) &middot;{" "}
              {diff.text_diff_hunks.length}{" "}
              {diff.text_diff_hunks.length === 1 ? "block" : "blocks"}
            </summary>

            {!diff.base_cv_available ? (
              <p className="mt-3 text-xs text-slate-400">
                The original Base CV text is no longer available for line-by-line
                comparison.
              </p>
            ) : diff.text_diff_hunks.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                No line-level differences were generated.
              </p>
            ) : (
              <div className="mt-4 max-h-[520px] space-y-2 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs">
                {diff.text_diff_hunks.map((hunk, hunkIdx) => (
                  <div key={hunkIdx} className="space-y-0.5">
                    {hunk.op === "equal" &&
                      hunk.tailored_lines.map((line, lineIdx) => (
                        <div
                          key={`eq-${lineIdx}`}
                          className="whitespace-pre-wrap break-words px-2 py-0.5 text-slate-400"
                        >
                          {"  "}
                          {line}
                        </div>
                      ))}

                    {(hunk.op === "delete" || hunk.op === "replace") &&
                      hunk.base_lines.map((line, lineIdx) => (
                        <div
                          key={`del-${lineIdx}`}
                          className="whitespace-pre-wrap break-words rounded bg-rose-500/15 px-2 py-0.5 text-rose-200"
                        >
                          - {line}
                        </div>
                      ))}

                    {(hunk.op === "insert" || hunk.op === "replace") &&
                      hunk.tailored_lines.map((line, lineIdx) => (
                        <div
                          key={`ins-${lineIdx}`}
                          className="whitespace-pre-wrap break-words rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-200"
                        >
                          + {line}
                        </div>
                      ))}
                  </div>
                ))}
              </div>
            )}
          </details>
        </section>
      )}

      {/* Tab 3 — Human vs. Machine */}
      {activeTab === "preview" && (
        <section
          id="panel-preview"
          role="tabpanel"
          aria-labelledby="tab-preview"
          className="grid gap-6 lg:grid-cols-2"
        >
          {/* Left Pane: Human View (Rendered PDF) */}
          <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Human View (Rendered PDF)
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Visual layout as seen by a recruiter or hiring manager.
                </p>
              </div>
              {pdfAvailable && (
                <a
                  href={inlinePdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-sky-400 hover:text-white"
                >
                  Open PDF in New Tab
                </a>
              )}
            </div>

            {pdfAvailable ? (
              <div className="mt-4 flex-1 overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
                <iframe
                  src={inlinePdfUrl}
                  title="Rendered ATS PDF preview"
                  className="h-[680px] w-full bg-white"
                />
              </div>
            ) : (
              <div className="mt-4 flex h-[320px] items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                PDF preview is unavailable for this run.
              </div>
            )}
          </div>

          {/* Right Pane: Machine View (Raw pdfplumber Text) */}
          <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Machine View (Raw pdfplumber Text)
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Exact plain text extracted from the exported PDF by an ATS
                  parser.
                </p>
              </div>
              <button
                type="button"
                disabled={!rawExtractedText}
                onClick={() =>
                  void copyToClipboard(rawExtractedText, () => {
                    setCopiedRawText(true);
                    setTimeout(() => setCopiedRawText(false), 2000);
                  })
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-sky-400 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {copiedRawText ? "Copied!" : "Copy Raw Text"}
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-full border px-2.5 py-0.5 font-medium ${
                  scorecard.parser_audit_passed
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                    : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                }`}
              >
                {scorecard.parser_audit_passed
                  ? "Parser Audit: Passed"
                  : "Parser Audit: Needs Review"}
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-slate-300">
                Words: {scorecard.parser_word_count.toLocaleString("en-US")}
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-slate-300">
                Pages: {scorecard.parser_page_count.toLocaleString("en-US")}
              </span>
            </div>

            {scorecard.parser_audit_issues.length > 0 && (
              <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <div className="font-medium">Parser Warnings</div>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {scorecard.parser_audit_issues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}

            <pre className="mt-4 h-[620px] flex-1 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
              {rawExtractedText ||
                "No raw parser text was captured for this run."}
            </pre>
          </div>
        </section>
      )}

      {/* Tab 4 — Cover Letter & Recruiter Message */}
      {activeTab === "outreach" && (
        <section
          id="panel-outreach"
          role="tabpanel"
          aria-labelledby="tab-outreach"
          className="space-y-6"
        >
          {/* On-demand Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Optional Outreach Drafts
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Choose the language for each draft independently before clicking
                Generate. Drafts stay grounded in your tailored CV and verified
                facts.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-slate-300">
                Job language: {getLanguageLabel(job.job_language)}
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-1 text-slate-300">
                Target CV:{" "}
                {getLanguageLabel(run.target_language || job.target_cv_language)}
              </span>
            </div>
          </div>

          {run.status !== "completed" && (
            <div
              role="status"
              className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
            >
              Outreach drafts become available once this tailoring run completes.
            </div>
          )}

          {/* Two Outreach Cards */}
          <div className="grid gap-6 lg:grid-cols-2">
            {(
              [
                {
                  kind: "cover_letter" as const,
                  title: "Cover Letter",
                  subtitle:
                    "Structured email or application letter tied directly to the job requirements.",
                  draft: outreach.cover_letter,
                },
                {
                  kind: "recruiter_message" as const,
                  title: "Recruiter Message (LinkedIn / InMail)",
                  subtitle:
                    "Short, direct outreach message for recruiters or hiring managers.",
                  draft: outreach.recruiter_message,
                },
              ] as const
            ).map(({ kind, title, subtitle, draft }) => {
              const isGenerating = generatingKind[kind];
              const selectedLang = outreachLanguages[kind];
              const errorState = outreachErrors[kind];
              const isCopied = copiedOutreach[kind];
              const generatedTimestamp = draft
                ? formatLocalTimestamp(draft.generated_at) ?? draft.generated_at
                : null;
              const formattedDraftText = draft
                ? draft.text
                    .replace(/\\r\\n/g, "\n")
                    .replace(/\\n/g, "\n")
                : "";

              return (
                <article
                  key={kind}
                  className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/60 p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm font-semibold text-white">
                        {title}
                      </h4>
                      <p className="mt-1 text-xs text-slate-400">{subtitle}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`${title} language`}
                        value={selectedLang}
                        onChange={(event) => {
                          const nextLang = event.target.value;
                          setOutreachLanguages((prev) => ({
                            ...prev,
                            [kind]: nextLang,
                          }));
                          setOutreachErrors((prev) => ({
                            ...prev,
                            [kind]: null,
                          }));
                        }}
                        disabled={isGenerating || run.status !== "completed"}
                        className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white focus:border-sky-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <option value="">Select language...</option>
                        <option value="pt">Portuguese (PT-BR)</option>
                        <option value="en">English (EN)</option>
                        <option value="es">Spanish (ES)</option>
                      </select>
                      <button
                        type="button"
                        disabled={
                          isGenerating ||
                          run.status !== "completed" ||
                          !selectedLang
                        }
                        onClick={() => void handleGenerateOutreach(kind)}
                        className="shrink-0 rounded-lg border border-sky-500/50 bg-sky-500/20 px-3.5 py-2 text-xs font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isGenerating
                          ? "Generating..."
                          : draft
                            ? "Regenerate"
                            : "Generate"}
                      </button>
                    </div>
                  </div>

                  {errorState && (
                    <div
                      role="alert"
                      className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200"
                    >
                      <span>{errorState.message}</span>
                      {(errorState.status === 423 ||
                        errorState.status === 503) && (
                        <Link
                          href="/settings"
                          className="rounded-lg border border-rose-400/50 bg-rose-500/20 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-500/30"
                        >
                          Open LLM &amp; Vault &rarr;
                        </Link>
                      )}
                    </div>
                  )}

                  {draft ? (
                    <div className="mt-4 flex flex-1 flex-col space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-slate-300">
                            {getLanguageLabel(draft.language)}
                          </span>
                          {draft.llm_meta?.provider && (
                            <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-slate-400">
                              {draft.llm_meta.provider}
                              {draft.llm_meta.model
                                ? ` / ${draft.llm_meta.model}`
                                : ""}
                            </span>
                          )}
                        </div>
                        <code className="text-slate-400">
                          {generatedTimestamp}
                        </code>
                      </div>

                      <div className="max-h-[420px] flex-1 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs leading-relaxed text-slate-200">
                        {formattedDraftText}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            void copyToClipboard(formattedDraftText, () => {
                              setCopiedOutreach((prev) => ({
                                ...prev,
                                [kind]: true,
                              }));
                              setTimeout(() => {
                                setCopiedOutreach((prev) => ({
                                  ...prev,
                                  [kind]: false,
                                }));
                              }, 2000);
                            })
                          }
                          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-sky-400 hover:text-white"
                        >
                          {isCopied ? "Copied!" : "Copy"}
                        </button>
                        {kind === "cover_letter" && (
                          <>
                            <a
                              href={`/api/backend/api/v1/tailor/runs/${encodeURIComponent(run.id)}/outreach/cover_letter/download?fmt=pdf`}
                              download
                              className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-100 transition hover:bg-emerald-500/25"
                            >
                              Download PDF
                            </a>
                            <a
                              href={`/api/backend/api/v1/tailor/runs/${encodeURIComponent(run.id)}/outreach/cover_letter/download?fmt=txt`}
                              download
                              className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-100 transition hover:bg-emerald-500/25"
                            >
                              Download .txt
                            </a>
                            <a
                              href={`/api/backend/api/v1/tailor/runs/${encodeURIComponent(run.id)}/outreach/cover_letter/download?fmt=md`}
                              download
                              className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-100 transition hover:bg-emerald-500/25"
                            >
                              Download .md
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-1 items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/50 p-6 text-center text-xs text-slate-400">
                      Select a language above and click Generate when you need a{" "}
                      {title.toLowerCase()}.
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
