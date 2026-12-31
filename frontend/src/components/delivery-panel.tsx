"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { formatLocalTimestamp } from "@/lib/format";
import { type TranslationKey, useI18n } from "@/lib/i18n";
import {
  fetchTelemetryEvents,
  type TelemetryEventsResponse,
} from "@/lib/telemetry";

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

const TABS: ReadonlyArray<{ id: DeliveryTab; labelKey: TranslationKey }> = [
  { id: "scorecard", labelKey: "delivery.tab.scorecard" },
  { id: "diff", labelKey: "delivery.tab.diff" },
  { id: "preview", labelKey: "delivery.tab.preview" },
  { id: "outreach", labelKey: "delivery.tab.outreach" },
];

const FORMAT_LABEL_KEYS: Record<ExportFormat, TranslationKey> = {
  pdf: "common.downloadPdf",
  docx: "common.downloadDocx",
  md: "common.downloadMd",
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

const AGENT_SLOT_KEYS: Record<string, TranslationKey> = {
  agent_1: "tailor.agent.agent_1",
  agent_2: "tailor.agent.agent_2",
  agent_3: "tailor.agent.agent_3",
  agent_4: "tailor.agent.agent_4",
};

function getSafeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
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

function normalizeDraftNewlines(text: string | null | undefined): string {
  if (!text) return "";
  return text.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n");
}

export function DeliveryPanel({ runId }: DeliveryPanelProps) {
  const { locale, t } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const numberLocale = locale === "pt-BR" ? "pt-BR" : "en-US";

  const [data, setData] = useState<DeliveryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DeliveryTab>("scorecard");
  const [runTelemetry, setRunTelemetry] =
    useState<TelemetryEventsResponse | null>(null);

  const [copiedRawText, setCopiedRawText] = useState(false);
  const [copiedOutreach, setCopiedOutreach] = useState<
    Record<OutreachKind, boolean>
  >({
    cover_letter: false,
    recruiter_message: false,
  });

  const [outreachLanguages, setOutreachLanguages] = useState<
    Record<OutreachKind, string>
  >({
    cover_letter: "",
    recruiter_message: "",
  });
  const [outreachDraftTexts, setOutreachDraftTexts] = useState<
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

  function getAtsLabel(platform: string | null | undefined): string {
    if (!platform || platform.toLowerCase() === "generic") {
      return t("common.ats.generic");
    }
    return ATS_LABELS[platform.toLowerCase()] ?? platform;
  }

  function getLanguageLabel(code: string | null | undefined): string {
    if (!code) return t("common.auto");
    const lower = code.toLowerCase();
    if (lower.startsWith("en")) return t("common.lang.en");
    if (lower.startsWith("pt")) return t("common.lang.pt");
    if (lower.startsWith("es")) return t("common.lang.es");
    return code.toUpperCase();
  }

  function getLevelLabel(level: string): string {
    if (level === "conservative") return t("common.level.conservative");
    if (level === "balanced") return t("common.level.balanced");
    if (level === "aggressive") return t("common.level.aggressive");
    return level;
  }

  function formatRunStatusStyle(status: string): {
    label: string;
    style: { backgroundColor: string; color: string };
  } {
    if (status === "completed") {
      return {
        label: t("tailor.status.completed"),
        style: {
          backgroundColor: "var(--status-success-soft)",
          color: "var(--status-success)",
        },
      };
    }
    if (status === "failed") {
      return {
        label: t("tailor.status.failed"),
        style: {
          backgroundColor: "var(--status-danger-soft)",
          color: "var(--status-danger)",
        },
      };
    }
    return {
      label: t("tailor.status.running"),
      style: {
        backgroundColor: "var(--status-info-soft)",
        color: "var(--status-info)",
      },
    };
  }

  function formatChangeTypeBadge(changeType: string): {
    label: string;
    style: { backgroundColor: string; color: string };
  } {
    switch (changeType.toLowerCase()) {
      case "added":
        return {
          label: t("delivery.changeType.added"),
          style: {
            backgroundColor: "var(--status-success-soft)",
            color: "var(--status-success)",
          },
        };
      case "rewritten":
        return {
          label: t("delivery.changeType.rewritten"),
          style: {
            backgroundColor: "var(--status-info-soft)",
            color: "var(--status-info)",
          },
        };
      case "reordered":
        return {
          label: t("delivery.changeType.reordered"),
          style: {
            backgroundColor: "var(--status-warning-soft)",
            color: "var(--status-warning)",
          },
        };
      case "highlighted":
        return {
          label: t("delivery.changeType.highlighted"),
          style: {
            backgroundColor: "var(--accent-soft)",
            color: "var(--accent-soft-text)",
          },
        };
      default:
        return {
          label: changeType,
          style: {
            backgroundColor: "var(--bg-surface-subtle)",
            color: "var(--text-muted)",
          },
        };
    }
  }

  const extractApiError = useCallback(
    (payload: unknown, status: number, fallback: string): string => {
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

      if (status === 404) return tRef.current("delivery.errNotFound");
      if (status === 423) return tRef.current("delivery.errVaultLocked");
      if (status === 409) return tRef.current("delivery.errNotCompleted");
      if (status === 503) return tRef.current("delivery.errKeysExhausted");
      if (status === 502) return tRef.current("delivery.errUpstream");
      return fallback;
    },
    [],
  );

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
            tRef.current("delivery.errLoadDelivery", { status: response.status }),
          ),
        );
        return;
      }
      const typed = payload as DeliveryPayload;
      setData(typed);
      setOutreachDraftTexts({
        cover_letter: normalizeDraftNewlines(
          typed.outreach.cover_letter?.text,
        ),
        recruiter_message: normalizeDraftNewlines(
          typed.outreach.recruiter_message?.text,
        ),
      });
    } catch {
      setData(null);
      setLoadError(tRef.current("common.backendUnreachable"));
    } finally {
      setLoading(false);
    }
  }, [runId, extractApiError]);

  const loadRunTelemetry = useCallback(async () => {
    const payload = await fetchTelemetryEvents({ runId, limit: 50 });
    if (payload) {
      setRunTelemetry(payload);
    }
  }, [runId]);

  useEffect(() => {
    void loadDelivery();
    void loadRunTelemetry();
  }, [loadDelivery, loadRunTelemetry]);

  async function copyToClipboard(text: string, onSuccess: () => void) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      onSuccess();
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  }

  async function handleGenerateOutreach(kind: OutreachKind) {
    const selectedLanguage = outreachLanguages[kind] || null;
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
              t("delivery.errGenerateDraft", { status: response.status }),
            ),
          },
        }));
        return;
      }

      const generated = payload as OutreachGenerationResponse;
      const normalized = normalizeDraftNewlines(generated.text);
      setOutreachDraftTexts((prev) => ({ ...prev, [kind]: normalized }));
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          outreach: {
            ...prev.outreach,
            [kind]: {
              text: normalized,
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
          message: t("common.backendUnreachable"),
        },
      }));
    } finally {
      setGeneratingKind((prev) => ({ ...prev, [kind]: false }));
    }
  }

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-[1280px] space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <div className="space-y-4">
          <div className="cg-skeleton h-5 w-32" />
          <div className="cg-skeleton h-32 w-full rounded-[var(--radius-md)]" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="cg-skeleton h-24 w-full rounded-[var(--radius-md)]"
              />
            ))}
          </div>
        </div>
      </main>
    );
  }

  if (loadError || !data) {
    return (
      <main className="mx-auto w-full max-w-[1280px] space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        <section className="space-y-4">
          <Link
            href="/jobs"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("delivery.backToJobs")}</span>
          </Link>

          <div
            role="alert"
            className="rounded-[var(--radius-md)] border p-6 text-sm"
            style={{
              backgroundColor: "var(--status-danger-soft)",
              borderColor: "var(--status-danger)",
              color: "var(--status-danger)",
            }}
          >
            <p className="font-semibold">{t("delivery.unableTitle")}</p>
            <p className="mt-1 text-xs text-[var(--text-primary)]">
              {loadError ?? t("delivery.unavailableFallback")}
            </p>
            <button
              type="button"
              onClick={() => void loadDelivery()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("common.retry")}</span>
            </button>
          </div>
        </section>
      </main>
    );
  }

  const { run, job, scorecard, explainable_diff: diff, outreach } = data;
  const runStatus = formatRunStatusStyle(run.status);
  const completedTimestamp =
    formatLocalTimestamp(run.completed_at ?? run.created_at) ?? "-";
  const jobTitle = job.title?.trim() || t("delivery.untitledRole");
  const jobCompany = job.company?.trim() || t("delivery.unknownCompany");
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
    <main className="mx-auto w-full max-w-[1280px] space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      {/* Single Back Link -> returns directly to /jobs with this job's 50% Inspector Drawer open */}
      <div>
        <Link
          href={`/jobs?jobId=${encodeURIComponent(run.job_id)}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("delivery.backToJobs")}</span>
        </Link>
      </div>

      {/* v5 Delivery Header Card */}
      <section
        aria-label={t("delivery.summaryAria")}
        className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              {jobTitle}
              <span className="font-normal text-[var(--text-muted)]">
                {" "}
                · {jobCompany}
              </span>
            </h1>

            {(job.location || safeJobUrl) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-[var(--text-muted)]">
                {job.location && <span>{job.location}</span>}
                {safeJobUrl && (
                  <a
                    href={safeJobUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex max-w-lg items-center gap-1 truncate font-medium text-[var(--accent-primary)] hover:underline"
                  >
                    <span className="truncate">{safeJobUrl}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                )}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold"
                style={runStatus.style}
              >
                {runStatus.label}
              </span>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-primary)]">
                {t("jobs.atsPrefix", {
                  ats: getAtsLabel(job.ats_platform || run.ats_platform),
                })}
              </span>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-primary)]">
                {t("tailor.targetPill", {
                  lang: getLanguageLabel(
                    run.target_language || job.target_cv_language,
                  ),
                })}
              </span>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-primary)]">
                {getLevelLabel(run.tailoring_level)}
              </span>
              <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                {completedTimestamp}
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
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t(FORMAT_LABEL_KEYS[fmt])}</span>
                </a>
              ))}
            </div>
          )}
        </div>

        {run.export_filename_stem && run.status === "completed" && (
          <div className="mt-3 min-w-0 text-xs text-[var(--text-muted)]">
            {t("delivery.exportFileBase")}{" "}
            <code className="break-all rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
              {run.export_filename_stem}
            </code>
          </div>
        )}

        {run.error_message && (
          <div
            role="alert"
            className="mt-4 rounded-[var(--radius-sm)] border px-4 py-3 text-xs"
            style={{
              backgroundColor: "var(--status-danger-soft)",
              borderColor: "var(--status-danger)",
              color: "var(--status-danger)",
            }}
          >
            {run.error_message}
          </div>
        )}
      </section>

      {/* Accessible 4-Tab Bar */}
      <div
        role="tablist"
        aria-label={t("delivery.tabsAria")}
        className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3"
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
              className={`rounded-[var(--radius-sm)] border px-3.5 py-2 text-xs font-semibold transition-colors ${
                isSelected
                  ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
              }`}
            >
              {t(tab.labelKey)}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Recruiter Scorecard */}
      {activeTab === "scorecard" && (
        <section
          id="panel-scorecard"
          role="tabpanel"
          aria-labelledby="tab-scorecard"
          className="space-y-6"
        >
          {/* 4-Metric Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("tailor.recruiterScore")}
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {scorecard.recruiter_score !== null
                  ? `${scorecard.recruiter_score} / 100`
                  : "-"}
              </div>
              <div className="mt-1 text-xs text-[var(--text-muted)]">
                {t("delivery.overallAlignment")}
              </div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("tailor.antiHallucination")}
              </div>
              <div className="mt-2">
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={
                    scorecard.anti_hallucination_passed
                      ? {
                          backgroundColor: "var(--status-success-soft)",
                          color: "var(--status-success)",
                        }
                      : {
                          backgroundColor: "var(--status-warning-soft)",
                          color: "var(--status-warning)",
                        }
                  }
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {scorecard.anti_hallucination_passed
                      ? t("tailor.passedZeroIssues")
                      : t("tailor.flaggedIssues", {
                          count: scorecard.hallucination_issues.length,
                        })}
                  </span>
                </span>
              </div>
              <div className="mt-1.5 text-xs text-[var(--text-muted)]">
                {scorecard.anti_hallucination_passed
                  ? t("tailor.groundedSubtext")
                  : t("tailor.reviewFlaggedSubtext")}
              </div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("delivery.atsParserAudit")}
              </div>
              <div className="mt-2">
                <span
                  className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold"
                  style={
                    scorecard.parser_audit_passed
                      ? {
                          backgroundColor: "var(--status-success-soft)",
                          color: "var(--status-success)",
                        }
                      : {
                          backgroundColor: "var(--status-warning-soft)",
                          color: "var(--status-warning)",
                        }
                  }
                >
                  {scorecard.parser_audit_passed
                    ? t("tailor.passed")
                    : t("tailor.needsReview")}
                </span>
              </div>
              <div className="mt-1.5 text-xs text-[var(--text-muted)]">
                {t("tailor.pagesWords", {
                  pages: scorecard.parser_page_count,
                  words: scorecard.parser_word_count.toLocaleString(numberLocale),
                })}
              </div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("delivery.revisionsTitle")}
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {scorecard.revision_count}
              </div>
              <div className="mt-1 text-xs text-[var(--text-muted)]">
                {t("delivery.revisionCycle")}
              </div>
            </div>
          </div>

          {/* Audit Issues */}
          {scorecard.hallucination_issues.length > 0 && (
            <div
              className="rounded-[var(--radius-md)] border p-4 text-xs"
              style={{
                backgroundColor: "var(--status-warning-soft)",
                borderColor: "var(--status-warning)",
                color: "var(--status-warning)",
              }}
            >
              <div className="font-semibold">
                {t("delivery.hallucinationIssues", {
                  count: scorecard.hallucination_issues.length,
                })}
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-[var(--text-primary)]">
                {scorecard.hallucination_issues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            </div>
          )}

          {scorecard.parser_audit_issues.length > 0 && (
            <div
              className="rounded-[var(--radius-md)] border p-4 text-xs"
              style={{
                backgroundColor: "var(--status-warning-soft)",
                borderColor: "var(--status-warning)",
                color: "var(--status-warning)",
              }}
            >
              <div className="font-semibold">
                {t("delivery.parserAuditIssues", {
                  count: scorecard.parser_audit_issues.length,
                })}
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-[var(--text-primary)]">
                {scorecard.parser_audit_issues.map((issue, idx) => (
                  <li key={idx}>{issue}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Matched Keywords & Missing Gaps */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("delivery.matchedKeywordsCount", {
                  count: scorecard.matched_keywords.length,
                })}
              </h2>
              {scorecard.matched_keywords.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {scorecard.matched_keywords.map((keyword, idx) => (
                    <span
                      key={`${keyword}-${idx}`}
                      className="rounded-full px-2.5 py-0.5 text-xs font-medium"
                      style={{
                        backgroundColor: "var(--status-success-soft)",
                        color: "var(--status-success)",
                      }}
                    >
                      {keyword}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  {t("delivery.noMatchedKeywords")}
                </p>
              )}
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("delivery.missingGapsCount", {
                  count: scorecard.missing_gaps.length,
                })}
              </h2>
              {scorecard.missing_gaps.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {scorecard.missing_gaps.map((gap, idx) => (
                    <span
                      key={`${gap}-${idx}`}
                      className="rounded-full px-2.5 py-0.5 text-xs font-medium"
                      style={{
                        backgroundColor: "var(--status-warning-soft)",
                        color: "var(--status-warning)",
                      }}
                    >
                      {gap}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  {t("delivery.noMissingGaps")}
                </p>
              )}
            </div>
          </div>

          {/* Required vs. Preferred Skills */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("delivery.requiredSkillsCount", {
                  count: scorecard.required_skills.length,
                })}
              </h2>
              {scorecard.required_skills.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {scorecard.required_skills.map((skill, idx) => (
                    <span
                      key={`${skill}-${idx}`}
                      className="rounded-full px-2.5 py-0.5 text-xs font-medium"
                      style={{
                        backgroundColor: "var(--accent-soft)",
                        color: "var(--accent-soft-text)",
                      }}
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  {t("delivery.noRequiredSkills")}
                </p>
              )}
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("delivery.preferredSkillsCount", {
                  count: scorecard.preferred_skills.length,
                })}
              </h2>
              {scorecard.preferred_skills.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {scorecard.preferred_skills.map((skill, idx) => (
                    <span
                      key={`${skill}-${idx}`}
                      className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-xs text-[var(--text-primary)]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  {t("delivery.noPreferredSkills")}
                </p>
              )}
            </div>
          </div>

          {/* Matched RAG Facts */}
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              {t("delivery.matchedFactsCount", {
                count: scorecard.matched_facts.length,
              })}
            </h2>
            {scorecard.matched_facts.length > 0 ? (
              <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--text-primary)]">
                {scorecard.matched_facts.map((fact, idx) => (
                  <li key={idx}>{fact}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                {t("delivery.noMatchedFacts")}
              </p>
            )}
          </div>

          {/* Recruiter Feedback & Tailoring Strategy */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("tailor.recruiterFeedback")}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--text-primary)]">
                {scorecard.recruiter_feedback?.trim() ||
                  t("delivery.noRecruiterFeedback")}
              </p>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("delivery.tailoringStrategy")}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--text-primary)]">
                {scorecard.tailoring_strategy?.trim() ||
                  t("delivery.noStrategySummary")}
              </p>
            </div>
          </div>

          {/* Agent Execution Meta */}
          {agentEntries.length > 0 && (
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("tailor.agentExecution")}
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {agentEntries.map(([slot, meta]) => (
                  <span
                    key={slot}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1 text-xs text-[var(--text-muted)]"
                  >
                    <span className="font-semibold text-[var(--text-primary)]">
                      {AGENT_SLOT_KEYS[slot] ? t(AGENT_SLOT_KEYS[slot]) : slot}:
                    </span>
                    <span>
                      {meta.provider ?? t("common.unknown")}
                      {meta.model ? ` / ${meta.model}` : ""}
                    </span>
                    {meta.used_ollama_fallback && (
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                        style={{
                          backgroundColor: "var(--status-warning-soft)",
                          color: "var(--status-warning)",
                        }}
                      >
                        {t("tailor.ollamaFallback")}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Per-Run LLM Execution Telemetry */}
          {runTelemetry && runTelemetry.events.length > 0 && (
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  {t("telemetry.runTitle")}
                </h2>
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  {t("telemetry.runSubtitle", {
                    calls:
                      runTelemetry.summary.total_calls.toLocaleString(
                        numberLocale,
                      ),
                    tokens:
                      runTelemetry.summary.total_tokens.toLocaleString(
                        numberLocale,
                      ),
                    latency: Math.round(
                      runTelemetry.summary.avg_latency_ms,
                    ).toLocaleString(numberLocale),
                  })}
                </span>
              </div>
              <div className="mt-3 overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--border-subtle)]">
                <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      <th className="px-3 py-2">{t("telemetry.col.agent")}</th>
                      <th className="px-3 py-2">
                        {t("telemetry.col.providerModel")}
                      </th>
                      <th className="px-3 py-2 text-right">
                        {t("telemetry.col.tokens")}
                      </th>
                      <th className="px-3 py-2 text-right">
                        {t("telemetry.col.latency")}
                      </th>
                      <th className="px-3 py-2 text-right">
                        {t("telemetry.col.status")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
                    {runTelemetry.events.map((ev) => {
                      const statusStyle =
                        ev.status === "ok"
                          ? {
                              backgroundColor: "var(--status-success-soft)",
                              color: "var(--status-success)",
                            }
                          : ev.status === "fallback"
                            ? {
                                backgroundColor: "var(--status-warning-soft)",
                                color: "var(--status-warning)",
                              }
                            : {
                                backgroundColor: "var(--status-danger-soft)",
                                color: "var(--status-danger)",
                              };
                      const statusLabel =
                        ev.status === "ok"
                          ? t("telemetry.status.ok")
                          : ev.status === "fallback"
                            ? t("telemetry.status.fallback")
                            : t("telemetry.status.error");

                      return (
                        <tr key={ev.id}>
                          <td className="px-3 py-2">
                            <div className="font-mono text-[11px] font-semibold text-[var(--text-primary)]">
                              {ev.agent_name}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {ev.operation}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-[var(--text-primary)]">
                                {ev.provider}
                              </span>
                              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                                / {ev.model_name}
                              </span>
                              {ev.used_ollama_fallback && (
                                <span
                                  className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                                  style={{
                                    backgroundColor:
                                      "var(--status-warning-soft)",
                                    color: "var(--status-warning)",
                                  }}
                                >
                                  {t("telemetry.ollamaBadge")}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[11px] tabular-nums text-[var(--text-primary)]">
                            {ev.total_tokens !== null
                              ? ev.total_tokens.toLocaleString(numberLocale)
                              : "--"}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                            {ev.latency_ms.toLocaleString(numberLocale)} ms
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right">
                            <span
                              className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold"
                              style={statusStyle}
                            >
                              {statusLabel}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Tab 2: What Changed & Why */}
      {activeTab === "diff" && (
        <section
          id="panel-diff"
          role="tabpanel"
          aria-labelledby="tab-diff"
          className="space-y-6"
        >
          {/* Stats Bar */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("delivery.baseCvWords")}
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
                {diff.base_cv_available
                  ? diff.stats.base_word_count.toLocaleString(numberLocale)
                  : "-"}
              </div>
              <div className="mt-1 truncate text-xs text-[var(--text-muted)]">
                {diff.base_cv_filename || t("delivery.baseCvUnavailable")}
              </div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("delivery.tailoredCvWords")}
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-[var(--text-primary)]">
                {diff.stats.tailored_word_count.toLocaleString(numberLocale)}
              </div>
              <div className="mt-1 text-xs text-[var(--text-muted)]">
                {t("delivery.tailoredMdOutput")}
              </div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("delivery.keywordsMatched")}
              </div>
              <div
                className="mt-1.5 font-mono text-lg font-bold tabular-nums"
                style={{ color: "var(--status-success)" }}
              >
                {diff.stats.keywords_matched_count.toLocaleString(numberLocale)}
              </div>
              <div className="mt-1 text-xs text-[var(--text-muted)]">
                {t("delivery.alignedWithJob")}
              </div>
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("tailor.missingGaps")}
              </div>
              <div
                className="mt-1.5 font-mono text-lg font-bold tabular-nums"
                style={{ color: "var(--status-warning)" }}
              >
                {diff.stats.missing_gaps_count.toLocaleString(numberLocale)}
              </div>
              <div className="mt-1 text-xs text-[var(--text-muted)]">
                {t("delivery.notInvented")}
              </div>
            </div>
          </div>

          {/* Structured Change Cards */}
          <div className="space-y-3">
            <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              {t("delivery.explainedChanges", {
                count: diff.changes_explained.length,
              })}
            </h2>
            {diff.changes_explained.length > 0 ? (
              <div className="grid gap-3 md:grid-cols-2">
                {diff.changes_explained.map((change, idx) => {
                  const typeBadge = formatChangeTypeBadge(change.change_type);
                  return (
                    <article
                      key={idx}
                      className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]">
                          {change.section}
                        </span>
                        <span
                          className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                          style={typeBadge.style}
                        >
                          {typeBadge.label}
                        </span>
                      </div>
                      <p className="mt-2.5 text-sm font-semibold text-[var(--text-primary)]">
                        {change.summary}
                      </p>
                      <div className="mt-2.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-muted)]">
                        <span className="font-semibold text-[var(--accent-primary)]">
                          {t("delivery.whyPrefix")}{" "}
                        </span>
                        {change.why}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-muted)]">
                {t("delivery.noChangeNotes")}
              </div>
            )}
          </div>

          {/* Skills Diff */}
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h2
                className="text-xs font-semibold uppercase tracking-wide"
                style={{ color: "var(--status-success)" }}
              >
                {t("delivery.highlightedAdded", {
                  count: diff.skills_diff.added_or_highlighted.length,
                })}
              </h2>
              {diff.skills_diff.added_or_highlighted.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {diff.skills_diff.added_or_highlighted.map((skill, idx) => (
                    <span
                      key={`${skill}-${idx}`}
                      className="rounded-full px-2.5 py-0.5 text-xs font-medium"
                      style={{
                        backgroundColor: "var(--status-success-soft)",
                        color: "var(--status-success)",
                      }}
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  {t("delivery.noneHighlighted")}
                </p>
              )}
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                {t("delivery.retained", {
                  count: diff.skills_diff.retained.length,
                })}
              </h2>
              {diff.skills_diff.retained.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {diff.skills_diff.retained.map((skill, idx) => (
                    <span
                      key={`${skill}-${idx}`}
                      className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-xs text-[var(--text-primary)]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  {t("tailor.noneListed")}
                </p>
              )}
            </div>

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <h2
                className="text-xs font-semibold uppercase tracking-wide"
                style={{ color: "var(--status-warning)" }}
              >
                {t("delivery.missingFromCv", {
                  count: diff.skills_diff.missing_from_cv.length,
                })}
              </h2>
              {diff.skills_diff.missing_from_cv.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {diff.skills_diff.missing_from_cv.map((skill, idx) => (
                    <span
                      key={`${skill}-${idx}`}
                      className="rounded-full px-2.5 py-0.5 text-xs font-medium"
                      style={{
                        backgroundColor: "var(--status-warning-soft)",
                        color: "var(--status-warning)",
                      }}
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-[var(--text-muted)]">
                  {t("delivery.noMissingFlagged")}
                </p>
              )}
            </div>
          </div>

          {/* Collapsible Line-by-Line Diff */}
          <details className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <summary className="cursor-pointer text-xs font-semibold text-[var(--text-primary)]">
              {t("delivery.lineDiffSummary", {
                count: diff.text_diff_hunks.length,
              })}
            </summary>

            {!diff.base_cv_available ? (
              <p className="mt-3 text-xs text-[var(--text-muted)]">
                {t("delivery.baseCvGone")}
              </p>
            ) : diff.text_diff_hunks.length === 0 ? (
              <p className="mt-3 text-xs text-[var(--text-muted)]">
                {t("delivery.noLineDiffs")}
              </p>
            ) : (
              <div className="mt-4 max-h-[520px] space-y-2 overflow-y-auto rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 font-mono text-xs">
                {diff.text_diff_hunks.map((hunk, hunkIdx) => (
                  <div key={hunkIdx} className="space-y-0.5">
                    {hunk.op === "equal" &&
                      hunk.tailored_lines.map((line, lineIdx) => (
                        <div
                          key={`eq-${lineIdx}`}
                          className="whitespace-pre-wrap break-words px-2 py-0.5 text-[var(--text-muted)]"
                        >
                          {"  "}
                          {line}
                        </div>
                      ))}

                    {(hunk.op === "delete" || hunk.op === "replace") &&
                      hunk.base_lines.map((line, lineIdx) => (
                        <div
                          key={`del-${lineIdx}`}
                          className="whitespace-pre-wrap break-words rounded px-2 py-0.5"
                          style={{
                            backgroundColor: "var(--status-danger-soft)",
                            color: "var(--status-danger)",
                          }}
                        >
                          - {line}
                        </div>
                      ))}

                    {(hunk.op === "insert" || hunk.op === "replace") &&
                      hunk.tailored_lines.map((line, lineIdx) => (
                        <div
                          key={`ins-${lineIdx}`}
                          className="whitespace-pre-wrap break-words rounded px-2 py-0.5"
                          style={{
                            backgroundColor: "var(--status-success-soft)",
                            color: "var(--status-success)",
                          }}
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

      {/* Tab 3: Human vs. Machine */}
      {activeTab === "preview" && (
        <section
          id="panel-preview"
          role="tabpanel"
          aria-labelledby="tab-preview"
          className="grid gap-6 lg:grid-cols-2"
        >
          {/* Left Pane: Human View (Rendered PDF) */}
          <div className="flex flex-col rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  {t("delivery.humanViewTitle")}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {t("delivery.humanViewDesc")}
                </p>
              </div>
              {pdfAvailable && (
                <a
                  href={inlinePdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
                >
                  <span>{t("delivery.openPdfNewTab")}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>

            {pdfAvailable ? (
              <div className="mt-4 flex-1 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                <iframe
                  src={inlinePdfUrl}
                  title={t("delivery.pdfPreviewTitle")}
                  className="h-[680px] w-full bg-white"
                />
              </div>
            ) : (
              <div className="mt-4 flex h-[320px] items-center justify-center rounded-[var(--radius-sm)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6 text-center text-xs text-[var(--text-muted)]">
                {t("delivery.pdfUnavailable")}
              </div>
            )}
          </div>

          {/* Right Pane: Machine View (Raw pdfplumber Text) */}
          <div className="flex flex-col rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  {t("delivery.machineViewTitle")}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {t("delivery.machineViewDesc")}
                </p>
              </div>
              <button
                type="button"
                disabled={!rawExtractedText}
                onClick={() =>
                  void copyToClipboard(rawExtractedText, () => {
                    setCopiedRawText(true);
                    window.setTimeout(() => setCopiedRawText(false), 2000);
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {copiedRawText ? (
                  <Check
                    className="h-3.5 w-3.5"
                    style={{ color: "var(--status-success)" }}
                    aria-hidden="true"
                  />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {copiedRawText
                    ? t("common.copied")
                    : t("delivery.copyRawText")}
                </span>
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <span
                className="rounded-full px-2.5 py-0.5 font-semibold"
                style={
                  scorecard.parser_audit_passed
                    ? {
                        backgroundColor: "var(--status-success-soft)",
                        color: "var(--status-success)",
                      }
                    : {
                        backgroundColor: "var(--status-warning-soft)",
                        color: "var(--status-warning)",
                      }
                }
              >
                {scorecard.parser_audit_passed
                  ? t("delivery.parserPassed")
                  : t("delivery.parserNeedsReview")}
              </span>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[var(--text-primary)]">
                {t("delivery.wordsCount", {
                  count: scorecard.parser_word_count.toLocaleString(numberLocale),
                })}
              </span>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[var(--text-primary)]">
                {t("delivery.pagesCount", {
                  count: scorecard.parser_page_count.toLocaleString(numberLocale),
                })}
              </span>
            </div>

            {scorecard.parser_audit_issues.length > 0 && (
              <div
                className="mt-3 rounded-[var(--radius-sm)] border p-3 text-xs"
                style={{
                  backgroundColor: "var(--status-warning-soft)",
                  borderColor: "var(--status-warning)",
                  color: "var(--status-warning)",
                }}
              >
                <div className="font-semibold">
                  {t("delivery.parserWarnings")}
                </div>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-[var(--text-primary)]">
                  {scorecard.parser_audit_issues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}

            <pre className="mt-4 h-[620px] flex-1 overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 font-mono text-xs leading-relaxed text-[var(--text-primary)]">
              {rawExtractedText || t("delivery.noRawParserText")}
            </pre>
          </div>
        </section>
      )}

      {/* Tab 4: Cover Letter & Recruiter Message */}
      {activeTab === "outreach" && (
        <section
          id="panel-outreach"
          role="tabpanel"
          aria-labelledby="tab-outreach"
          className="space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                {t("delivery.outreachTitle")}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {t("delivery.outreachDesc")}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
                {t("delivery.jobLanguageTag", {
                  lang: getLanguageLabel(job.job_language),
                })}
              </span>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
                {t("delivery.targetCvTag", {
                  lang: getLanguageLabel(
                    run.target_language || job.target_cv_language,
                  ),
                })}
              </span>
            </div>
          </div>

          {run.status !== "completed" && (
            <div
              role="status"
              className="rounded-[var(--radius-md)] border px-4 py-3 text-xs font-medium"
              style={{
                backgroundColor: "var(--status-warning-soft)",
                borderColor: "var(--status-warning)",
                color: "var(--status-warning)",
              }}
            >
              {t("delivery.outreachPending")}
            </div>
          )}

          {/* Two Outreach Cards */}
          <div className="grid gap-6 lg:grid-cols-2">
            {(
              [
                {
                  kind: "cover_letter" as const,
                  title: t("delivery.coverLetterTitle"),
                  subtitle: t("delivery.coverLetterDesc"),
                  draft: outreach.cover_letter,
                },
                {
                  kind: "recruiter_message" as const,
                  title: t("delivery.recruiterMsgTitle"),
                  subtitle: t("delivery.recruiterMsgDesc"),
                  draft: outreach.recruiter_message,
                },
              ] as const
            ).map(({ kind, title, subtitle, draft }) => {
              const isGenerating = generatingKind[kind];
              const selectedLang = outreachLanguages[kind];
              const errorState = outreachErrors[kind];
              const isCopied = copiedOutreach[kind];
              const draftText = outreachDraftTexts[kind];
              const generatedTimestamp = draft
                ? formatLocalTimestamp(draft.generated_at) ?? draft.generated_at
                : null;

              return (
                <article
                  key={kind}
                  className="flex flex-col rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                        {title}
                      </h3>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        {subtitle}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={t("delivery.outreachLangAria", { title })}
                        value={selectedLang}
                        onChange={(event) => {
                          setOutreachLanguages((prev) => ({
                            ...prev,
                            [kind]: event.target.value,
                          }));
                          setOutreachErrors((prev) => ({
                            ...prev,
                            [kind]: null,
                          }));
                        }}
                        disabled={isGenerating || run.status !== "completed"}
                        className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <option value="">
                          {t("jobsHub.drawerOutreachAuto")}
                        </option>
                        <option value="en">{t("common.lang.en")} (EN)</option>
                        <option value="pt">{t("common.lang.pt")}</option>
                        <option value="es">{t("common.lang.es")} (ES)</option>
                      </select>
                      <button
                        type="button"
                        disabled={isGenerating || run.status !== "completed"}
                        onClick={() => void handleGenerateOutreach(kind)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isGenerating && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        <span>
                          {isGenerating
                            ? t("delivery.generating")
                            : draft
                              ? t("delivery.regenerate")
                              : t("delivery.generate")}
                        </span>
                      </button>
                    </div>
                  </div>

                  {errorState && (
                    <div
                      role="alert"
                      className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3.5 py-2.5 text-xs"
                      style={{
                        backgroundColor: "var(--status-danger-soft)",
                        borderColor: "var(--status-danger)",
                        color: "var(--status-danger)",
                      }}
                    >
                      <span>{errorState.message}</span>
                      {(errorState.status === 423 ||
                        errorState.status === 503) && (
                        <Link
                          href="/settings"
                          className="font-semibold underline"
                        >
                          {t("common.openLlmVault")}
                        </Link>
                      )}
                    </div>
                  )}

                  {draft || draftText ? (
                    <div className="mt-4 flex flex-1 flex-col space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          {draft && (
                            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 font-medium text-[var(--text-primary)]">
                              {getLanguageLabel(draft.language)}
                            </span>
                          )}
                          {draft?.llm_meta?.provider && (
                            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[var(--text-muted)]">
                              {draft.llm_meta.provider}
                              {draft.llm_meta.model
                                ? ` / ${draft.llm_meta.model}`
                                : ""}
                            </span>
                          )}
                        </div>
                        {generatedTimestamp && (
                          <code className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                            {generatedTimestamp}
                          </code>
                        )}
                      </div>

                      <textarea
                        rows={kind === "cover_letter" ? 14 : 7}
                        value={draftText}
                        onChange={(e) =>
                          setOutreachDraftTexts((prev) => ({
                            ...prev,
                            [kind]: e.target.value,
                          }))
                        }
                        aria-label={title}
                        className="w-full flex-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs leading-relaxed text-[var(--text-primary)]"
                      />

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            void copyToClipboard(draftText, () => {
                              setCopiedOutreach((prev) => ({
                                ...prev,
                                [kind]: true,
                              }));
                              window.setTimeout(() => {
                                setCopiedOutreach((prev) => ({
                                  ...prev,
                                  [kind]: false,
                                }));
                              }, 2000);
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
                        >
                          {isCopied ? (
                            <Check
                              className="h-3.5 w-3.5"
                              style={{ color: "var(--status-success)" }}
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {isCopied ? t("common.copied") : t("common.copy")}
                          </span>
                        </button>
                        {kind === "cover_letter" && (
                          <a
                            href={`/api/backend/api/v1/tailor/runs/${encodeURIComponent(run.id)}/outreach/cover_letter/download?fmt=pdf`}
                            download
                            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-soft-text)] transition-opacity hover:opacity-90"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t("common.downloadPdf")}</span>
                          </a>
                        )}
                        <a
                          href={`/api/backend/api/v1/tailor/runs/${encodeURIComponent(run.id)}/outreach/${kind}/download?fmt=txt`}
                          download
                          className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("delivery.downloadTxt")}</span>
                        </a>
                        <a
                          href={`/api/backend/api/v1/tailor/runs/${encodeURIComponent(run.id)}/outreach/${kind}/download?fmt=md`}
                          download
                          className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("delivery.downloadMdShort")}</span>
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-1 items-center justify-center rounded-[var(--radius-sm)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6 text-center text-xs text-[var(--text-muted)]">
                      {t("delivery.outreachEmptyHint", {
                        kind: title.toLowerCase(),
                      })}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}
