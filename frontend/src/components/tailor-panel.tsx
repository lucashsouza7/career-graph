"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatLocalTimestamp } from "@/lib/format";

type TailoringLevel = "conservative" | "balanced" | "aggressive";
type ExportFormat = "pdf" | "docx" | "md";

interface AgentExecutionMeta {
  provider?: string;
  model?: string;
  used_ollama_fallback?: boolean;
}

interface TailorRunRecord {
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
  export_filename_stem: string | null;
  available_formats: string[];
  agent_execution_meta: Record<string, AgentExecutionMeta>;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

interface TailorPanelProps {
  jobId: string;
}

const TAILORING_LEVELS: ReadonlyArray<{
  value: TailoringLevel;
  label: string;
  description: string;
}> = [
  {
    value: "conservative",
    label: "Conservative",
    description: "Light keyword alignment while keeping your original phrasing.",
  },
  {
    value: "balanced",
    label: "Balanced",
    description: "Tailors summary and bullets to the role using verified CV and RAG facts.",
  },
  {
    value: "aggressive",
    label: "Aggressive",
    description: "Maximizes ATS keyword density and bullet focus without inventing claims.",
  },
];

const AGENT_SLOT_LABELS: Record<string, string> = {
  agent_1: "Agent 1 (Analyst)",
  agent_2: "Agent 2 (Writer)",
  agent_3: "Agent 3 (Recruiter)",
  agent_4: "Agent 4 (Auditor)",
};

const FORMAT_LABELS: Record<ExportFormat, string> = {
  pdf: "Download PDF",
  docx: "Download DOCX",
  md: "Download Markdown",
};

function extractApiError(payload: unknown, status: number): string {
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

  if (status === 423) {
    return "Your API key vault is locked. Unlock it on the Settings page before tailoring a CV.";
  }
  if (status === 409) {
    return "Upload your Base CV in Onboarding before tailoring a resume.";
  }
  if (status === 429 || status === 502) {
    return "All configured LLM keys are currently exhausted or unavailable. Check Settings or start local Ollama.";
  }
  if (status === 504) {
    return "The tailoring pipeline timed out. Check your LLM provider or Ollama container and try again.";
  }
  return `Tailoring request failed with status ${status}.`;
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

export function TailorPanel({ jobId }: TailorPanelProps) {
  const [tailoringLevel, setTailoringLevel] = useState<TailoringLevel>("balanced");
  const [runs, setRuns] = useState<TailorRunRecord[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [loadingRuns, setLoadingRuns] = useState(true);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  const loadRuns = useCallback(async (targetJobId: string) => {
    setLoadingRuns(true);
    setRunsError(null);
    setRunError(null);

    try {
      const response = await fetch(
        `/api/backend/api/v1/tailor/jobs/${targetJobId}/runs`,
        { cache: "no-store" },
      );
      const payload = (await response.json().catch(() => null)) as unknown;

      if (!response.ok) {
        setRuns([]);
        setSelectedRunId(null);
        setRunsError(extractApiError(payload, response.status));
        return;
      }

      const nextRuns =
        payload &&
        typeof payload === "object" &&
        Array.isArray((payload as { runs?: unknown }).runs)
          ? ((payload as { runs: TailorRunRecord[] }).runs ?? [])
          : [];

      setRuns(nextRuns);
      setSelectedRunId(nextRuns[0]?.id ?? null);
    } catch {
      setRuns([]);
      setSelectedRunId(null);
      setRunsError(
        "Could not reach the backend API to load tailoring history.",
      );
    } finally {
      setLoadingRuns(false);
    }
  }, []);

  useEffect(() => {
    void loadRuns(jobId);
  }, [jobId, loadRuns]);

  async function handleTailorClick() {
    setRunning(true);
    setRunError(null);

    try {
      const response = await fetch(
        `/api/backend/api/v1/tailor/jobs/${jobId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tailoring_level: tailoringLevel,
            candidate_name: null,
          }),
          cache: "no-store",
        },
      );

      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok || !payload || typeof payload !== "object") {
        setRunError(extractApiError(payload, response.status));
        return;
      }

      const createdRun = payload as TailorRunRecord;
      setRuns((prev) => [
        createdRun,
        ...prev.filter((item) => item.id !== createdRun.id),
      ]);
      setSelectedRunId(createdRun.id);
    } catch {
      setRunError(
        "Could not reach the backend API. Check that the backend container is running.",
      );
    } finally {
      setRunning(false);
    }
  }

  const activeRun =
    runs.find((item) => item.id === selectedRunId) ?? runs[0] ?? null;

  const activeLevelInfo = TAILORING_LEVELS.find(
    (item) => item.value === tailoringLevel,
  );

  const exportFormats: ExportFormat[] = (["pdf", "docx", "md"] as const).filter(
    (fmt) =>
      !activeRun?.available_formats?.length ||
      activeRun.available_formats.includes(fmt),
  );

  const agentEntries = Object.entries(activeRun?.agent_execution_meta ?? {});

  return (
    <div
      aria-label="Tailor CV Pipeline"
      className="space-y-4 rounded-xl border border-sky-500/30 bg-slate-950/70 p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <h4 className="text-sm font-medium text-white">
            Tailor CV &amp; ATS Export
          </h4>
          <p className="mt-1 text-xs text-slate-400">
            Runs the 4-agent LangGraph pipeline against your Base CV and RAG
            memory, checks for unsupported claims, and audits the exported PDF
            with pdfplumber.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleTailorClick()}
          disabled={running}
          className="shrink-0 rounded-lg border border-sky-500/50 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {running ? "Tailoring CV (Agents 1–4)..." : "Tailor CV (Agents 1–4)"}
        </button>
      </div>

      {/* Tailoring Level Selector */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-300">
            Tailoring Level:
          </span>
          <div
            role="radiogroup"
            aria-label="Tailoring Level"
            className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5"
          >
            {TAILORING_LEVELS.map((option) => {
              const isSelected = tailoringLevel === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={running}
                  onClick={() => setTailoringLevel(option.value)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                    isSelected
                      ? "bg-sky-500/25 text-sky-100"
                      : "text-slate-400 hover:text-slate-200"
                  } disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
        {activeLevelInfo && (
          <p className="text-xs text-slate-500">{activeLevelInfo.description}</p>
        )}
      </div>

      {running && (
        <div
          role="status"
          className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-200"
        >
          Running Agents 1–4 (job analysis, CV drafting, recruiter and
          anti-hallucination review, and PDF parser audit). This can take up to
          a minute depending on your active provider or local Ollama model.
        </div>
      )}

      {runError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
        >
          {runError}
        </div>
      )}

      {runsError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
        >
          {runsError}
        </div>
      )}

      {/* Prior Runs Selector */}
      {runs.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">Saved runs:</span>
          {runs.map((run, index) => {
            const isCurrent = activeRun?.id === run.id;
            const label =
              index === 0
                ? `Latest (${run.tailoring_level})`
                : `Run #${runs.length - index} (${run.tailoring_level})`;
            return (
              <button
                key={run.id}
                type="button"
                onClick={() => setSelectedRunId(run.id)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                  isCurrent
                    ? "border-sky-500/40 bg-sky-500/20 text-sky-100"
                    : "border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {/* Latest / Selected Run Summary */}
      {loadingRuns && runs.length === 0 ? (
        <p className="text-xs text-slate-400">Loading tailoring history...</p>
      ) : !activeRun ? (
        <p className="text-xs text-slate-400">
          No tailored CV generated for this job yet. Choose a tailoring level
          and click Tailor CV (Agents 1–4) to create ATS-ready PDF, DOCX, and
          Markdown files.
        </p>
      ) : (
        <div className="space-y-4 border-t border-slate-800 pt-4">
          {/* Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-200">
                Latest Tailoring Run
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  formatRunStatus(activeRun.status).className
                }`}
              >
                {formatRunStatus(activeRun.status).label}
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] text-slate-300">
                Level: {activeRun.tailoring_level}
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] text-slate-300">
                Target: {activeRun.target_language}
              </span>
            </div>
            <span className="text-xs text-slate-400">
              <code className="text-slate-300">
                {formatLocalTimestamp(
                  activeRun.completed_at ?? activeRun.created_at,
                ) ?? "—"}
              </code>
            </span>
          </div>

          {activeRun.error_message && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
            >
              {activeRun.error_message}
            </div>
          )}

          {/* 3-Card Scorecard */}
          <div className="grid gap-3 sm:grid-cols-3">
            {/* Recruiter Score */}
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Recruiter Score
              </div>
              <div className="mt-1.5 text-xl font-semibold text-white">
                {activeRun.recruiter_score !== null
                  ? `${activeRun.recruiter_score} / 100`
                  : "—"}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                Revisions: {activeRun.revision_count}
              </div>
            </div>

            {/* Anti-Hallucination */}
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Anti-Hallucination
              </div>
              <div className="mt-1.5">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    activeRun.anti_hallucination_passed
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                      : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                  }`}
                >
                  {activeRun.anti_hallucination_passed
                    ? "PASSED (0 issues)"
                    : `FLAGGED (${activeRun.hallucination_issues.length} ${
                        activeRun.hallucination_issues.length === 1
                          ? "issue"
                          : "issues"
                      })`}
                </span>
              </div>
              <div className="mt-1.5 text-xs text-slate-400">
                {activeRun.anti_hallucination_passed
                  ? "Grounded in Base CV and RAG memory"
                  : "Review flagged claims below"}
              </div>
            </div>

            {/* ATS Parser Audit */}
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                ATS Parser Audit (pdfplumber)
              </div>
              <div className="mt-1.5">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    activeRun.parser_audit_passed
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                      : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                  }`}
                >
                  {activeRun.parser_audit_passed ? "PASSED" : "NEEDS REVIEW"}
                </span>
              </div>
              <div className="mt-1.5 text-xs text-slate-400">
                {activeRun.parser_page_count}{" "}
                {activeRun.parser_page_count === 1 ? "page" : "pages"} ·{" "}
                {activeRun.parser_word_count.toLocaleString("en-US")} words
              </div>
            </div>
          </div>

          {/* Hallucination Issues (if any) */}
          {activeRun.hallucination_issues.length > 0 && (
            <details
              open
              className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100"
            >
              <summary className="cursor-pointer font-medium">
                Hallucination audit notes ({activeRun.hallucination_issues.length})
              </summary>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-amber-200/90">
                {activeRun.hallucination_issues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            </details>
          )}

          {/* Parser Audit Issues (if any) */}
          {activeRun.parser_audit_issues.length > 0 && (
            <details
              open
              className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100"
            >
              <summary className="cursor-pointer font-medium">
                PDF parser audit notes ({activeRun.parser_audit_issues.length})
              </summary>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-amber-200/90">
                {activeRun.parser_audit_issues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            </details>
          )}

          {/* Matched Keywords & Missing Gaps */}
          {(activeRun.matched_keywords.length > 0 ||
            activeRun.missing_gaps.length > 0) && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="text-xs font-medium text-slate-300">
                  Matched Keywords
                </div>
                {activeRun.matched_keywords.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {activeRun.matched_keywords.map((keyword, idx) => (
                      <span
                        key={`${keyword}-${idx}`}
                        className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] text-emerald-200"
                      >
                        {keyword}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">None listed.</p>
                )}
              </div>

              <div>
                <div className="text-xs font-medium text-slate-300">
                  Missing Gaps
                </div>
                {activeRun.missing_gaps.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {activeRun.missing_gaps.map((gap, idx) => (
                      <span
                        key={`${gap}-${idx}`}
                        className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] text-amber-200"
                      >
                        {gap}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-slate-500">
                    No major skill gaps detected.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Recruiter Feedback */}
          {activeRun.recruiter_feedback && (
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs">
              <div className="font-medium text-slate-200">
                Recruiter Feedback
              </div>
              <p className="mt-1 leading-relaxed text-slate-300">
                {activeRun.recruiter_feedback}
              </p>
            </div>
          )}

          {/* Key Changes */}
          {activeRun.changes_summary.length > 0 && (
            <div className="text-xs">
              <div className="font-medium text-slate-300">Key Changes</div>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-slate-400">
                {activeRun.changes_summary.map((change, idx) => (
                  <li key={idx}>{change}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Agent Provider/Model Badges */}
          {agentEntries.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-400">
                Agent Execution
              </div>
              <div className="flex flex-wrap gap-1.5">
                {agentEntries.map(([slot, meta]) => (
                  <span
                    key={slot}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] text-slate-300"
                  >
                    <span className="font-medium text-slate-200">
                      {AGENT_SLOT_LABELS[slot] ?? slot}:
                    </span>
                    <span>
                      {meta.provider ?? "unknown"}
                      {meta.model ? ` / ${meta.model}` : ""}
                    </span>
                    {meta.used_ollama_fallback && (
                      <span className="rounded bg-amber-500/20 px-1 text-[10px] text-amber-200">
                        Ollama fallback
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Download Buttons */}
          {activeRun.status === "completed" && (
            <div className="space-y-2 border-t border-slate-800 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">
                  Exports
                </span>
                {activeRun.export_filename_stem && (
                  <code className="text-[11px] text-slate-400">
                    {activeRun.export_filename_stem}.{"{pdf,docx,md}"}
                  </code>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/delivery/${encodeURIComponent(activeRun.id)}`}
                  className="inline-flex items-center rounded-lg border border-sky-500/50 bg-sky-500/20 px-3.5 py-2 text-xs font-semibold text-sky-100 transition hover:bg-sky-500/30"
                >
                  Open Delivery Panel &rarr;
                </Link>
                {exportFormats.map((fmt) => (
                  <a
                    key={fmt}
                    href={`/api/backend/api/v1/tailor/runs/${activeRun.id}/export/${fmt}`}
                    download
                    className="inline-flex items-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-100 transition hover:bg-emerald-500/25"
                  >
                    {FORMAT_LABELS[fmt]}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
