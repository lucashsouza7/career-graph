"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  Archive,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Kanban,
  Layers,
  Loader2,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import { formatLocalTimestamp } from "@/lib/format";
import { type TranslationKey, useI18n } from "@/lib/i18n";
import {
  type DefaultCvLanguageMode,
  type DefaultTailoringLevel,
  usePreferences,
} from "@/lib/preferences";
import { useToast } from "@/lib/toast";

// ---------------------------------------------------------------------------
// Types (synced 1:1 with backend/app/api/{jobs,tracker,batches,tailor}.py)
// ---------------------------------------------------------------------------

type ApplicationStatus =
  | "generated"
  | "applied"
  | "interview"
  | "approved"
  | "rejected";

type PipelineStage = "queue" | ApplicationStatus;
type ViewMode = "board" | "table";
type AddJobTab = "jobs" | "extension";
type HitlType = "manual_paste" | "novel_question" | "rag_conflict";
type SseState = "idle" | "connecting" | "connected" | "reconnecting" | "closed";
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

interface TextDiffHunk {
  op: "equal" | "insert" | "delete" | "replace";
  base_lines: string[];
  tailored_lines: string[];
}

interface DeliveryExplainableDiff {
  base_cv_available: boolean;
  base_cv_filename: string | null;
  changes_explained: ExplainedChange[];
  skills_diff: {
    added_or_highlighted: string[];
    retained: string[];
    missing_from_cv: string[];
  };
  text_diff_hunks: TextDiffHunk[];
  stats: {
    base_word_count: number;
    tailored_word_count: number;
    keywords_matched_count: number;
    missing_gaps_count: number;
  };
}

interface OutreachDraft {
  text: string;
  language: string;
  generated_at: string;
  llm_meta?: AgentExecutionMeta;
}

interface DeliveryPayload {
  run: DeliveryRun;
  job: DeliveryJob;
  scorecard: DeliveryScorecard;
  explainable_diff: DeliveryExplainableDiff;
  outreach: {
    cover_letter: OutreachDraft | null;
    recruiter_message: OutreachDraft | null;
  };
}

interface OutreachGenerationResponse {
  run_id: string;
  kind: OutreachKind;
  language: string;
  text: string;
  generated_at: string;
  llm_meta?: AgentExecutionMeta;
}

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

interface JobPostingDetail extends JobPostingSummary {
  ats_rules: AtsRules;
  description_text: string | null;
  language_override_reason: string | null;
  updated_at: string;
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
  counts: Record<ApplicationStatus, number>;
  available_ats_platforms: string[];
  items: TrackerItem[];
}

interface BatchJobSummary {
  id: string;
  title: string | null;
  company: string | null;
  ats_platform: string;
}

interface BatchItemDetail {
  id: string;
  position: number;
  input_url: string | null;
  job_posting_id: string | null;
  tailor_run_id: string | null;
  status: string;
  stage_label: string;
  progress_pct: number;
  hitl_type: HitlType | null;
  hitl_payload: Record<string, unknown> | null;
  error_message: string | null;
  job?: BatchJobSummary | null;
  job_posting?: BatchJobSummary | null;
}

interface BatchSummary {
  id: string;
  status: string;
  tailoring_level: string;
  target_language_override: string | null;
  total_items: number;
  completed_items: number;
  failed_items: number;
  skipped_items: number;
  progress_pct?: number;
  created_at: string;
  completed_at: string | null;
}

interface BatchDetail extends BatchSummary {
  items: BatchItemDetail[];
}

interface UnifiedJob {
  jobId: string;
  title: string | null;
  company: string | null;
  location: string | null;
  sourceUrl: string | null;
  atsPlatform: string;
  targetLanguage: string;
  stage: PipelineStage;
  jobStatus: string;
  updatedAt: string;
  job: JobPostingSummary | null;
  tracker: TrackerItem | null;
}

// ---------------------------------------------------------------------------
// Constants & Helpers
// ---------------------------------------------------------------------------

const VIEW_MODE_STORAGE_KEY = "careergraph.jobsHub.viewMode";
const STAGE_ORDER_STORAGE_KEY = "careergraph.jobs.stageOrder.v1";
const MIN_MANUAL_TEXT_CHARS = 40;
const MAX_BATCH_URLS = 100;
const MAX_BATCH_TAILOR_ITEMS = 25;

function createEmptyStageOrder(): Record<PipelineStage, string[]> {
  return {
    queue: [],
    generated: [],
    applied: [],
    interview: [],
    approved: [],
    rejected: [],
  };
}

const PIPELINE_STAGES: ReadonlyArray<PipelineStage> = [
  "queue",
  "generated",
  "applied",
  "interview",
  "approved",
  "rejected",
];

const APPLICATION_STAGES: ReadonlyArray<ApplicationStatus> = [
  "generated",
  "applied",
  "interview",
  "approved",
  "rejected",
];

const STAGE_LABEL_KEYS: Record<PipelineStage, TranslationKey> = {
  queue: "jobsHub.stage.queue",
  generated: "jobsHub.stage.generated",
  applied: "jobsHub.stage.applied",
  interview: "jobsHub.stage.interview",
  approved: "jobsHub.stage.approved",
  rejected: "jobsHub.stage.rejected",
};

const STAGE_DOT_COLOR: Record<PipelineStage, string> = {
  queue: "var(--text-muted)",
  generated: "var(--accent-primary)",
  applied: "var(--status-info)",
  interview: "var(--status-warning)",
  approved: "var(--status-success)",
  rejected: "var(--status-danger)",
};

const ACTIVE_BATCH_STATUSES = new Set([
  "queued",
  "running",
  "waiting_hitl",
  "ingesting",
  "analyzing",
  "writing",
  "evaluating",
  "auditing",
]);

const TERMINAL_BATCH_STATUSES = new Set([
  "completed",
  "completed_with_errors",
  "cancelled",
  "failed",
]);

interface HitlQuestion {
  id: string;
  skill: string;
  skill_pt: string;
  question: string;
  question_pt: string;
  rationale: string;
  rationale_pt: string;
}

const ITEM_STATUS_KEYS: Record<string, TranslationKey> = {
  queued: "jobsHub.itemStatus.queued",
  running: "jobsHub.itemStatus.running",
  ingesting: "jobsHub.itemStatus.ingesting",
  analyzing: "jobsHub.itemStatus.analyzing",
  writing: "jobsHub.itemStatus.writing",
  evaluating: "jobsHub.itemStatus.evaluating",
  auditing: "jobsHub.itemStatus.auditing",
  waiting_hitl: "jobsHub.itemStatus.waiting_hitl",
  completed: "jobsHub.itemStatus.completed",
  failed: "jobsHub.itemStatus.failed",
  skipped: "jobsHub.itemStatus.skipped",
  cancelled: "jobsHub.itemStatus.cancelled",
};

const TERMINAL_ITEM_STATUSES = new Set([
  "completed",
  "skipped",
  "failed",
  "cancelled",
]);

const PROCESSING_ITEM_STATUSES = new Set([
  "running",
  "ingesting",
  "analyzing",
  "writing",
  "evaluating",
  "auditing",
  "waiting_hitl",
]);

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

const ATS_NOTES_KEYS: Record<string, TranslationKey> = {
  gupy: "jobsHub.atsNotes.gupy",
  workday: "jobsHub.atsNotes.workday",
  greenhouse: "jobsHub.atsNotes.greenhouse",
  lever: "jobsHub.atsNotes.lever",
  ashby: "jobsHub.atsNotes.ashby",
  linkedin: "jobsHub.atsNotes.linkedin",
  smartrecruiters: "jobsHub.atsNotes.smartrecruiters",
  bamboohr: "jobsHub.atsNotes.bamboohr",
  icims: "jobsHub.atsNotes.icims",
  indeed: "jobsHub.atsNotes.indeed",
  glassdoor: "jobsHub.atsNotes.glassdoor",
  generic: "jobsHub.atsNotes.generic",
};

interface BulkIngestResponse {
  added: Array<{ id: string }>;
  duplicates: Array<{
    url: string;
    existing_job_id: string | null;
    title?: string | null;
    company?: string | null;
  }>;
  failed: Array<{ url: string; reason: string }>;
}

function mapPrefLanguageToBatchOverride(
  mode: DefaultCvLanguageMode,
): "" | "en" | "pt" | "es" {
  if (mode === "en") return "en";
  if (mode === "pt-BR") return "pt";
  return "";
}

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
      if (
        typeof detailRecord.message === "string" &&
        detailRecord.message.trim()
      ) {
        return detailRecord.message;
      }
    }
  }
  return fallback;
}

async function apiJson<T>(
  path: string,
  options?: RequestInit,
): Promise<{
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  raw?: unknown;
}> {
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
        error: extractErrorMessage(payload, `HTTP ${response.status}`),
        raw: payload,
      };
    }
    return {
      ok: true,
      status: response.status,
      data: payload as T,
      error: null,
      raw: payload,
    };
  } catch {
    return { ok: false, status: 0, data: null, error: null };
  }
}

function readInstalledExtensionVersion(): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const raw = document.documentElement.dataset.careergraphExtensionVersion;
  if (!raw || !raw.trim()) {
    return null;
  }
  return raw.trim().replace(/^v/i, "");
}

function isBatchDetail(value: unknown): value is BatchDetail {
  return Boolean(
    value &&
      typeof value === "object" &&
      "id" in value &&
      Array.isArray((value as BatchDetail).items),
  );
}

function isBatchItemDetail(value: unknown): value is BatchItemDetail {
  return Boolean(
    value &&
      typeof value === "object" &&
      "id" in value &&
      "position" in value &&
      "status" in value,
  );
}

function mergeBatchItem(
  prev: BatchDetail | null,
  incoming: BatchItemDetail,
): BatchDetail | null {
  if (!prev) return prev;
  const idx = prev.items.findIndex((item) => item.id === incoming.id);
  const nextItems =
    idx >= 0
      ? prev.items.map((item, i) =>
          i === idx ? { ...item, ...incoming } : item,
        )
      : [...prev.items, incoming].sort((a, b) => a.position - b.position);

  return {
    ...prev,
    completed_items: nextItems.filter((i) => i.status === "completed").length,
    failed_items: nextItems.filter((i) => i.status === "failed").length,
    skipped_items: nextItems.filter((i) => i.status === "skipped").length,
    items: nextItems,
  };
}

function getBatchItemStatusStyle(status: string): {
  backgroundColor: string;
  color: string;
} {
  if (status === "completed") {
    return {
      backgroundColor: "var(--status-success-soft)",
      color: "var(--status-success)",
    };
  }
  if (status === "skipped" || status === "waiting_hitl") {
    return {
      backgroundColor: "var(--status-warning-soft)",
      color: "var(--status-warning)",
    };
  }
  if (status === "failed" || status === "cancelled") {
    return {
      backgroundColor: "var(--status-danger-soft)",
      color: "var(--status-danger)",
    };
  }
  return {
    backgroundColor: "var(--accent-soft)",
    color: "var(--accent-primary)",
  };
}

function normalizeDraftNewlines(text: string | null | undefined): string {
  if (!text) return "";
  return text.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n");
}

function readPayloadString(
  record: Record<string, unknown>,
  ...keys: string[]
): string {
  for (const key of keys) {
    const val = record[key];
    if (typeof val === "string" && val.trim()) {
      return val.trim();
    }
  }
  return "";
}

// ---------------------------------------------------------------------------
// Inline v5-Themed HITL Card (for Active Batch Strip)
// ---------------------------------------------------------------------------

function InlineHitlCard({
  item,
  busy,
  onManualPaste,
  onAnswers,
  onConflicts,
  onSkip,
}: {
  item: BatchItemDetail;
  busy: boolean;
  onManualPaste: (
    itemId: string,
    body: {
      raw_text: string;
      title: string | null;
      company: string | null;
      location: string | null;
    },
  ) => Promise<void>;
  onAnswers: (
    itemId: string,
    body: {
      answers: Array<{ question_id: string; answer: string; skipped: boolean }>;
    },
  ) => Promise<void>;
  onConflicts: (
    itemId: string,
    body: {
      resolutions: Array<{
        conflict_id: string;
        resolution: "keep_old" | "replace" | "keep_both";
        context_note: string | null;
      }>;
    },
  ) => Promise<void>;
  onSkip: (itemId: string) => Promise<void>;
}) {
  const { t, locale } = useI18n();
  const safePayload = useMemo(() => item.hitl_payload ?? {}, [item.hitl_payload]);

  const [rawText, setRawText] = useState("");
  const [title, setTitle] = useState(() =>
    readPayloadString(safePayload, "title"),
  );
  const [company, setCompany] = useState(() =>
    readPayloadString(safePayload, "company"),
  );
  const [answersById, setAnswersById] = useState<Record<string, string>>({});
  const [resolutionsById, setResolutionsById] = useState<
    Record<string, "keep_old" | "replace" | "keep_both">
  >({});

  const questions = useMemo<HitlQuestion[]>(() => {
    if (!Array.isArray(safePayload.questions)) return [];
    return safePayload.questions
      .filter((e): e is Record<string, unknown> =>
        Boolean(e && typeof e === "object"),
      )
      .map((entry, idx) => ({
        id: readPayloadString(entry, "id", "question_id") || `q${idx + 1}`,
        skill: readPayloadString(entry, "skill"),
        skill_pt: readPayloadString(entry, "skill_pt"),
        question: readPayloadString(entry, "question"),
        question_pt: readPayloadString(entry, "question_pt"),
        rationale: readPayloadString(entry, "rationale"),
        rationale_pt: readPayloadString(entry, "rationale_pt"),
      }));
  }, [safePayload]);

  const conflicts = useMemo(() => {
    if (!Array.isArray(safePayload.conflicts)) return [];
    return safePayload.conflicts
      .filter((e): e is Record<string, unknown> =>
        Boolean(e && typeof e === "object"),
      )
      .map((entry, idx) => ({
        id: readPayloadString(entry, "id", "conflict_id") || `c${idx + 1}`,
        existingFact: readPayloadString(
          entry,
          "existing_fact_text",
          "existing_fact",
        ),
        newFact: readPayloadString(entry, "new_fact_text", "new_fact"),
      }));
  }, [safePayload]);

  if (!item.hitl_type) return null;

  return (
    <div
      className="mt-3 rounded-[var(--radius-md)] border p-4"
      style={{
        backgroundColor: "var(--status-warning-soft)",
        borderColor: "var(--status-warning)",
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            style={{ color: "var(--status-warning)" }}
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div>
            <p
              className="text-sm font-semibold"
              style={{ color: "var(--status-warning)" }}
            >
              {item.hitl_type === "manual_paste"
                ? t("jobsHub.hitlManualTitle")
                : item.hitl_type === "novel_question"
                  ? t("jobsHub.hitlQuestionTitle")
                  : t("jobsHub.hitlConflictTitle")}
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-primary)]">
              {item.hitl_type === "manual_paste"
                ? t("jobsHub.hitlManualBody")
                : item.hitl_type === "novel_question"
                  ? t("jobsHub.hitlQuestionBody")
                  : t("jobsHub.hitlConflictBody")}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (item.hitl_type === "novel_question") {
              void onAnswers(item.id, {
                answers: questions.map((q) => ({
                  question_id: q.id,
                  answer: "",
                  skipped: true,
                })),
              });
            } else {
              void onSkip(item.id);
            }
          }}
          className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)] disabled:opacity-50"
        >
          {item.hitl_type === "novel_question"
            ? t("jobsHub.hitlSkipQuestions")
            : t("jobsHub.batchSkipItem")}
        </button>
      </div>

      {item.hitl_type === "manual_paste" && (
        <form
          className="mt-3 space-y-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (rawText.trim().length < MIN_MANUAL_TEXT_CHARS) return;
            void onManualPaste(item.id, {
              raw_text: rawText.trim(),
              title: title.trim() || null,
              company: company.trim() || null,
              location: null,
            });
          }}
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("jobsHub.fieldTitle")}
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
            />
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder={t("jobsHub.fieldCompany")}
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
            />
          </div>
          <textarea
            rows={4}
            required
            minLength={MIN_MANUAL_TEXT_CHARS}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={t("jobsHub.descPlaceholder")}
            className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5 text-xs text-[var(--text-primary)]"
          />
          <button
            type="submit"
            disabled={busy || rawText.trim().length < MIN_MANUAL_TEXT_CHARS}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{t("jobsHub.hitlManualSubmit")}</span>
          </button>
        </form>
      )}

      {item.hitl_type === "novel_question" && (
        <form
          className="mt-3 space-y-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            const answers = questions.map((q) => {
              const val = (answersById[q.id] ?? "").trim();
              return {
                question_id: q.id,
                answer: val,
                skipped: val.length === 0,
              };
            });
            if (answers.length === 0) return;
            void onAnswers(item.id, { answers });
          }}
        >
          {questions.map((q) => {
            const displaySkill =
              locale === "pt-BR" ? q.skill_pt || q.skill : q.skill;
            const displayQuestion =
              locale === "pt-BR" ? q.question_pt || q.question : q.question;
            const displayRationale =
              locale === "pt-BR" ? q.rationale_pt || q.rationale : q.rationale;
            return (
              <div
                key={q.id}
                className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
              >
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {displaySkill ? `${displaySkill}: ` : ""}
                  {displayQuestion}
                </p>
                {displayRationale && (
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    {displayRationale}
                  </p>
                )}
                <textarea
                  rows={2}
                  value={answersById[q.id] ?? ""}
                  onChange={(e) =>
                    setAnswersById((prev) => ({
                      ...prev,
                      [q.id]: e.target.value,
                    }))
                  }
                  placeholder={t("jobsHub.hitlAnswerPlaceholder")}
                  className="mt-2 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 text-xs text-[var(--text-primary)]"
                />
              </div>
            );
          })}
          <button
            type="submit"
            disabled={busy || questions.length === 0}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{t("jobsHub.hitlAnswerSubmit")}</span>
          </button>
        </form>
      )}

      {item.hitl_type === "rag_conflict" && (
        <form
          className="mt-3 space-y-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            const resolutions = conflicts.map((c) => ({
              conflict_id: c.id,
              resolution: resolutionsById[c.id] ?? "keep_both",
              context_note: null,
            }));
            if (resolutions.length === 0) return;
            void onConflicts(item.id, { resolutions });
          }}
        >
          {conflicts.map((c) => {
            const chosen = resolutionsById[c.id] ?? "keep_both";
            return (
              <div
                key={c.id}
                className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <span className="font-semibold text-[var(--text-muted)]">
                      {t("jobsHub.hitlExistingFact")}:
                    </span>
                    <p className="mt-0.5 text-[var(--text-primary)]">
                      {c.existingFact}
                    </p>
                  </div>
                  <div>
                    <span className="font-semibold text-[var(--text-muted)]">
                      {t("jobsHub.hitlNewFact")}:
                    </span>
                    <p className="mt-0.5 text-[var(--text-primary)]">
                      {c.newFact}
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {(
                    [
                      ["keep_old", "jobsHub.hitlKeepOld"],
                      ["replace", "jobsHub.hitlReplace"],
                      ["keep_both", "jobsHub.hitlKeepBoth"],
                    ] as const
                  ).map(([val, labelKey]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() =>
                        setResolutionsById((prev) => ({ ...prev, [c.id]: val }))
                      }
                      className={`rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs font-medium transition-colors ${
                        chosen === val
                          ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {t(labelKey)}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          <button
            type="submit"
            disabled={busy || conflicts.length === 0}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>{t("jobsHub.hitlResolveSubmit")}</span>
          </button>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Unified JobsHub Component
// ---------------------------------------------------------------------------

export function JobsHub() {
  const { t } = useI18n();
  const { notify } = useToast();
  const { defaultTailoringLevel, defaultCvLanguageMode } = usePreferences();
  const searchParams = useSearchParams();
  const queryJobId = searchParams.get("jobId");
  const queryRunId = searchParams.get("runId");

  // Core unified data
  const [jobs, setJobs] = useState<JobPostingSummary[]>([]);
  const [trackerItems, setTrackerItems] = useState<TrackerItem[]>([]);
  const [recentBatches, setRecentBatches] = useState<BatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // View & Filters
  const [viewMode, setViewMode] = useState<ViewMode>("board");
  const [searchQuery, setSearchQuery] = useState("");
  const [atsFilter, setAtsFilter] = useState("");
  const [stageFilter, setStageFilter] = useState<"all" | PipelineStage>("all");

  // Bulk selection (queued ingested jobs + all post-CV stages)
  const [selectedQueueIds, setSelectedQueueIds] = useState<string[]>([]);
  const [selectedPostCvRunIds, setSelectedPostCvRunIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkZipBusy, setBulkZipBusy] = useState(false);
  const [bulkDeleteBusy, setBulkDeleteBusy] = useState(false);

  // Per-stage custom priority ordering (persisted in localStorage)
  const [stageOrder, setStageOrder] = useState<Record<PipelineStage, string[]>>(
    createEmptyStageOrder,
  );

  // Per-item busy states & board/table drag-and-drop
  const [tailoringJobIds, setTailoringJobIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [updatingRunId, setUpdatingRunId] = useState<string | null>(null);
  const [deletingJobId, setDeletingJobId] = useState<string | null>(null);
  const [draggingItem, setDraggingItem] = useState<{
    jobId: string;
    stage: PipelineStage;
    runId: string | null;
  } | null>(null);
  const [dragOverStage, setDragOverStage] = useState<ApplicationStatus | null>(
    null,
  );
  const [dragOverItem, setDragOverItem] = useState<{
    jobId: string;
    stage: PipelineStage;
  } | null>(null);

  // Add Job Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addTab, setAddTab] = useState<AddJobTab>("jobs");

  // Jobs tab inside Add Job Modal (1-100 URLs)
  const [batchUrlsText, setBatchUrlsText] = useState("");
  const [batchCreateBusy, setBatchCreateBusy] = useState(false);

  // Extension detection
  const [extensionVersion, setExtensionVersion] = useState<string | null>(null);

  // Recent Batches Modal
  const [batchesModalOpen, setBatchesModalOpen] = useState(false);
  const [clearingBatches, setClearingBatches] = useState(false);

  // Table view collapsible section overrides (true = expanded, false = collapsed)
  const [tableSectionOverrides, setTableSectionOverrides] = useState<
    Partial<Record<PipelineStage, boolean>>
  >({});

  // Track batch item IDs whose novel questions were skipped so completion badge is accurate
  const [skippedQuestionItemIds, setSkippedQuestionItemIds] = useState<
    Set<string>
  >(() => new Set());

  // Active Batch Strip + SSE
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [activeBatch, setActiveBatch] = useState<BatchDetail | null>(null);
  const [sseState, setSseState] = useState<SseState>("idle");
  const [batchItemsExpanded, setBatchItemsExpanded] = useState(false);
  const [cancellingBatch, setCancellingBatch] = useState(false);
  const [hitlBusy, setHitlBusy] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastBatchSnapshotRef = useRef<{
    id: string;
    completed: number;
    status: string;
  } | null>(null);

  // Right Slide-Over Job Inspector Drawer
  const [drawerJobId, setDrawerJobId] = useState<string | null>(null);
  const [drawerJobDetail, setDrawerJobDetail] =
    useState<JobPostingDetail | null>(null);
  const [drawerDelivery, setDrawerDelivery] = useState<DeliveryPayload | null>(
    null,
  );
  const [drawerDeliveryLoading, setDrawerDeliveryLoading] = useState(false);
  const [drawerDeliveryError, setDrawerDeliveryError] = useState<string | null>(
    null,
  );
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerTailorLevel, setDrawerTailorLevel] =
    useState<DefaultTailoringLevel>(defaultTailoringLevel);
  const [drawerNotes, setDrawerNotes] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [drawerManualText, setDrawerManualText] = useState("");
  const [drawerManualTitle, setDrawerManualTitle] = useState("");
  const [drawerManualCompany, setDrawerManualCompany] = useState("");
  const [drawerManualBusy, setDrawerManualBusy] = useState(false);

  // Outreach state inside Job Inspector Drawer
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
  const [generatingOutreach, setGeneratingOutreach] = useState<
    Record<OutreachKind, boolean>
  >({
    cover_letter: false,
    recruiter_message: false,
  });
  const [outreachErrors, setOutreachErrors] = useState<
    Record<OutreachKind, { message: string; status: number } | null>
  >({
    cover_letter: null,
    recruiter_message: null,
  });
  const [copiedOutreach, setCopiedOutreach] = useState<
    Record<OutreachKind, boolean>
  >({
    cover_letter: false,
    recruiter_message: false,
  });

  // Sync defaults from user preferences
  useEffect(() => {
    setDrawerTailorLevel(defaultTailoringLevel);
  }, [defaultTailoringLevel]);

  // Restore persisted view mode & per-stage custom priority order
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (saved === "board" || saved === "table") {
        setViewMode(saved);
      }
      const rawOrder = window.localStorage.getItem(STAGE_ORDER_STORAGE_KEY);
      if (rawOrder) {
        const parsed = JSON.parse(rawOrder) as Partial<
          Record<PipelineStage, unknown>
        >;
        if (parsed && typeof parsed === "object") {
          const restored = createEmptyStageOrder();
          for (const st of PIPELINE_STAGES) {
            const arr = parsed[st];
            if (Array.isArray(arr)) {
              restored[st] = arr.filter(
                (id): id is string => typeof id === "string" && id.length > 0,
              );
            }
          }
          setStageOrder(restored);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const persistStageOrder = useCallback(
    (nextOrder: Record<PipelineStage, string[]>) => {
      setStageOrder(nextOrder);
      try {
        window.localStorage.setItem(
          STAGE_ORDER_STORAGE_KEY,
          JSON.stringify(nextOrder),
        );
      } catch {
        // Ignore storage errors
      }
    },
    [],
  );

  const handleSetViewMode = useCallback((mode: ViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Detect browser extension
  useEffect(() => {
    setExtensionVersion(readInstalledExtensionVersion());
    function onExtReady(event: Event) {
      const custom = event as CustomEvent<{ version?: string }>;
      const detected =
        custom.detail?.version?.trim().replace(/^v/i, "") ||
        readInstalledExtensionVersion();
      if (detected) {
        setExtensionVersion(detected);
      }
    }
    window.addEventListener("careergraph:extension-ready", onExtReady);
    document.addEventListener("careergraph:extension-ready", onExtReady);
    return () => {
      window.removeEventListener("careergraph:extension-ready", onExtReady);
      document.removeEventListener("careergraph:extension-ready", onExtReady);
    };
  }, []);

  // Close modals/drawer on Escape
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (addModalOpen) {
        setAddModalOpen(false);
      } else if (batchesModalOpen) {
        setBatchesModalOpen(false);
      } else if (drawerJobId) {
        setDrawerJobId(null);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [addModalOpen, batchesModalOpen, drawerJobId]);

  const getAtsLabel = useCallback(
    (platform: string | null | undefined): string => {
      if (!platform || platform.toLowerCase() === "generic") {
        return t("common.ats.generic");
      }
      return ATS_LABELS[platform.toLowerCase()] ?? platform;
    },
    [t],
  );

  // Parallel load: jobs + tracker + batches
  const loadWorkspace = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setLoadError(null);

    const [jobsRes, trackerRes, batchesRes] = await Promise.all([
      apiJson<{ jobs: JobPostingSummary[] }>("api/v1/jobs?limit=100"),
      apiJson<TrackerListResponse>("api/v1/tracker?limit=200"),
      apiJson<{ batches: BatchSummary[] }>("api/v1/batches?limit=20"),
    ]);

    if (!silent) {
      setLoading(false);
    } else {
      setRefreshing(false);
    }

    if (!jobsRes.ok && !trackerRes.ok) {
      setLoadError(jobsRes.error || trackerRes.error || "unreachable");
      return;
    }

    if (jobsRes.ok && jobsRes.data) {
      setJobs(Array.isArray(jobsRes.data.jobs) ? jobsRes.data.jobs : []);
    }
    if (trackerRes.ok && trackerRes.data) {
      setTrackerItems(
        Array.isArray(trackerRes.data.items) ? trackerRes.data.items : [],
      );
    }
    if (batchesRes.ok && batchesRes.data) {
      const list = Array.isArray(batchesRes.data.batches)
        ? batchesRes.data.batches
        : [];
      setRecentBatches(list);
      setActiveBatchId((current) => {
        if (current) return current;
        const live = list.find((b) => ACTIVE_BATCH_STATUSES.has(b.status));
        return live ? live.id : null;
      });
    }
  }, []);

  useEffect(() => {
    void loadWorkspace(false);
  }, [loadWorkspace]);

  const loadDrawerDelivery = useCallback(async (runId: string) => {
    setDrawerDeliveryLoading(true);
    setDrawerDeliveryError(null);
    const res = await apiJson<DeliveryPayload>(
      `api/v1/tailor/runs/${encodeURIComponent(runId)}/delivery`,
    );
    setDrawerDeliveryLoading(false);
    if (res.ok && res.data) {
      setDrawerDelivery(res.data);
      setOutreachDraftTexts({
        cover_letter: normalizeDraftNewlines(
          res.data.outreach.cover_letter?.text,
        ),
        recruiter_message: normalizeDraftNewlines(
          res.data.outreach.recruiter_message?.text,
        ),
      });
    } else {
      setDrawerDelivery(null);
      setDrawerDeliveryError(res.error || "failed");
    }
  }, []);

  // Open drawer automatically for ?jobId=<id> or ?runId=<id> deep-link
  const openInspector = useCallback(
    async (jobId: string, knownRunId?: string | null) => {
      setDrawerJobId(jobId);
      setDrawerLoading(true);
      setDrawerJobDetail(null);
      setDrawerDelivery(null);
      setDrawerDeliveryError(null);
      setDrawerManualText("");
      setOutreachErrors({ cover_letter: null, recruiter_message: null });
      setCopiedOutreach({ cover_letter: false, recruiter_message: false });
      setOutreachDraftTexts({ cover_letter: "", recruiter_message: "" });

      const resolvedRunId =
        knownRunId ??
        trackerItems.find((tr) => tr.job_id === jobId)?.run_id ??
        null;

      const jobPromise = apiJson<JobPostingDetail>(`api/v1/jobs/${jobId}`);
      if (resolvedRunId) {
        void loadDrawerDelivery(resolvedRunId);
      }

      const res = await jobPromise;
      setDrawerLoading(false);
      if (res.ok && res.data) {
        setDrawerJobDetail(res.data);
        setDrawerManualTitle(res.data.title ?? "");
        setDrawerManualCompany(res.data.company ?? "");
      }
    },
    [loadDrawerDelivery, trackerItems],
  );

  const openInspectorByRunId = useCallback(async (runId: string) => {
    setDrawerLoading(true);
    setDrawerDeliveryLoading(true);
    setDrawerJobDetail(null);
    setDrawerDelivery(null);
    setDrawerDeliveryError(null);
    setDrawerManualText("");
    setOutreachErrors({ cover_letter: null, recruiter_message: null });
    setCopiedOutreach({ cover_letter: false, recruiter_message: false });

    const deliveryRes = await apiJson<DeliveryPayload>(
      `api/v1/tailor/runs/${encodeURIComponent(runId)}/delivery`,
    );
    setDrawerDeliveryLoading(false);

    if (deliveryRes.ok && deliveryRes.data) {
      const delivery = deliveryRes.data;
      setDrawerDelivery(delivery);
      setOutreachDraftTexts({
        cover_letter: normalizeDraftNewlines(
          delivery.outreach.cover_letter?.text,
        ),
        recruiter_message: normalizeDraftNewlines(
          delivery.outreach.recruiter_message?.text,
        ),
      });
      setDrawerJobId(delivery.job.id);

      const jobRes = await apiJson<JobPostingDetail>(
        `api/v1/jobs/${delivery.job.id}`,
      );
      setDrawerLoading(false);
      if (jobRes.ok && jobRes.data) {
        setDrawerJobDetail(jobRes.data);
        setDrawerManualTitle(jobRes.data.title ?? "");
        setDrawerManualCompany(jobRes.data.company ?? "");
      }
    } else {
      setDrawerLoading(false);
      setDrawerDeliveryError(deliveryRes.error || "failed");
    }
  }, []);

  const handledQueryRef = useRef<string | null>(null);
  useEffect(() => {
    const trimmedRunId = queryRunId?.trim();
    const trimmedJobId = queryJobId?.trim();
    const key = trimmedRunId
      ? `run:${trimmedRunId}`
      : trimmedJobId
        ? `job:${trimmedJobId}`
        : null;
    if (!key || handledQueryRef.current === key) {
      return;
    }
    if (trimmedRunId && /^[A-Za-z0-9-]+$/.test(trimmedRunId)) {
      handledQueryRef.current = key;
      void openInspectorByRunId(trimmedRunId);
    } else if (trimmedJobId && /^[A-Za-z0-9-]+$/.test(trimmedJobId)) {
      handledQueryRef.current = key;
      void openInspector(trimmedJobId);
    }
  }, [queryJobId, queryRunId, openInspector, openInspectorByRunId]);

  // Unify jobs + trackerItems into ONE pipeline list
  const unifiedJobs = useMemo<UnifiedJob[]>(() => {
    const latestTrackerByJobId = new Map<string, TrackerItem>();
    for (const item of trackerItems) {
      if (!latestTrackerByJobId.has(item.job_id)) {
        latestTrackerByJobId.set(item.job_id, item);
      }
    }

    const seenJobIds = new Set<string>();
    const list: UnifiedJob[] = [];

    for (const job of jobs) {
      seenJobIds.add(job.id);
      const tracker = latestTrackerByJobId.get(job.id) ?? null;
      const stage: PipelineStage = tracker
        ? tracker.application_status
        : "queue";
      list.push({
        jobId: job.id,
        title: tracker?.job_title ?? job.title,
        company: tracker?.company ?? job.company,
        location: tracker?.location ?? job.location,
        sourceUrl: tracker?.source_url ?? job.resolved_url ?? job.source_url,
        atsPlatform: tracker?.ats_platform ?? job.ats_platform ?? "generic",
        targetLanguage:
          tracker?.target_language ?? job.target_cv_language ?? "en",
        stage,
        jobStatus: job.status,
        updatedAt:
          tracker?.status_updated_at ??
          tracker?.completed_at ??
          job.updated_at ??
          job.created_at,
        job,
        tracker,
      });
    }

    // Include any tracked jobs outside the top-100 jobs window
    for (const item of trackerItems) {
      if (seenJobIds.has(item.job_id)) continue;
      seenJobIds.add(item.job_id);
      list.push({
        jobId: item.job_id,
        title: item.job_title,
        company: item.company,
        location: item.location,
        sourceUrl: item.source_url,
        atsPlatform: item.ats_platform ?? "generic",
        targetLanguage: item.target_language ?? "en",
        stage: item.application_status,
        jobStatus: "ingested",
        updatedAt:
          item.status_updated_at ?? item.completed_at ?? item.created_at,
        job: null,
        tracker: item,
      });
    }

    list.sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
    return list;
  }, [jobs, trackerItems]);

  // Sync drawer notes when drawerJobId or unifiedJobs changes
  const selectedUnified = useMemo(
    () => unifiedJobs.find((u) => u.jobId === drawerJobId) ?? null,
    [unifiedJobs, drawerJobId],
  );

  // Prune selectedPostCvRunIds when trackerItems change
  useEffect(() => {
    const validRunIds = new Set(trackerItems.map((tr) => tr.run_id));
    setSelectedPostCvRunIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validRunIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [trackerItems]);

  // Derive complete unique job_ids across ALL 6 stages (Queue + any post-CV stage)
  const selectedAllJobIds = useMemo(() => {
    const ids = new Set<string>(selectedQueueIds);
    if (selectedPostCvRunIds.size > 0) {
      for (const tr of trackerItems) {
        if (selectedPostCvRunIds.has(tr.run_id) && tr.job_id) {
          ids.add(tr.job_id);
        }
      }
    }
    return Array.from(ids);
  }, [selectedQueueIds, selectedPostCvRunIds, trackerItems]);

  // If drawer opened via ?jobId before trackerItems loaded, auto-fetch delivery once runId appears
  useEffect(() => {
    const runId = selectedUnified?.tracker?.run_id;
    if (
      drawerJobId &&
      runId &&
      !drawerDeliveryLoading &&
      drawerDelivery?.run.id !== runId &&
      !drawerDeliveryError
    ) {
      void loadDrawerDelivery(runId);
    }
  }, [
    drawerJobId,
    selectedUnified?.tracker?.run_id,
    drawerDeliveryLoading,
    drawerDelivery?.run.id,
    drawerDeliveryError,
    loadDrawerDelivery,
  ]);

  useEffect(() => {
    setDrawerNotes(selectedUnified?.tracker?.tracker_notes ?? "");
  }, [selectedUnified?.tracker?.run_id, selectedUnified?.tracker?.tracker_notes]);

  // Available ATS options
  const availableAts = useMemo(() => {
    const set = new Set<string>();
    for (const item of unifiedJobs) {
      if (item.atsPlatform) set.add(item.atsPlatform.toLowerCase());
    }
    return Array.from(set).sort();
  }, [unifiedJobs]);

  // Search + ATS filtered items (used for stage counts)
  const searchAndAtsFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedJobs.filter((item) => {
      if (atsFilter && item.atsPlatform.toLowerCase() !== atsFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          item.title ?? "",
          item.company ?? "",
          item.location ?? "",
          item.tracker?.tracker_notes ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [unifiedJobs, atsFilter, searchQuery]);

  // Stage counts
  const stageCounts = useMemo(() => {
    const counts: Record<PipelineStage, number> = {
      queue: 0,
      generated: 0,
      applied: 0,
      interview: 0,
      approved: 0,
      rejected: 0,
    };
    for (const item of searchAndAtsFiltered) {
      counts[item.stage] += 1;
    }
    return counts;
  }, [searchAndAtsFiltered]);

  // Final visible items
  const visibleJobs = useMemo(() => {
    if (stageFilter === "all") return searchAndAtsFiltered;
    return searchAndAtsFiltered.filter((item) => item.stage === stageFilter);
  }, [searchAndAtsFiltered, stageFilter]);

  const visibleColumns = useMemo(
    () => (stageFilter === "all" ? PIPELINE_STAGES : [stageFilter]),
    [stageFilter],
  );

  // Sort items within each stage according to saved custom priority order
  const sortItemsForStage = useCallback(
    (stage: PipelineStage, items: UnifiedJob[]): UnifiedJob[] => {
      const saved = stageOrder[stage];
      if (!saved || saved.length === 0) {
        return items;
      }
      const indexMap = new Map<string, number>(
        saved.map((id, idx) => [id, idx]),
      );
      return [...items].sort((a, b) => {
        const idxA = indexMap.get(a.jobId);
        const idxB = indexMap.get(b.jobId);
        if (idxA !== undefined && idxB !== undefined) {
          return idxA - idxB;
        }
        if (idxA !== undefined) return -1;
        if (idxB !== undefined) return 1;
        return 0;
      });
    },
    [stageOrder],
  );

  const stageItemsByStage = useMemo(() => {
    const grouped: Record<PipelineStage, UnifiedJob[]> = {
      queue: [],
      generated: [],
      applied: [],
      interview: [],
      approved: [],
      rejected: [],
    };
    for (const item of visibleJobs) {
      grouped[item.stage].push(item);
    }
    for (const st of PIPELINE_STAGES) {
      grouped[st] = sortItemsForStage(st, grouped[st]);
    }
    return grouped;
  }, [visibleJobs, sortItemsForStage]);

  const handleMoveStageItem = useCallback(
    (stage: PipelineStage, jobId: string, direction: -1 | 1) => {
      const visibleIds = stageItemsByStage[stage].map((item) => item.jobId);
      const visibleIdx = visibleIds.indexOf(jobId);
      const neighborVisibleIdx = visibleIdx + direction;
      if (
        visibleIdx < 0 ||
        neighborVisibleIdx < 0 ||
        neighborVisibleIdx >= visibleIds.length
      ) {
        return;
      }
      const neighborJobId = visibleIds[neighborVisibleIdx];

      const fullOrderedIds = sortItemsForStage(
        stage,
        unifiedJobs.filter((j) => j.stage === stage),
      ).map((j) => j.jobId);

      const fromIdx = fullOrderedIds.indexOf(jobId);
      const toIdx = fullOrderedIds.indexOf(neighborJobId);
      if (fromIdx < 0 || toIdx < 0) return;

      const nextIds = [...fullOrderedIds];
      [nextIds[fromIdx], nextIds[toIdx]] = [nextIds[toIdx], nextIds[fromIdx]];
      persistStageOrder({
        ...stageOrder,
        [stage]: nextIds,
      });
    },
    [persistStageOrder, sortItemsForStage, stageItemsByStage, stageOrder, unifiedJobs],
  );

  const handleReorderStageItem = useCallback(
    (stage: PipelineStage, sourceJobId: string, targetJobId: string) => {
      if (sourceJobId === targetJobId) return;
      const fullOrderedIds = sortItemsForStage(
        stage,
        unifiedJobs.filter((j) => j.stage === stage),
      ).map((j) => j.jobId);

      const fromIdx = fullOrderedIds.indexOf(sourceJobId);
      const toIdx = fullOrderedIds.indexOf(targetJobId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;

      const nextIds = [...fullOrderedIds];
      const [moved] = nextIds.splice(fromIdx, 1);
      const insertIdx =
        fromIdx === toIdx - 1 ? toIdx : nextIds.indexOf(targetJobId);
      nextIds.splice(insertIdx, 0, moved);

      persistStageOrder({
        ...stageOrder,
        [stage]: nextIds,
      });
    },
    [persistStageOrder, sortItemsForStage, stageOrder, unifiedJobs],
  );

  // -------------------------------------------------------------------------
  // Active Batch SSE + Fallback Polling
  // -------------------------------------------------------------------------

  const loadBatchDetail = useCallback(
    async (batchId: string) => {
      const res = await apiJson<BatchDetail>(`api/v1/batches/${batchId}`);
      if (res.ok && res.data) {
        const next = res.data;
        const prev = lastBatchSnapshotRef.current;
        const hasNewCompletion =
          prev &&
          prev.id === next.id &&
          (next.completed_items > prev.completed ||
            (!TERMINAL_BATCH_STATUSES.has(prev.status) &&
              TERMINAL_BATCH_STATUSES.has(next.status)));
        lastBatchSnapshotRef.current = {
          id: next.id,
          completed: next.completed_items,
          status: next.status,
        };
        setActiveBatch(next);
        if (hasNewCompletion) {
          void loadWorkspace(true);
        }
      }
    },
    [loadWorkspace],
  );

  useEffect(() => {
    if (!activeBatchId) {
      setActiveBatch(null);
      setSseState("idle");
      return;
    }

    let cancelled = false;
    void loadBatchDetail(activeBatchId);

    const stopPolling = () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };

    const startPolling = () => {
      if (pollRef.current) return;
      pollRef.current = setInterval(() => {
        void loadBatchDetail(activeBatchId);
      }, 4000);
    };

    setSseState("connecting");
    const eventSource = new EventSource(
      `/api/backend/api/v1/batches/${activeBatchId}/events`,
    );

    eventSource.onopen = () => {
      if (cancelled) return;
      setSseState("connected");
      stopPolling();
    };

    const parseAndRun = (raw: string, fn: (data: unknown) => void) => {
      if (cancelled || !raw) return;
      try {
        fn(JSON.parse(raw));
      } catch {
        void loadBatchDetail(activeBatchId);
      }
    };

    eventSource.addEventListener("batch.snapshot", (ev) => {
      parseAndRun((ev as MessageEvent).data, (parsed) => {
        const rec = parsed as Record<string, unknown>;
        const detail = isBatchDetail(parsed)
          ? parsed
          : isBatchDetail(rec?.batch)
            ? rec.batch
            : null;
        if (detail) {
          setActiveBatch(detail);
          if (TERMINAL_BATCH_STATUSES.has(detail.status)) {
            setSseState("closed");
            stopPolling();
            eventSource.close();
            void loadWorkspace(true);
          }
        }
      });
    });

    eventSource.addEventListener("batch.updated", (ev) => {
      parseAndRun((ev as MessageEvent).data, (parsed) => {
        const rec = parsed as Record<string, unknown>;
        const b = (
          rec?.batch && typeof rec.batch === "object" ? rec.batch : rec
        ) as Partial<BatchDetail>;
        if (isBatchDetail(b)) {
          setActiveBatch(b);
        } else if (b && typeof b === "object") {
          setActiveBatch((prev) => (prev ? { ...prev, ...b } : prev));
        }
        if (b?.status && TERMINAL_BATCH_STATUSES.has(b.status)) {
          void loadWorkspace(true);
        }
      });
    });

    const handleItemEvent = (ev: Event, forceReloadWorkspace = false) => {
      parseAndRun((ev as MessageEvent).data, (parsed) => {
        const rec = parsed as Record<string, unknown>;
        const item = isBatchItemDetail(parsed)
          ? parsed
          : isBatchItemDetail(rec?.item)
            ? rec.item
            : null;
        if (item) {
          setActiveBatch((prev) => mergeBatchItem(prev, item));
          if (forceReloadWorkspace || item.status === "completed") {
            void loadWorkspace(true);
          }
        } else {
          void loadBatchDetail(activeBatchId);
          if (forceReloadWorkspace) {
            void loadWorkspace(true);
          }
        }
      });
    };

    eventSource.addEventListener("item.updated", (ev) => {
      handleItemEvent(ev, false);
    });

    eventSource.addEventListener("item.completed", (ev) => {
      handleItemEvent(ev, true);
    });

    eventSource.addEventListener("hitl.required", (ev) => {
      parseAndRun((ev as MessageEvent).data, (parsed) => {
        const rec = parsed as Record<string, unknown>;
        const item = isBatchItemDetail(parsed)
          ? parsed
          : isBatchItemDetail(rec?.item)
            ? rec.item
            : null;
        if (item) {
          setActiveBatch((prev) => {
            const merged = mergeBatchItem(prev, item);
            return merged ? { ...merged, status: "waiting_hitl" } : merged;
          });
        } else {
          void loadBatchDetail(activeBatchId);
        }
      });
    });

    eventSource.addEventListener("hitl.resolved", (ev) => {
      parseAndRun((ev as MessageEvent).data, (parsed) => {
        const rec = parsed as Record<string, unknown>;
        const item = isBatchItemDetail(parsed)
          ? parsed
          : isBatchItemDetail(rec?.item)
            ? rec.item
            : null;
        if (item) {
          setActiveBatch((prev) => mergeBatchItem(prev, item));
        } else {
          void loadBatchDetail(activeBatchId);
        }
      });
    });

    const handleBatchTerminal = (ev: Event, notifySuccess: boolean) => {
      parseAndRun((ev as MessageEvent).data, (parsed) => {
        const rec = parsed as Record<string, unknown>;
        const detail = isBatchDetail(parsed)
          ? parsed
          : isBatchDetail(rec?.batch)
            ? rec.batch
            : null;
        if (detail) {
          setActiveBatch(detail);
        } else {
          void loadBatchDetail(activeBatchId);
        }
        setSseState("closed");
        stopPolling();
        eventSource.close();
        if (notifySuccess) {
          notify({ variant: "success", titleKey: "jobsHub.toastBatchCompleted" });
        }
        void loadWorkspace(true);
      });
    };

    eventSource.addEventListener("batch.completed", (ev) => {
      handleBatchTerminal(ev, true);
    });
    eventSource.addEventListener("batch.completed_with_errors", (ev) => {
      handleBatchTerminal(ev, false);
    });
    eventSource.addEventListener("batch.failed", (ev) => {
      handleBatchTerminal(ev, false);
    });
    eventSource.addEventListener("batch.cancelled", (ev) => {
      handleBatchTerminal(ev, false);
    });

    eventSource.onerror = () => {
      if (cancelled) return;
      setSseState((prev) => (prev === "closed" ? "closed" : "reconnecting"));
      startPolling();
    };

    return () => {
      cancelled = true;
      stopPolling();
      eventSource.close();
    };
  }, [activeBatchId, loadBatchDetail, loadWorkspace, notify]);

  // -------------------------------------------------------------------------
  // Actions: Single Tailor, Stage Update, Notes, Delete, Manual Paste, Batch
  // -------------------------------------------------------------------------

  const handleTailorSingle = useCallback(
    async (jobId: string, level: DefaultTailoringLevel) => {
      setTailoringJobIds((prev) => {
        const next = new Set(prev);
        next.add(jobId);
        return next;
      });

      const res = await apiJson<BatchDetail>("api/v1/batches", {
        method: "POST",
        body: JSON.stringify({
          urls: [],
          job_ids: [jobId],
          tailoring_level: level,
          target_language_override:
            mapPrefLanguageToBatchOverride(defaultCvLanguageMode) || null,
          candidate_name: null,
        }),
      });

      setTailoringJobIds((prev) => {
        const next = new Set(prev);
        next.delete(jobId);
        return next;
      });

      if (!res.ok || !res.data) {
        notify({
          variant: "error",
          titleKey: "jobsHub.toastTailorError",
          params: { reason: res.error || t("common.backendUnreachable") },
        });
        return;
      }

      setActiveBatch(res.data);
      setActiveBatchId(res.data.id);
      setDrawerJobId(null);
      setSelectedQueueIds((prev) => prev.filter((id) => id !== jobId));
      notify({ variant: "success", titleKey: "jobsHub.toastTailorStarted" });
      await loadWorkspace(true);
    },
    [defaultCvLanguageMode, loadWorkspace, notify, t],
  );

  const handleStageChange = useCallback(
    async (item: TrackerItem, nextStage: ApplicationStatus) => {
      if (nextStage === item.application_status) return;
      const previous = item.application_status;

      // Optimistic update
      setUpdatingRunId(item.run_id);
      setTrackerItems((prev) =>
        prev.map((row) =>
          row.run_id === item.run_id
            ? { ...row, application_status: nextStage }
            : row,
        ),
      );

      const res = await apiJson<TrackerItem>(
        `api/v1/tracker/${encodeURIComponent(item.run_id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ application_status: nextStage }),
        },
      );
      setUpdatingRunId(null);

      if (!res.ok || !res.data) {
        // Revert optimistic update
        setTrackerItems((prev) =>
          prev.map((row) =>
            row.run_id === item.run_id
              ? { ...row, application_status: previous }
              : row,
          ),
        );
        notify({ variant: "error", titleKey: "jobsHub.toastStageError" });
        return;
      }

      setTrackerItems((prev) =>
        prev.map((row) => (row.run_id === item.run_id ? res.data! : row)),
      );
      notify({
        variant: "success",
        titleKey: "jobsHub.toastStageUpdated",
        params: { stage: t(STAGE_LABEL_KEYS[nextStage]) },
      });
    },
    [notify, t],
  );

  const handleDropOnStage = useCallback(
    async (targetStage: ApplicationStatus, fallbackRunId?: string) => {
      const droppedRunId = draggingItem?.runId || fallbackRunId || "";
      setDraggingItem(null);
      setDragOverStage(null);
      setDragOverItem(null);
      if (!droppedRunId) return;

      const droppedTracker = trackerItems.find(
        (tr) => tr.run_id === droppedRunId,
      );
      if (!droppedTracker || droppedTracker.application_status === targetStage) {
        return;
      }

      const sourceStage = droppedTracker.application_status;

      if (selectedPostCvRunIds.has(droppedRunId)) {
        // Move ALL selected items from the source stage together to targetStage
        const targets = trackerItems.filter(
          (tr) =>
            tr.application_status === sourceStage &&
            selectedPostCvRunIds.has(tr.run_id),
        );

        if (targets.length > 1) {
          const previousByRunId = new Map<string, ApplicationStatus>(
            targets.map((tr) => [tr.run_id, tr.application_status]),
          );
          const targetIdSet = new Set(targets.map((tr) => tr.run_id));

          // Optimistically update all selected items from sourceStage together
          setTrackerItems((prev) =>
            prev.map((row) =>
              targetIdSet.has(row.run_id)
                ? { ...row, application_status: targetStage }
                : row,
            ),
          );
          setSelectedPostCvRunIds((prev) => {
            const next = new Set(prev);
            for (const id of targetIdSet) {
              next.delete(id);
            }
            return next;
          });

          const results = await Promise.all(
            targets.map(async (tr) => {
              const res = await apiJson<TrackerItem>(
                `api/v1/tracker/${encodeURIComponent(tr.run_id)}`,
                {
                  method: "PATCH",
                  body: JSON.stringify({ application_status: targetStage }),
                },
              );
              return { runId: tr.run_id, res };
            }),
          );

          const updatedByRunId = new Map<string, TrackerItem>();
          const failedRunIds = new Set<string>();
          for (const { runId, res } of results) {
            if (res.ok && res.data) {
              updatedByRunId.set(runId, res.data);
            } else {
              failedRunIds.add(runId);
            }
          }

          setTrackerItems((prev) =>
            prev.map((row) => {
              const updated = updatedByRunId.get(row.run_id);
              if (updated) return updated;
              if (failedRunIds.has(row.run_id)) {
                const prevStatus = previousByRunId.get(row.run_id);
                return prevStatus
                  ? { ...row, application_status: prevStatus }
                  : row;
              }
              return row;
            }),
          );

          if (updatedByRunId.size > 0) {
            notify({
              variant: "success",
              titleKey: "jobsHub.toastBulkStageMoved",
              params: {
                count: updatedByRunId.size,
                stage: t(STAGE_LABEL_KEYS[targetStage]),
              },
            });
          }
          if (failedRunIds.size > 0) {
            notify({ variant: "error", titleKey: "jobsHub.toastStageError" });
          }
          return;
        }

        // Single selected item: clear its selection and move it
        setSelectedPostCvRunIds((prev) => {
          const next = new Set(prev);
          next.delete(droppedRunId);
          return next;
        });
      }

      await handleStageChange(droppedTracker, targetStage);
    },
    [
      draggingItem,
      handleStageChange,
      notify,
      selectedPostCvRunIds,
      t,
      trackerItems,
    ],
  );

  const handleSaveNotes = useCallback(async () => {
    const runId = selectedUnified?.tracker?.run_id;
    if (!runId) return;
    setSavingNotes(true);
    const res = await apiJson<TrackerItem>(
      `api/v1/tracker/${encodeURIComponent(runId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ tracker_notes: drawerNotes.trim() }),
      },
    );
    setSavingNotes(false);

    if (!res.ok || !res.data) {
      notify({ variant: "error", titleKey: "jobsHub.toastNotesError" });
      return;
    }

    setTrackerItems((prev) =>
      prev.map((row) => (row.run_id === runId ? res.data! : row)),
    );
    notify({ variant: "success", titleKey: "jobsHub.toastNotesSaved" });
  }, [drawerNotes, notify, selectedUnified?.tracker?.run_id]);

  const handleDeleteJob = useCallback(
    async (jobId: string) => {
      setDeletingJobId(jobId);
      const res = await apiJson<null>(`api/v1/jobs/${jobId}`, {
        method: "DELETE",
      });
      setDeletingJobId(null);

      if (!res.ok) {
        notify({ variant: "error", titleKey: "jobsHub.toastDeleteError" });
        return;
      }

      setJobs((prev) => prev.filter((j) => j.id !== jobId));
      setTrackerItems((prev) => prev.filter((tr) => tr.job_id !== jobId));
      setSelectedQueueIds((prev) => prev.filter((id) => id !== jobId));
      if (drawerJobId === jobId) {
        setDrawerJobId(null);
      }
      notify({ variant: "success", titleKey: "jobsHub.toastJobDeleted" });
    },
    [drawerJobId, notify],
  );

  const handleDrawerManualPaste = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!drawerJobId) return;
      const trimmed = drawerManualText.trim();
      if (trimmed.length < MIN_MANUAL_TEXT_CHARS) {
        notify({
          variant: "warning",
          titleKey: "jobsHub.toastMinChars",
          params: { min: MIN_MANUAL_TEXT_CHARS },
        });
        return;
      }
      setDrawerManualBusy(true);
      const res = await apiJson<JobPostingDetail>(
        `api/v1/jobs/${drawerJobId}/manual-paste`,
        {
          method: "POST",
          body: JSON.stringify({
            raw_text: trimmed,
            title: drawerManualTitle.trim() || null,
            company: drawerManualCompany.trim() || null,
            location: null,
          }),
        },
      );
      setDrawerManualBusy(false);

      if (!res.ok || !res.data) {
        if (res.status === 409) {
          const dupPayload = res.raw as
            | { existing_job_id?: string | null }
            | undefined;
          setAddModalOpen(false);
          notify({ variant: "info", titleKey: "jobsHub.toastDuplicateJob" });
          if (dupPayload?.existing_job_id) {
            void openInspector(dupPayload.existing_job_id);
          }
          return;
        }
        notify({
          variant: "error",
          titleKey: "jobsHub.toastTailorError",
          params: { reason: res.error || t("common.backendUnreachable") },
        });
        return;
      }

      setDrawerJobDetail(res.data);
      setDrawerManualText("");
      notify({ variant: "success", titleKey: "jobsHub.toastManualSaved" });
      await loadWorkspace(true);
    },
    [
      drawerJobId,
      drawerManualCompany,
      drawerManualText,
      drawerManualTitle,
      loadWorkspace,
      notify,
      openInspector,
      t,
    ],
  );

  // Add Job Modal -> Jobs URL Submit (1 to 100 URLs)
  const parsedBatchUrls = useMemo(
    () =>
      batchUrlsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0),
    [batchUrlsText],
  );

  const handleStartBatchFromModal = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (
        parsedBatchUrls.length < 1 ||
        parsedBatchUrls.length > MAX_BATCH_URLS
      ) {
        notify({ variant: "warning", titleKey: "jobsHub.toastBatchLimit" });
        return;
      }

      setBatchCreateBusy(true);
      const res = await apiJson<BulkIngestResponse>("api/v1/jobs/ingest-bulk", {
        method: "POST",
        body: JSON.stringify({
          urls: parsedBatchUrls,
        }),
      });
      setBatchCreateBusy(false);

      if (!res.ok || !res.data) {
        notify({
          variant: "error",
          titleKey: "jobsHub.toastBatchError",
          params: { reason: res.error || t("common.backendUnreachable") },
        });
        return;
      }

      const addedCount = res.data.added.length;
      const dupCount = res.data.duplicates.length;
      const failedCount = res.data.failed.length;

      setBatchUrlsText("");
      setAddModalOpen(false);
      await loadWorkspace(true);

      if (addedCount > 0) {
        notify({
          variant: "success",
          titleKey: "jobsHub.toastBulkAdded",
          params: { added: addedCount },
        });
      }
      if (dupCount > 0) {
        if (addedCount === 0 && failedCount === 0) {
          notify({
            variant: "warning",
            titleKey: "jobsHub.toastBulkAllDupes",
            params: { duplicates: dupCount },
          });
        } else {
          notify({
            variant: "warning",
            titleKey: "jobsHub.toastBulkDupesSkipped",
            params: { duplicates: dupCount },
          });
        }
      }
      if (failedCount > 0) {
        notify({
          variant: "error",
          titleKey: "jobsHub.toastBulkUseExtension",
          params: { failed: failedCount },
        });
      }
    },
    [loadWorkspace, notify, parsedBatchUrls, t],
  );

  // Bulk Tailor Selected Queue Jobs
  const handleBulkTailor = useCallback(async () => {
    if (selectedQueueIds.length === 0) return;
    setBulkBusy(true);
    const res = await apiJson<BatchDetail>("api/v1/batches", {
      method: "POST",
      body: JSON.stringify({
        urls: [],
        job_ids: selectedQueueIds.slice(0, MAX_BATCH_TAILOR_ITEMS),
        tailoring_level: defaultTailoringLevel,
        target_language_override:
          mapPrefLanguageToBatchOverride(defaultCvLanguageMode) || null,
        candidate_name: null,
      }),
    });
    setBulkBusy(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey: "jobsHub.toastBatchError",
        params: { reason: res.error || t("common.backendUnreachable") },
      });
      return;
    }

    setSelectedQueueIds([]);
    setActiveBatch(res.data);
    setActiveBatchId(res.data.id);
    notify({
      variant: "success",
      titleKey: "jobsHub.toastBatchStarted",
      params: { count: res.data.total_items },
    });
    void loadWorkspace(true);
  }, [
    defaultCvLanguageMode,
    defaultTailoringLevel,
    loadWorkspace,
    notify,
    selectedQueueIds,
    t,
  ]);

  // Batch Strip Controls
  const handleCancelBatch = useCallback(async () => {
    if (!activeBatch) return;
    setCancellingBatch(true);
    const res = await apiJson<BatchDetail>(
      `api/v1/batches/${activeBatch.id}/cancel`,
      { method: "POST" },
    );
    setCancellingBatch(false);
    if (res.ok && res.data) {
      setActiveBatch(res.data);
      notify({ variant: "info", titleKey: "jobsHub.toastBatchCancelled" });
      void loadWorkspace(true);
    }
  }, [activeBatch, loadWorkspace, notify]);

  const handleBatchSkipItem = useCallback(
    async (itemId: string) => {
      if (!activeBatch) return;
      setHitlBusy(true);
      await apiJson(`api/v1/batches/${activeBatch.id}/items/${itemId}/skip`, {
        method: "POST",
      });
      setHitlBusy(false);
      void loadBatchDetail(activeBatch.id);
    },
    [activeBatch, loadBatchDetail],
  );

  const handleBatchCancelItem = useCallback(
    async (itemId: string) => {
      if (!activeBatch) return;
      setHitlBusy(true);
      await apiJson(
        `api/v1/batches/${activeBatch.id}/items/${itemId}/cancel`,
        { method: "POST" },
      );
      setHitlBusy(false);
      void loadBatchDetail(activeBatch.id);
    },
    [activeBatch, loadBatchDetail],
  );

  const handleBatchHitlManualPaste = useCallback(
    async (
      itemId: string,
      body: {
        raw_text: string;
        title: string | null;
        company: string | null;
        location: string | null;
      },
    ) => {
      if (!activeBatch) return;
      setHitlBusy(true);
      const res = await apiJson(
        `api/v1/batches/${activeBatch.id}/items/${itemId}/hitl/manual-paste`,
        { method: "POST", body: JSON.stringify(body) },
      );
      setHitlBusy(false);
      if (res.ok) {
        notify({ variant: "success", titleKey: "jobsHub.toastHitlResolved" });
        void loadBatchDetail(activeBatch.id);
      }
    },
    [activeBatch, loadBatchDetail, notify],
  );

  const handleBatchHitlAnswers = useCallback(
    async (
      itemId: string,
      body: {
        answers: Array<{
          question_id: string;
          answer: string;
          skipped: boolean;
        }>;
      },
    ) => {
      if (!activeBatch) return;
      const allSkipped =
        body.answers.length > 0 && body.answers.every((a) => a.skipped);
      setHitlBusy(true);
      const res = await apiJson(
        `api/v1/batches/${activeBatch.id}/items/${itemId}/hitl/answer`,
        { method: "POST", body: JSON.stringify(body) },
      );
      setHitlBusy(false);
      if (res.ok) {
        if (allSkipped) {
          setSkippedQuestionItemIds((prev) => {
            const next = new Set(prev);
            next.add(itemId);
            return next;
          });
        }
        notify({ variant: "success", titleKey: "jobsHub.toastHitlResolved" });
        void loadBatchDetail(activeBatch.id);
      }
    },
    [activeBatch, loadBatchDetail, notify],
  );

  const handleBatchHitlConflicts = useCallback(
    async (
      itemId: string,
      body: {
        resolutions: Array<{
          conflict_id: string;
          resolution: "keep_old" | "replace" | "keep_both";
          context_note: string | null;
        }>;
      },
    ) => {
      if (!activeBatch) return;
      setHitlBusy(true);
      const res = await apiJson(
        `api/v1/batches/${activeBatch.id}/items/${itemId}/hitl/resolve-conflict`,
        { method: "POST", body: JSON.stringify(body) },
      );
      setHitlBusy(false);
      if (res.ok) {
        notify({ variant: "success", titleKey: "jobsHub.toastHitlResolved" });
        void loadBatchDetail(activeBatch.id);
      }
    },
    [activeBatch, loadBatchDetail, notify],
  );

  const toggleQueueSelect = useCallback((jobId: string) => {
    setSelectedQueueIds((prev) =>
      prev.includes(jobId)
        ? prev.filter((id) => id !== jobId)
        : [...prev, jobId],
    );
  }, []);

  const selectableQueueIds = useMemo(
    () =>
      visibleJobs
        .filter((j) => j.stage === "queue" && j.jobStatus === "ingested")
        .map((j) => j.jobId),
    [visibleJobs],
  );

  const allQueueSelected = useMemo(
    () =>
      selectableQueueIds.length > 0 &&
      selectableQueueIds.every((id) => selectedQueueIds.includes(id)),
    [selectableQueueIds, selectedQueueIds],
  );

  const handleToggleSelectAllQueue = useCallback(() => {
    if (allQueueSelected) {
      const removeSet = new Set(selectableQueueIds);
      setSelectedQueueIds((prev) => prev.filter((id) => !removeSet.has(id)));
    } else {
      setSelectedQueueIds((prev) => {
        const merged = new Set(prev);
        for (const id of selectableQueueIds) {
          merged.add(id);
        }
        return Array.from(merged);
      });
    }
  }, [allQueueSelected, selectableQueueIds]);

  const togglePostCvRunSelect = useCallback((runId: string) => {
    setSelectedPostCvRunIds((prev) => {
      const next = new Set(prev);
      if (next.has(runId)) {
        next.delete(runId);
      } else {
        next.add(runId);
      }
      return next;
    });
  }, []);

  const handleToggleSelectAllPostCvStage = useCallback(
    (stageRunIds: string[]) => {
      if (stageRunIds.length === 0) return;
      setSelectedPostCvRunIds((prev) => {
        const allSelected = stageRunIds.every((id) => prev.has(id));
        const next = new Set(prev);
        if (allSelected) {
          for (const id of stageRunIds) {
            next.delete(id);
          }
        } else {
          for (const id of stageRunIds) {
            next.add(id);
          }
        }
        return next;
      });
    },
    [],
  );

  const handleClearAllSelection = useCallback(() => {
    setSelectedQueueIds([]);
    setSelectedPostCvRunIds(new Set());
  }, []);

  const handleBulkDelete = useCallback(async () => {
    if (selectedAllJobIds.length === 0) return;
    const confirmed = window.confirm(
      t("jobsHub.bulkDeleteConfirm", { count: selectedAllJobIds.length }),
    );
    if (!confirmed) return;

    setBulkDeleteBusy(true);
    const res = await apiJson<{ deleted_count?: number }>(
      "api/v1/jobs/bulk-delete",
      {
        method: "POST",
        body: JSON.stringify({ job_ids: selectedAllJobIds }),
      },
    );
    setBulkDeleteBusy(false);

    if (!res.ok) {
      notify({ variant: "error", titleKey: "jobsHub.toastBulkDeleteError" });
      return;
    }

    const deletedSet = new Set(selectedAllJobIds);
    setJobs((prev) => prev.filter((j) => !deletedSet.has(j.id)));
    setTrackerItems((prev) => prev.filter((tr) => !deletedSet.has(tr.job_id)));
    if (drawerJobId && deletedSet.has(drawerJobId)) {
      setDrawerJobId(null);
    }
    setSelectedQueueIds([]);
    setSelectedPostCvRunIds(new Set());

    const deletedCount = res.data?.deleted_count ?? selectedAllJobIds.length;
    notify({
      variant: "success",
      titleKey: "jobsHub.toastBulkDeleted",
      params: { count: deletedCount },
    });
    void loadWorkspace(true);
  }, [drawerJobId, loadWorkspace, notify, selectedAllJobIds, t]);

  const handleBulkDownloadZip = useCallback(async () => {
    if (selectedPostCvRunIds.size === 0) return;
    const runIds = Array.from(selectedPostCvRunIds);
    setBulkZipBusy(true);
    try {
      const response = await fetch(
        "/api/backend/api/v1/tailor/runs/export-zip",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ run_ids: runIds }),
          cache: "no-store",
        },
      );
      if (!response.ok) {
        notify({ variant: "error", titleKey: "jobsHub.toastBulkZipError" });
        return;
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "CareerGraph_CVs.zip";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);

      setSelectedPostCvRunIds((prev) => {
        const next = new Set(prev);
        for (const id of runIds) {
          next.delete(id);
        }
        return next;
      });
      notify({
        variant: "success",
        titleKey: "jobsHub.toastBulkZipSuccess",
        params: { count: runIds.length },
      });
    } catch {
      notify({ variant: "error", titleKey: "jobsHub.toastBulkZipError" });
    } finally {
      setBulkZipBusy(false);
    }
  }, [notify, selectedPostCvRunIds]);

  const copyPlainText = useCallback(
    async (text: string, onSuccess: () => void) => {
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        onSuccess();
      } catch {
        // Ignore clipboard errors in restricted contexts
      }
    },
    [],
  );

  const handleGenerateOutreach = useCallback(
    async (kind: OutreachKind) => {
      const runId = selectedUnified?.tracker?.run_id ?? drawerDelivery?.run.id;
      if (!runId) return;

      const selectedLang = outreachLanguages[kind] || null;
      setGeneratingOutreach((prev) => ({ ...prev, [kind]: true }));
      setOutreachErrors((prev) => ({ ...prev, [kind]: null }));

      const res = await apiJson<OutreachGenerationResponse>(
        `api/v1/tailor/runs/${encodeURIComponent(runId)}/outreach`,
        {
          method: "POST",
          body: JSON.stringify({ kind, language: selectedLang }),
        },
      );

      setGeneratingOutreach((prev) => ({ ...prev, [kind]: false }));

      if (!res.ok || !res.data) {
        setOutreachErrors((prev) => ({
          ...prev,
          [kind]: {
            status: res.status,
            message:
              res.error ||
              (res.status === 423
                ? t("delivery.errVaultLocked")
                : res.status === 503
                  ? t("delivery.errKeysExhausted")
                  : t("delivery.errGenerateDraft", { status: res.status })),
          },
        }));
        return;
      }

      const generated = res.data;
      const normalized = normalizeDraftNewlines(generated.text);
      setOutreachDraftTexts((prev) => ({ ...prev, [kind]: normalized }));
      setDrawerDelivery((prev) => {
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
      setTrackerItems((prev) =>
        prev.map((row) =>
          row.run_id === runId
            ? {
                ...row,
                ...(kind === "cover_letter"
                  ? { has_cover_letter: true }
                  : { has_recruiter_message: true }),
              }
            : row,
        ),
      );
    },
    [drawerDelivery?.run.id, outreachLanguages, selectedUnified?.tracker?.run_id, t],
  );

  const hasFinishedBatches = useMemo(
    () => recentBatches.some((b) => TERMINAL_BATCH_STATUSES.has(b.status)),
    [recentBatches],
  );

  const handleClearBatchHistory = useCallback(async () => {
    setClearingBatches(true);
    const res = await apiJson<unknown>("api/v1/batches", {
      method: "DELETE",
    });
    setClearingBatches(false);

    if (!res.ok) {
      notify({
        variant: "error",
        titleKey: "jobsHub.toastClearBatchesError",
      });
      return;
    }

    if (activeBatch && TERMINAL_BATCH_STATUSES.has(activeBatch.status)) {
      setActiveBatch(null);
      setActiveBatchId(null);
    }
    notify({
      variant: "success",
      titleKey: "jobsHub.toastClearBatchesSuccess",
    });
    await loadWorkspace(true);
  }, [activeBatch, loadWorkspace, notify]);

  const getBatchItemStatusLabel = useCallback(
    (item: BatchItemDetail): string => {
      if (item.status === "completed" && skippedQuestionItemIds.has(item.id)) {
        return t("jobsHub.itemStatus.completedSkippedQuestions");
      }
      const key = ITEM_STATUS_KEYS[item.status];
      if (key) {
        return t(key);
      }
      return item.stage_label || item.status;
    },
    [skippedQuestionItemIds, t],
  );

  // Derived batch metrics
  const activeBatchDoneCount = activeBatch
    ? activeBatch.completed_items +
      activeBatch.failed_items +
      activeBatch.skipped_items
    : 0;
  const batchProgressSegments = useMemo(() => {
    if (!activeBatch || activeBatch.total_items <= 0) {
      return { completedPct: 0, skippedPct: 0, failedPct: 0, inProgressPct: 0 };
    }
    const total = activeBatch.total_items;
    const items = activeBatch.items ?? [];
    const completedCount =
      items.length > 0
        ? items.filter((i) => i.status === "completed").length
        : activeBatch.completed_items;
    const skippedCount =
      items.length > 0
        ? items.filter((i) => i.status === "skipped").length
        : activeBatch.skipped_items;
    const failedCount =
      items.length > 0
        ? items.filter(
            (i) => i.status === "failed" || i.status === "cancelled",
          ).length
        : activeBatch.failed_items;
    const isTerminal = TERMINAL_BATCH_STATUSES.has(activeBatch.status);
    const inProgressCount = isTerminal
      ? 0
      : items.length > 0
        ? items.filter(
            (i) =>
              i.status !== "completed" &&
              i.status !== "failed" &&
              i.status !== "cancelled" &&
              i.status !== "skipped" &&
              i.status !== "queued",
          ).length
        : Math.max(0, total - completedCount - skippedCount - failedCount);

    return {
      completedPct: Math.min(100, (completedCount / total) * 100),
      skippedPct: Math.min(100, (skippedCount / total) * 100),
      failedPct: Math.min(100, (failedCount / total) * 100),
      inProgressPct: Math.min(100, (inProgressCount / total) * 100),
    };
  }, [activeBatch]);
  const activeHitlItem = useMemo(
    () =>
      activeBatch?.items.find(
        (item) => item.status === "waiting_hitl" && item.hitl_type,
      ) ?? null,
    [activeBatch],
  );

  // Keep tailoring state synced with any active batch items (queued/running/waiting_hitl)
  const effectiveTailoringJobIds = useMemo(() => {
    const set = new Set<string>(tailoringJobIds);
    if (activeBatch && !TERMINAL_BATCH_STATUSES.has(activeBatch.status)) {
      for (const batchItem of activeBatch.items) {
        if (
          batchItem.job_posting_id &&
          !TERMINAL_ITEM_STATUSES.has(batchItem.status)
        ) {
          set.add(batchItem.job_posting_id);
        }
      }
    }
    return set;
  }, [activeBatch, tailoringJobIds]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 || atsFilter !== "" || stageFilter !== "all";

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-6 sm:px-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            {t("jobsHub.title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("jobsHub.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Board | Table Segmented Switcher */}
          <div
            role="group"
            aria-label={t("jobsHub.viewBoard")}
            className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewMode === "board"}
              onClick={() => handleSetViewMode("board")}
              className={`inline-flex items-center gap-1.5 rounded-[5px] px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === "board"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Kanban className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>{t("jobsHub.viewBoard")}</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "table"}
              onClick={() => handleSetViewMode("table")}
              className={`inline-flex items-center gap-1.5 rounded-[5px] px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                viewMode === "table"
                  ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Table2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>{t("jobsHub.viewTable")}</span>
            </button>
          </div>

          {/* Recent Batches Button */}
          <button
            type="button"
            onClick={() => setBatchesModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-subtle)]"
          >
            <Layers className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t("jobsHub.batchesBtn")}</span>
            {recentBatches.length > 0 && (
              <span className="rounded-full bg-[var(--bg-surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                {recentBatches.length}
              </span>
            )}
          </button>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={() => void loadWorkspace(true)}
            aria-label={t("jobsHub.refreshBtn")}
            title={t("jobsHub.refreshBtn")}
            disabled={refreshing}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>

          {/* Primary + Add Job CTA */}
          <button
            type="button"
            onClick={() => {
              setAddTab("jobs");
              setAddModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)]"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            <span>{t("jobsHub.addJobBtn")}</span>
          </button>
        </div>
      </div>

      {/* Contextual Live Active Batch Strip */}
      {activeBatch && (
        <section
          aria-live="polite"
          className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)]"
                style={{
                  backgroundColor: activeHitlItem
                    ? "var(--status-warning-soft)"
                    : "var(--accent-soft)",
                  color: activeHitlItem
                    ? "var(--status-warning)"
                    : "var(--accent-soft-text)",
                }}
              >
                <Layers className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--text-primary)]">
                    {t("jobsHub.batchStripTitle")}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                    {t("jobsHub.batchStripProgress", {
                      done: activeBatchDoneCount,
                      total: activeBatch.total_items,
                    })}
                  </span>
                  {sseState === "connected" &&
                    !TERMINAL_BATCH_STATUSES.has(activeBatch.status) && (
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: "var(--status-info-soft)",
                          color: "var(--status-info)",
                        }}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />
                        {t("jobsHub.batchSseLive")}
                      </span>
                    )}
                  {sseState === "reconnecting" && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: "var(--status-warning-soft)",
                        color: "var(--status-warning)",
                      }}
                    >
                      {t("jobsHub.batchSseReconnecting")}
                    </span>
                  )}
                </div>
                {activeHitlItem && (
                  <p
                    className="mt-0.5 text-xs font-medium"
                    style={{ color: "var(--status-warning)" }}
                  >
                    {t("jobsHub.batchWaitingHitl")}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBatchItemsExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
              >
                {batchItemsExpanded ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t("jobsHub.batchHideItems")}</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {t("jobsHub.batchShowItems", {
                        count: activeBatch.items.length,
                      })}
                    </span>
                  </>
                )}
              </button>

              {activeBatch.completed_items > 0 && (
                <a
                  href={`/api/backend/api/v1/batches/${activeBatch.id}/export.zip`}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                >
                  <Archive className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>{t("jobsHub.batchExportZipBtn")}</span>
                </a>
              )}

              {!TERMINAL_BATCH_STATUSES.has(activeBatch.status) && (
                <button
                  type="button"
                  disabled={cancellingBatch}
                  onClick={() => void handleCancelBatch()}
                  className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50"
                  style={{
                    borderColor: "var(--status-danger)",
                    color: "var(--status-danger)",
                    backgroundColor: "var(--status-danger-soft)",
                  }}
                >
                  {cancellingBatch
                    ? t("jobsHub.batchCancellingBtn")
                    : t("jobsHub.batchCancelBtn")}
                </button>
              )}

              {TERMINAL_BATCH_STATUSES.has(activeBatch.status) && (
                <button
                  type="button"
                  onClick={() => setActiveBatchId(null)}
                  aria-label={t("jobsHub.batchDismissStrip")}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {/* Segmented Progress Bar */}
          <div className="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-subtle)]">
            {batchProgressSegments.completedPct > 0 && (
              <div
                className="h-full transition-all duration-200"
                style={{
                  width: `${batchProgressSegments.completedPct}%`,
                  backgroundColor: "var(--status-success)",
                }}
              />
            )}
            {batchProgressSegments.skippedPct > 0 && (
              <div
                className="h-full transition-all duration-200"
                style={{
                  width: `${batchProgressSegments.skippedPct}%`,
                  backgroundColor: "var(--status-warning)",
                }}
              />
            )}
            {batchProgressSegments.failedPct > 0 && (
              <div
                className="h-full transition-all duration-200"
                style={{
                  width: `${batchProgressSegments.failedPct}%`,
                  backgroundColor: "var(--status-danger)",
                }}
              />
            )}
            {batchProgressSegments.inProgressPct > 0 && (
              <div
                className="h-full animate-pulse transition-all duration-200"
                style={{
                  width: `${batchProgressSegments.inProgressPct}%`,
                  backgroundColor: activeHitlItem
                    ? "var(--status-warning)"
                    : "var(--accent-primary)",
                }}
              />
            )}
          </div>

          {/* Inline HITL Card if any item is waiting */}
          {activeHitlItem && (
            <InlineHitlCard
              item={activeHitlItem}
              busy={hitlBusy}
              onManualPaste={handleBatchHitlManualPaste}
              onAnswers={handleBatchHitlAnswers}
              onConflicts={handleBatchHitlConflicts}
              onSkip={handleBatchSkipItem}
            />
          )}

          {/* Expandable Per-Item Progress Rows */}
          {batchItemsExpanded && activeBatch.items.length > 0 && (
            <ul className="mt-3 divide-y divide-[var(--border-subtle)] rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
              {activeBatch.items.map((item) => {
                const jobMeta = item.job ?? item.job_posting;
                const label =
                  jobMeta?.title ||
                  item.input_url ||
                  `#${item.position}`;
                return (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        #{item.position}
                      </span>{" "}
                      <span className="font-medium text-[var(--text-primary)]">
                        {label}
                      </span>
                      {jobMeta?.company && (
                        <span className="text-[var(--text-muted)]">
                          {" "}
                          · {jobMeta.company}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                        style={getBatchItemStatusStyle(item.status)}
                      >
                        {getBatchItemStatusLabel(item)}
                      </span>
                      {item.tailor_run_id && (
                        <Link
                          href={`/analysis/${item.tailor_run_id}`}
                          className="font-semibold text-[var(--accent-primary)] hover:underline"
                        >
                          {t("jobsHub.deliveryBtn")}
                        </Link>
                      )}
                      {item.status === "queued" && (
                        <button
                          type="button"
                          disabled={hitlBusy}
                          onClick={() => void handleBatchSkipItem(item.id)}
                          className="font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-50"
                        >
                          {t("jobsHub.batchSkipItem")}
                        </button>
                      )}
                      {PROCESSING_ITEM_STATUSES.has(item.status) && (
                        <button
                          type="button"
                          disabled={hitlBusy}
                          onClick={() => void handleBatchCancelItem(item.id)}
                          className="font-medium transition-opacity hover:opacity-80 disabled:opacity-50"
                          style={{ color: "var(--status-danger)" }}
                        >
                          {t("common.cancel")}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Filter Bar + Stage Filter Pills */}
      <section className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Input */}
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("jobsHub.searchPlaceholder")}
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)]"
            />
          </div>

          {/* ATS Filter */}
          <select
            aria-label={t("jobsHub.colAts")}
            value={atsFilter}
            onChange={(e) => setAtsFilter(e.target.value)}
            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="">{t("jobsHub.atsAll")}</option>
            {availableAts.map((ats) => (
              <option key={ats} value={ats}>
                {getAtsLabel(ats)}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setAtsFilter("");
                setStageFilter("all");
              }}
              className="rounded-[var(--radius-sm)] px-2.5 py-2 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
            >
              {t("jobsHub.clearFilters")}
            </button>
          )}
        </div>

        {/* Clickable Stage Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStageFilter("all")}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
              stageFilter === "all"
                ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            <span>{t("jobsHub.stage.all")}</span>
            <span className="font-mono text-[11px] tabular-nums">
              {searchAndAtsFiltered.length}
            </span>
          </button>

          {PIPELINE_STAGES.map((stage) => {
            const active = stageFilter === stage;
            return (
              <button
                key={stage}
                type="button"
                onClick={() => setStageFilter(stage)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: STAGE_DOT_COLOR[stage] }}
                />
                <span>{t(STAGE_LABEL_KEYS[stage])}</span>
                <span className="font-mono text-[11px] tabular-nums">
                  {stageCounts[stage]}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Contextual Bulk Action Bar (ALL 6 Stages — hidden when 0 selected) */}
      {(selectedQueueIds.length > 0 || selectedPostCvRunIds.size > 0) && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-3"
          style={{
            backgroundColor: "var(--accent-soft)",
            borderColor: "var(--accent-primary)",
          }}
        >
          <span
            className="text-xs font-semibold tabular-nums"
            style={{ color: "var(--accent-soft-text)" }}
          >
            {t("jobsHub.bulkAnySelected", { count: selectedAllJobIds.length })}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={bulkDeleteBusy}
              onClick={handleClearAllSelection}
              className="rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-medium text-[var(--accent-soft-text)] hover:underline disabled:opacity-50"
            >
              {t("jobsHub.bulkClear")}
            </button>
            {selectedQueueIds.length > 0 && (
              <button
                type="button"
                disabled={bulkBusy || bulkDeleteBusy}
                onClick={() => void handleBulkTailor()}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
              >
                {bulkBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
                <span>
                  {bulkBusy
                    ? t("jobsHub.bulkStarting")
                    : t("jobsHub.bulkTailorBtn", {
                        count: selectedQueueIds.length,
                      })}
                </span>
              </button>
            )}
            {selectedPostCvRunIds.size > 0 && (
              <button
                type="button"
                disabled={bulkZipBusy || bulkDeleteBusy}
                onClick={() => void handleBulkDownloadZip()}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
              >
                {bulkZipBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Archive className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
                <span>
                  {bulkZipBusy
                    ? t("jobsHub.bulkDownloadingZip")
                    : t("jobsHub.bulkDownloadZipBtn", {
                        count: selectedPostCvRunIds.size,
                      })}
                </span>
              </button>
            )}
            <button
              type="button"
              disabled={bulkDeleteBusy || bulkBusy}
              onClick={() => void handleBulkDelete()}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--status-danger)]/40 bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--status-danger)] transition-colors hover:bg-[var(--status-danger-soft)] disabled:opacity-50"
            >
              {bulkDeleteBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2
                  className="h-3.5 w-3.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
              <span>
                {bulkDeleteBusy
                  ? t("jobsHub.bulkDeleting")
                  : t("jobsHub.bulkDeleteBtn", {
                      count: selectedAllJobIds.length,
                    })}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Loading / Error / Empty States */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
            >
              <div className="cg-skeleton h-5 w-24" />
              <div className="cg-skeleton h-28 w-full" />
              <div className="cg-skeleton h-28 w-full" />
            </div>
          ))}
        </div>
      ) : loadError ? (
        <div
          className="rounded-[var(--radius-md)] border p-6 text-center"
          style={{
            backgroundColor: "var(--status-danger-soft)",
            borderColor: "var(--status-danger)",
          }}
        >
          <p
            className="text-sm font-semibold"
            style={{ color: "var(--status-danger)" }}
          >
            {t("jobsHub.loadErrorTitle")}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {loadError === "unreachable"
              ? t("common.backendUnreachable")
              : loadError}
          </p>
          <button
            type="button"
            onClick={() => void loadWorkspace(false)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("jobsHub.retryBtn")}</span>
          </button>
        </div>
      ) : unifiedJobs.length === 0 ? (
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-soft-text)]">
            <Briefcase className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <h2 className="mt-4 font-display text-lg font-semibold text-[var(--text-primary)]">
            {t("jobsHub.emptyTitle")}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--text-muted)]">
            {t("jobsHub.emptyBody")}
          </p>
          <button
            type="button"
            onClick={() => {
              setAddTab("jobs");
              setAddModalOpen(true);
            }}
            className="mt-5 inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t("jobsHub.addJobBtn")}</span>
          </button>
        </div>
      ) : visibleJobs.length === 0 ? (
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            {t("jobsHub.noMatchesTitle")}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {t("jobsHub.noMatchesBody")}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setAtsFilter("");
              setStageFilter("all");
            }}
            className="mt-4 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
          >
            {t("jobsHub.clearFilters")}
          </button>
        </div>
      ) : viewMode === "board" ? (
        /* 6-Column Horizontal Kanban Board */
        <div className="overflow-x-auto pb-2">
          <div className="flex min-w-max gap-3.5">
            {visibleColumns.map((stage) => {
              const colItems = stageItemsByStage[stage];
              const stageRunIds =
                stage !== "queue"
                  ? colItems
                      .filter((j) => Boolean(j.tracker?.run_id))
                      .map((j) => j.tracker!.run_id)
                  : [];
              const allStagePostCvSelected =
                stageRunIds.length > 0 &&
                stageRunIds.every((id) => selectedPostCvRunIds.has(id));
              const isDropTarget = stage !== "queue";
              const canAcceptCrossStageDrop =
                isDropTarget &&
                Boolean(draggingItem?.runId) &&
                draggingItem?.stage !== stage;
              const isDragHovered =
                canAcceptCrossStageDrop && dragOverStage === stage;
              return (
                <section
                  key={stage}
                  aria-label={t(STAGE_LABEL_KEYS[stage])}
                  onDragOver={(e) => {
                    if (!canAcceptCrossStageDrop) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverStage !== stage) {
                      setDragOverStage(stage);
                    }
                  }}
                  onDragLeave={(e) => {
                    if (!isDropTarget) return;
                    if (
                      !e.currentTarget.contains(
                        e.relatedTarget as Node | null,
                      )
                    ) {
                      setDragOverStage((prev) =>
                        prev === stage ? null : prev,
                      );
                    }
                  }}
                  onDrop={(e) => {
                    if (!canAcceptCrossStageDrop) return;
                    e.preventDefault();
                    void handleDropOnStage(
                      stage,
                      e.dataTransfer.getData("text/plain"),
                    );
                  }}
                  className={`flex w-[268px] shrink-0 flex-col rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]/50 transition-shadow ${
                    isDragHovered ? "ring-2 ring-[var(--accent-primary)]" : ""
                  }`}
                >
                  {/* Column Header */}
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: STAGE_DOT_COLOR[stage] }}
                      />
                      <h2 className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {t(STAGE_LABEL_KEYS[stage])}
                      </h2>
                      <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--text-muted)]">
                        {colItems.length}
                      </span>
                    </div>
                    {stage === "queue" && selectableQueueIds.length > 0 && (
                      <button
                        type="button"
                        onClick={handleToggleSelectAllQueue}
                        className="shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-primary)] transition-colors hover:bg-[var(--accent-soft)]"
                      >
                        {allQueueSelected
                          ? t("jobsHub.deselectAllBtn")
                          : t("jobsHub.selectAllBtn")}
                      </button>
                    )}
                    {stage !== "queue" && stageRunIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          handleToggleSelectAllPostCvStage(stageRunIds)
                        }
                        className="shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-primary)] transition-colors hover:bg-[var(--accent-soft)]"
                      >
                        {allStagePostCvSelected
                          ? t("jobsHub.deselectAllBtn")
                          : t("jobsHub.selectAllBtn")}
                      </button>
                    )}
                  </div>

                  {/* Column Cards */}
                  <div className="flex-1 space-y-2.5 p-2.5">
                    {colItems.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                        {t("jobsHub.columnEmpty")}
                      </p>
                    ) : (
                      colItems.map((item, index) => {
                        const isTailoring = effectiveTailoringJobIds.has(
                          item.jobId,
                        );
                        const isHighlighted = drawerJobId === item.jobId;
                        const isQueue = item.stage === "queue";
                        const canSelectForBatch =
                          isQueue && item.jobStatus === "ingested";
                        const checked = selectedQueueIds.includes(item.jobId);
                        const runId = item.tracker?.run_id ?? null;
                        const canSelectPostCv = !isQueue && Boolean(runId);
                        const checkedPostCv = Boolean(
                          runId && selectedPostCvRunIds.has(runId),
                        );
                        const isDraggingThis =
                          draggingItem?.jobId === item.jobId;
                        const isSameStageDragOver =
                          dragOverItem?.jobId === item.jobId &&
                          dragOverItem?.stage === item.stage;

                        return (
                          <article
                            key={item.jobId}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData(
                                "text/plain",
                                runId ?? item.jobId,
                              );
                              setDraggingItem({
                                jobId: item.jobId,
                                stage: item.stage,
                                runId,
                              });
                            }}
                            onDragEnd={() => {
                              setDraggingItem(null);
                              setDragOverStage(null);
                              setDragOverItem(null);
                            }}
                            onDragOver={(e) => {
                              if (
                                draggingItem &&
                                draggingItem.stage === item.stage &&
                                draggingItem.jobId !== item.jobId
                              ) {
                                e.preventDefault();
                                e.stopPropagation();
                                e.dataTransfer.dropEffect = "move";
                                setDragOverStage(null);
                                if (
                                  dragOverItem?.jobId !== item.jobId ||
                                  dragOverItem?.stage !== item.stage
                                ) {
                                  setDragOverItem({
                                    jobId: item.jobId,
                                    stage: item.stage,
                                  });
                                }
                              }
                            }}
                            onDragLeave={(e) => {
                              if (
                                !e.currentTarget.contains(
                                  e.relatedTarget as Node | null,
                                )
                              ) {
                                setDragOverItem((prev) =>
                                  prev?.jobId === item.jobId ? null : prev,
                                );
                              }
                            }}
                            onDrop={(e) => {
                              if (
                                draggingItem &&
                                draggingItem.stage === item.stage &&
                                draggingItem.jobId !== item.jobId
                              ) {
                                e.preventDefault();
                                e.stopPropagation();
                                handleReorderStageItem(
                                  item.stage,
                                  draggingItem.jobId,
                                  item.jobId,
                                );
                                setDraggingItem(null);
                                setDragOverStage(null);
                                setDragOverItem(null);
                              }
                            }}
                            className={`cursor-grab rounded-[var(--radius-sm)] border bg-[var(--bg-surface)] p-3 transition-colors active:cursor-grabbing ${
                              isDraggingThis ? "opacity-60" : "opacity-100"
                            } ${
                              isHighlighted
                                ? "border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]"
                                : "border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
                            } ${
                              isSameStageDragOver
                                ? "border-t-2 border-t-[var(--accent-primary)]"
                                : ""
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-start gap-2">
                                {canSelectForBatch && (
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    aria-label={t("jobsHub.selectJobAria")}
                                    onChange={() =>
                                      toggleQueueSelect(item.jobId)
                                    }
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--accent-primary)]"
                                  />
                                )}
                                {canSelectPostCv && runId && (
                                  <input
                                    type="checkbox"
                                    checked={checkedPostCv}
                                    aria-label={
                                      item.stage === "generated"
                                        ? t("jobsHub.selectReadyJobAria")
                                        : t("jobsHub.selectJobAria")
                                    }
                                    onChange={() =>
                                      togglePostCvRunSelect(runId)
                                    }
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--accent-primary)]"
                                  />
                                )}
                                <button
                                  type="button"
                                  onClick={() => void openInspector(item.jobId)}
                                  className="min-w-0 text-left"
                                >
                                  <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-[var(--text-primary)] hover:text-[var(--accent-primary)]">
                                    {item.title || t("jobsHub.untitledRole")}
                                  </h3>
                                  <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                                    {item.company ||
                                      t("jobsHub.unknownCompany")}
                                  </p>
                                </button>
                              </div>

                              <div className="flex shrink-0 items-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={index === 0}
                                  title={t("jobsHub.moveUp")}
                                  aria-label={t("jobsHub.moveUp")}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveStageItem(
                                      item.stage,
                                      item.jobId,
                                      -1,
                                    );
                                  }}
                                  className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-30"
                                >
                                  <ChevronUp
                                    className="h-3.5 w-3.5"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  disabled={index === colItems.length - 1}
                                  title={t("jobsHub.moveDown")}
                                  aria-label={t("jobsHub.moveDown")}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveStageItem(
                                      item.stage,
                                      item.jobId,
                                      1,
                                    );
                                  }}
                                  className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-30"
                                >
                                  <ChevronDown
                                    className="h-3.5 w-3.5"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingJobId === item.jobId}
                                  aria-label={t("jobsHub.deleteJobAria")}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleDeleteJob(item.jobId);
                                  }}
                                  className="shrink-0 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)] disabled:opacity-40"
                                >
                                  <Trash2
                                    className="h-3.5 w-3.5"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            </div>

                            {/* Metadata Badges */}
                            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                              <span className="rounded bg-[var(--bg-surface-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                                {getAtsLabel(item.atsPlatform)}
                              </span>

                              {isQueue ? (
                                <span
                                  className="rounded px-1.5 py-0.5 text-[11px] font-semibold"
                                  style={
                                    isTailoring
                                      ? {
                                          backgroundColor:
                                            "var(--status-info-soft)",
                                          color: "var(--status-info)",
                                        }
                                      : item.jobStatus === "needs_manual_paste"
                                        ? {
                                            backgroundColor:
                                              "var(--status-warning-soft)",
                                            color: "var(--status-warning)",
                                          }
                                        : item.jobStatus === "failed"
                                          ? {
                                              backgroundColor:
                                                "var(--status-danger-soft)",
                                              color: "var(--status-danger)",
                                            }
                                          : {
                                              backgroundColor:
                                                "var(--bg-surface-subtle)",
                                              color: "var(--text-muted)",
                                            }
                                  }
                                >
                                  {isTailoring
                                    ? t("jobsHub.statusTailoring")
                                    : item.jobStatus === "needs_manual_paste"
                                      ? t("jobsHub.statusNeedsPaste")
                                      : item.jobStatus === "failed"
                                        ? t("jobsHub.statusFailed")
                                        : t("jobsHub.statusWaitingCv")}
                                </span>
                              ) : (
                                item.tracker?.recruiter_score != null && (
                                  <span
                                    className="rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums"
                                    style={{
                                      backgroundColor:
                                        "var(--status-success-soft)",
                                      color: "var(--status-success)",
                                    }}
                                  >
                                    {t("jobsHub.scoreLabel", {
                                      score: item.tracker.recruiter_score,
                                    })}
                                  </span>
                                )
                              )}
                            </div>

                            {/* Card Footer Actions */}
                            {isQueue ? (
                              <div className="mt-3 flex items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                                {item.jobStatus === "ingested" ? (
                                  <button
                                    type="button"
                                    disabled={isTailoring}
                                    onClick={() =>
                                      void handleTailorSingle(
                                        item.jobId,
                                        defaultTailoringLevel,
                                      )
                                    }
                                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                                  >
                                    {isTailoring ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Sparkles
                                        className="h-3 w-3"
                                        strokeWidth={1.75}
                                      />
                                    )}
                                    <span>
                                      {isTailoring
                                        ? t("jobsHub.tailoringNow")
                                        : t("jobsHub.tailorCvBtn")}
                                    </span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void openInspector(item.jobId)
                                    }
                                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                                  >
                                    {t("jobsHub.openInspector")}
                                  </button>
                                )}
                              </div>
                            ) : (
                              item.tracker && (
                                <div className="mt-3 space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
                                  <div className="space-y-1">
                                    <label
                                      htmlFor={`card-stage-${item.tracker.run_id}`}
                                      className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]"
                                    >
                                      {t("jobsHub.cardStageLabel")}
                                    </label>
                                    <select
                                      id={`card-stage-${item.tracker.run_id}`}
                                      aria-label={t("jobsHub.stageSelectAria")}
                                      disabled={
                                        updatingRunId === item.tracker.run_id
                                      }
                                      value={item.tracker.application_status}
                                      onChange={(e) =>
                                        void handleStageChange(
                                          item.tracker!,
                                          e.target.value as ApplicationStatus,
                                        )
                                      }
                                      className="w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)]"
                                    >
                                      {APPLICATION_STAGES.map((st) => (
                                        <option key={st} value={st}>
                                          {t(STAGE_LABEL_KEYS[st])}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  <div className="flex items-center justify-between gap-1.5">
                                    <Link
                                      href={`/analysis/${item.tracker.run_id}`}
                                      className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--accent-soft-text)] hover:opacity-90"
                                    >
                                      <FileText
                                        className="h-3 w-3"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                      <span>{t("jobsHub.deliveryBtn")}</span>
                                    </Link>
                                    <div className="flex items-center gap-1">
                                      {item.tracker.has_pdf && (
                                        <a
                                          href={`/api/backend/api/v1/tailor/runs/${item.tracker.run_id}/export/pdf`}
                                          className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                                        >
                                          PDF
                                        </a>
                                      )}
                                      {item.tracker.has_docx && (
                                        <a
                                          href={`/api/backend/api/v1/tailor/runs/${item.tracker.run_id}/export/docx`}
                                          className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                                        >
                                          DOCX
                                        </a>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )
                            )}
                          </article>
                        );
                      })
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        /* Asana-Style Grouped Table View by Stage */
        <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                <th className="w-8 px-2 py-2.5 lg:w-9 lg:px-3" />
                <th className="px-2 py-2.5 lg:px-3">{t("jobsHub.colRoleCompany")}</th>
                <th className="px-2 py-2.5 lg:px-3">{t("jobsHub.colAts")}</th>
                <th className="px-2 py-2.5 lg:px-3">{t("jobsHub.colScore")}</th>
                <th className="hidden px-2 py-2.5 lg:table-cell lg:px-3">{t("jobsHub.colUpdated")}</th>
                <th className="px-2 py-2.5 text-right lg:px-3">
                  {t("jobsHub.colActions")}
                </th>
              </tr>
            </thead>
            {visibleColumns.map((stage) => {
              const sectionItems = stageItemsByStage[stage];
              const stageRunIds =
                stage !== "queue"
                  ? sectionItems
                      .filter((j) => Boolean(j.tracker?.run_id))
                      .map((j) => j.tracker!.run_id)
                  : [];
              const allStagePostCvSelected =
                stageRunIds.length > 0 &&
                stageRunIds.every((id) => selectedPostCvRunIds.has(id));
              const isExpanded =
                tableSectionOverrides[stage] ??
                (sectionItems.length > 0 || stageFilter === stage);
              const isDropTarget = stage !== "queue";
              const canAcceptCrossStageDrop =
                isDropTarget &&
                Boolean(draggingItem?.runId) &&
                draggingItem?.stage !== stage;
              const isDragHovered =
                canAcceptCrossStageDrop && dragOverStage === stage;

              return (
                <tbody
                  key={stage}
                  onDragOver={(e) => {
                    if (!canAcceptCrossStageDrop) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverStage !== stage) {
                      setDragOverStage(stage);
                    }
                  }}
                  onDragLeave={(e) => {
                    if (!isDropTarget) return;
                    if (
                      !e.currentTarget.contains(e.relatedTarget as Node | null)
                    ) {
                      setDragOverStage((prev) =>
                        prev === stage ? null : prev,
                      );
                    }
                  }}
                  onDrop={(e) => {
                    if (!canAcceptCrossStageDrop) return;
                    e.preventDefault();
                    void handleDropOnStage(
                      stage,
                      e.dataTransfer.getData("text/plain"),
                    );
                  }}
                  className={`divide-y divide-[var(--border-subtle)] transition-colors ${
                    isDragHovered
                      ? "bg-[var(--accent-soft)]/30 ring-1 ring-inset ring-[var(--accent-primary)]"
                      : ""
                  }`}
                >
                  <tr
                    className={`border-t border-[var(--border-subtle)] ${
                      isDragHovered
                        ? "bg-[var(--accent-soft)]/40"
                        : "bg-[var(--bg-surface-subtle)]/70"
                    }`}
                  >
                    <td colSpan={6} className="px-3 py-2">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setTableSectionOverrides((prev) => ({
                              ...prev,
                              [stage]: !isExpanded,
                            }))
                          }
                          className="inline-flex items-center gap-2 text-left"
                        >
                          {isExpanded ? (
                            <ChevronDown
                              className="h-3.5 w-3.5 text-[var(--text-muted)]"
                              aria-hidden="true"
                            />
                          ) : (
                            <ChevronRight
                              className="h-3.5 w-3.5 text-[var(--text-muted)]"
                              aria-hidden="true"
                            />
                          )}
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: STAGE_DOT_COLOR[stage] }}
                          />
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {t(STAGE_LABEL_KEYS[stage])}
                          </span>
                          <span className="rounded-full bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--text-muted)]">
                            {sectionItems.length}
                          </span>
                        </button>

                        {stage === "queue" && selectableQueueIds.length > 0 && (
                          <button
                            type="button"
                            onClick={handleToggleSelectAllQueue}
                            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-primary)] transition-colors hover:bg-[var(--accent-soft)]"
                          >
                            {allQueueSelected
                              ? t("jobsHub.deselectAllBtn")
                              : t("jobsHub.selectAllBtn")}
                          </button>
                        )}
                        {stage !== "queue" && stageRunIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleSelectAllPostCvStage(stageRunIds)
                            }
                            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-primary)] transition-colors hover:bg-[var(--accent-soft)]"
                          >
                            {allStagePostCvSelected
                              ? t("jobsHub.deselectAllBtn")
                              : t("jobsHub.selectAllBtn")}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>

                  {isExpanded &&
                    (sectionItems.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-3 py-4 text-center text-xs text-[var(--text-muted)]"
                        >
                          {t("jobsHub.columnEmpty")}
                        </td>
                      </tr>
                    ) : (
                      sectionItems.map((item, index) => {
                        const isQueue = item.stage === "queue";
                        const canSelect =
                          isQueue && item.jobStatus === "ingested";
                        const runId = item.tracker?.run_id ?? null;
                        const canSelectPostCv = !isQueue && Boolean(runId);
                        const isTailoring = effectiveTailoringJobIds.has(
                          item.jobId,
                        );
                        const isHighlighted = drawerJobId === item.jobId;
                        const isDraggingThis =
                          draggingItem?.jobId === item.jobId;
                        const isSameStageDragOver =
                          dragOverItem?.jobId === item.jobId &&
                          dragOverItem?.stage === item.stage;
                        const formattedTs = formatLocalTimestamp(
                          item.updatedAt,
                        );

                        return (
                          <tr
                            key={item.jobId}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.effectAllowed = "move";
                              e.dataTransfer.setData(
                                "text/plain",
                                runId ?? item.jobId,
                              );
                              setDraggingItem({
                                jobId: item.jobId,
                                stage: item.stage,
                                runId,
                              });
                            }}
                            onDragEnd={() => {
                              setDraggingItem(null);
                              setDragOverStage(null);
                              setDragOverItem(null);
                            }}
                            onDragOver={(e) => {
                              if (
                                draggingItem &&
                                draggingItem.stage === item.stage &&
                                draggingItem.jobId !== item.jobId
                              ) {
                                e.preventDefault();
                                e.stopPropagation();
                                e.dataTransfer.dropEffect = "move";
                                setDragOverStage(null);
                                if (
                                  dragOverItem?.jobId !== item.jobId ||
                                  dragOverItem?.stage !== item.stage
                                ) {
                                  setDragOverItem({
                                    jobId: item.jobId,
                                    stage: item.stage,
                                  });
                                }
                              }
                            }}
                            onDragLeave={(e) => {
                              if (
                                !e.currentTarget.contains(
                                  e.relatedTarget as Node | null,
                                )
                              ) {
                                setDragOverItem((prev) =>
                                  prev?.jobId === item.jobId ? null : prev,
                                );
                              }
                            }}
                            onDrop={(e) => {
                              if (
                                draggingItem &&
                                draggingItem.stage === item.stage &&
                                draggingItem.jobId !== item.jobId
                              ) {
                                e.preventDefault();
                                e.stopPropagation();
                                handleReorderStageItem(
                                  item.stage,
                                  draggingItem.jobId,
                                  item.jobId,
                                );
                                setDraggingItem(null);
                                setDragOverStage(null);
                                setDragOverItem(null);
                              }
                            }}
                            className={`cursor-grab transition-colors active:cursor-grabbing ${
                              isDraggingThis ? "opacity-60" : "opacity-100"
                            } ${
                              isHighlighted
                                ? "bg-[var(--accent-soft)]/40"
                                : "hover:bg-[var(--bg-surface-subtle)]/50"
                            } ${
                              isSameStageDragOver
                                ? "border-t-2 border-t-[var(--accent-primary)]"
                                : ""
                            }`}
                          >
                            <td className="px-2 py-2.5 lg:px-3">
                              {canSelect && (
                                <input
                                  type="checkbox"
                                  checked={selectedQueueIds.includes(
                                    item.jobId,
                                  )}
                                  aria-label={t("jobsHub.selectJobAria")}
                                  onChange={() =>
                                    toggleQueueSelect(item.jobId)
                                  }
                                  className="h-3.5 w-3.5 accent-[var(--accent-primary)]"
                                />
                              )}
                              {canSelectPostCv && runId && (
                                <input
                                  type="checkbox"
                                  checked={selectedPostCvRunIds.has(runId)}
                                  aria-label={
                                    item.stage === "generated"
                                      ? t("jobsHub.selectReadyJobAria")
                                      : t("jobsHub.selectJobAria")
                                  }
                                  onChange={() => togglePostCvRunSelect(runId)}
                                  className="h-3.5 w-3.5 accent-[var(--accent-primary)]"
                                />
                              )}
                            </td>
                            <td className="px-2 py-2.5 lg:px-3">
                              <button
                                type="button"
                                onClick={() => void openInspector(item.jobId)}
                                className="text-left"
                              >
                                <div className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary)]">
                                  {item.title || t("jobsHub.untitledRole")}
                                </div>
                                <div className="text-[11px] text-[var(--text-muted)]">
                                  {item.company || t("jobsHub.unknownCompany")}
                                </div>
                              </button>
                            </td>
                            <td className="px-2 py-2.5 text-[var(--text-muted)] lg:px-3">
                              {getAtsLabel(item.atsPlatform)}
                            </td>
                            <td className="px-2 py-2.5 font-mono tabular-nums text-[var(--text-primary)] lg:px-3">
                              {item.tracker?.recruiter_score != null
                                ? `${item.tracker.recruiter_score}/100`
                                : "-"}
                            </td>
                            <td className="hidden px-2 py-2.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)] lg:table-cell lg:px-3">
                              {formattedTs ?? "-"}
                            </td>
                            <td className="px-2 py-2.5 text-right lg:px-3">
                              <div className="inline-flex items-center gap-1.5">
                                {isQueue && item.jobStatus === "ingested" && (
                                  <button
                                    type="button"
                                    disabled={isTailoring}
                                    onClick={() =>
                                      void handleTailorSingle(
                                        item.jobId,
                                        defaultTailoringLevel,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                                  >
                                    {isTailoring
                                      ? t("jobsHub.tailoringNow")
                                      : t("jobsHub.tailorCvBtn")}
                                  </button>
                                )}
                                {isQueue &&
                                  item.jobStatus === "needs_manual_paste" && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void openInspector(item.jobId)
                                      }
                                      className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                                    >
                                      {t("jobsHub.statusNeedsPaste")}
                                    </button>
                                  )}
                                {item.tracker && (
                                  <>
                                    <Link
                                      href={`/analysis/${item.tracker.run_id}`}
                                      className="rounded-[var(--radius-sm)] bg-[var(--accent-soft)] px-2 py-1 text-[11px] font-semibold text-[var(--accent-soft-text)]"
                                    >
                                      {t("jobsHub.deliveryBtn")}
                                    </Link>
                                    {item.tracker.has_pdf && (
                                      <a
                                        href={`/api/backend/api/v1/tailor/runs/${item.tracker.run_id}/export/pdf`}
                                        className="rounded border border-[var(--border-subtle)] px-1.5 py-1 font-mono text-[10px] font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                      >
                                        PDF
                                      </a>
                                    )}
                                    <span className="ml-1 text-[11px] font-medium text-[var(--text-muted)]">
                                      {t("jobsHub.tableStagePrefix")}
                                    </span>
                                    <select
                                      aria-label={t("jobsHub.stageSelectAria")}
                                      disabled={
                                        updatingRunId === item.tracker.run_id
                                      }
                                      value={item.tracker.application_status}
                                      onChange={(e) =>
                                        void handleStageChange(
                                          item.tracker!,
                                          e.target.value as ApplicationStatus,
                                        )
                                      }
                                      className="shrink-0 whitespace-nowrap rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)]"
                                    >
                                      {APPLICATION_STAGES.map((st) => (
                                        <option key={st} value={st}>
                                          {t(STAGE_LABEL_KEYS[st])}
                                        </option>
                                      ))}
                                    </select>
                                  </>
                                )}
                                <button
                                  type="button"
                                  disabled={index === 0}
                                  title={t("jobsHub.moveUp")}
                                  aria-label={t("jobsHub.moveUp")}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveStageItem(
                                      item.stage,
                                      item.jobId,
                                      -1,
                                    );
                                  }}
                                  className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-30"
                                >
                                  <ChevronUp
                                    className="h-3.5 w-3.5"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  disabled={index === sectionItems.length - 1}
                                  title={t("jobsHub.moveDown")}
                                  aria-label={t("jobsHub.moveDown")}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveStageItem(
                                      item.stage,
                                      item.jobId,
                                      1,
                                    );
                                  }}
                                  className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-30"
                                >
                                  <ChevronDown
                                    className="h-3.5 w-3.5"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingJobId === item.jobId}
                                  aria-label={t("jobsHub.deleteJobAria")}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleDeleteJob(item.jobId);
                                  }}
                                  className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)]"
                                >
                                  <Trash2
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    ))}
                </tbody>
              );
            })}
          </table>
        </div>
      )}

      {/* =================================================================== */}
      {/* + Add Job Modal (Jobs / Browser Extension)                          */}
      {/* =================================================================== */}
      {addModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("jobsHub.modalTitle")}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <button
            type="button"
            aria-label={t("common.close")}
            onClick={() => setAddModalOpen(false)}
            className="fixed inset-0 bg-black/50"
          />
          <div
            className="relative z-10 w-full max-w-xl rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            style={{ boxShadow: "var(--shadow-md)" }}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {t("jobsHub.modalTitle")}
              </h2>
              <button
                type="button"
                aria-label={t("common.close")}
                onClick={() => setAddModalOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Modal Tabs (2 tabs: Jobs + Browser Extension) */}
            <div className="mt-4 flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-3">
              {(
                [
                  ["jobs", "jobsHub.tabJobs"],
                  ["extension", "jobsHub.tabExtension"],
                ] as const
              ).map(([tabKey, labelKey]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setAddTab(tabKey)}
                  className={`rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-semibold transition-colors ${
                    addTab === tabKey
                      ? "bg-[var(--accent-soft)] text-[var(--accent-soft-text)]"
                      : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>

            {/* Tab 1: Jobs (1 to 100 URLs) */}
            {addTab === "jobs" && (
              <form
                onSubmit={(e) => void handleStartBatchFromModal(e)}
                className="mt-4 space-y-3.5"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="hub-batch-urls"
                      className="text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {t("jobsHub.batchUrlsLabel")}
                    </label>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                      {t("jobsHub.batchUrlCount", {
                        count: parsedBatchUrls.length,
                      })}
                    </span>
                  </div>
                  <textarea
                    id="hub-batch-urls"
                    rows={6}
                    value={batchUrlsText}
                    onChange={(e) => setBatchUrlsText(e.target.value)}
                    placeholder={t("jobsHub.batchUrlsPlaceholder")}
                    className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3 font-mono text-xs text-[var(--text-primary)]"
                  />
                </div>

                <p className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-2 text-xs text-[var(--text-muted)]">
                  {t("jobsHub.bulkQueueHelper")}
                </p>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAddModalOpen(false)}
                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                  >
                    {t("common.cancel")}
                  </button>
                  <button
                    type="submit"
                    disabled={batchCreateBusy || parsedBatchUrls.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                  >
                    {batchCreateBusy && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    <span>
                      {batchCreateBusy
                        ? t("jobsHub.bulkQueueingBtn")
                        : t("jobsHub.bulkQueueBtn", {
                            count: parsedBatchUrls.length,
                          })}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {/* Tab 2: Browser Extension */}
            {addTab === "extension" && (
              <div className="mt-4 space-y-4">
                <div className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <Puzzle
                    className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-primary)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {t("jobsHub.extTitle")}
                    </h3>
                    <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                      {t("jobsHub.extBody")}
                    </p>
                    <div>
                      {extensionVersion ? (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
                          style={{
                            backgroundColor: "var(--status-success-soft)",
                            color: "var(--status-success)",
                          }}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {t("jobsHub.extDetected", {
                              version: extensionVersion,
                            })}
                          </span>
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold"
                          style={{
                            backgroundColor: "var(--status-warning-soft)",
                            color: "var(--status-warning)",
                          }}
                        >
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("jobsHub.extNotDetected")}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAddModalOpen(false)}
                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                  >
                    {t("common.close")}
                  </button>
                  <Link
                    href="/addon"
                    onClick={() => setAddModalOpen(false)}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)]"
                  >
                    <span>{t("jobsHub.extOpenAddonBtn")}</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* Recent Batches Modal                                                */}
      {/* =================================================================== */}
      {batchesModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("jobsHub.recentBatchesTitle")}
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <button
            type="button"
            aria-label={t("common.close")}
            onClick={() => setBatchesModalOpen(false)}
            className="fixed inset-0 bg-black/50"
          />
          <div
            className="relative z-10 max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            style={{ boxShadow: "var(--shadow-md)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                {t("jobsHub.recentBatchesTitle")}
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!hasFinishedBatches || clearingBatches}
                  onClick={() => void handleClearBatchHistory()}
                  className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {clearingBatches ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {clearingBatches
                      ? t("jobsHub.clearingBatchesBtn")
                      : t("jobsHub.clearBatchesBtn")}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={t("common.close")}
                  onClick={() => setBatchesModalOpen(false)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {recentBatches.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                {t("jobsHub.recentBatchesEmpty")}
              </p>
            ) : (
              <ul className="mt-4 max-h-[264px] space-y-2.5 overflow-y-auto pr-1">
                {recentBatches.map((batch) => (
                  <li
                    key={batch.id}
                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                          {formatLocalTimestamp(batch.created_at) ??
                            batch.created_at}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {t("jobsHub.batchItemsSummary", {
                            completed: batch.completed_items,
                            failed: batch.failed_items,
                            skipped: batch.skipped_items,
                          })}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {batch.completed_items > 0 && (
                          <a
                            href={`/api/backend/api/v1/batches/${batch.id}/export.zip`}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            <span>ZIP</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveBatchId(batch.id);
                            setBatchesModalOpen(false);
                          }}
                          className="rounded-[var(--radius-sm)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-soft-text)]"
                        >
                          {t("jobsHub.batchInspectBtn")}
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* Right Slide-Over Job Inspector Drawer                               */}
      {/* =================================================================== */}
      {drawerJobId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("jobsHub.drawerTitle")}
          className="fixed inset-0 z-50 flex justify-end"
        >
          <button
            type="button"
            aria-label={t("jobsHub.drawerCloseAria")}
            onClick={() => setDrawerJobId(null)}
            className="fixed inset-0 bg-black/45"
          />
          <aside
            className="relative z-10 flex h-full w-full flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] md:w-1/2"
            style={{ boxShadow: "var(--shadow-md)" }}
          >
            {/* Drawer Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {t("jobsHub.drawerTitle")}
                </p>
                <h2 className="mt-0.5 truncate font-display text-base font-semibold text-[var(--text-primary)]">
                  {drawerJobDetail?.title ||
                    selectedUnified?.title ||
                    t("jobsHub.untitledRole")}
                </h2>
                <p className="truncate text-xs text-[var(--text-muted)]">
                  {drawerJobDetail?.company ||
                    selectedUnified?.company ||
                    t("jobsHub.unknownCompany")}
                  {(drawerJobDetail?.location || selectedUnified?.location) &&
                    ` · ${drawerJobDetail?.location || selectedUnified?.location}`}
                </p>
              </div>
              <button
                type="button"
                aria-label={t("jobsHub.drawerCloseAria")}
                onClick={() => setDrawerJobId(null)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {drawerLoading ? (
                <div className="space-y-3">
                  <div className="cg-skeleton h-8 w-full" />
                  <div className="cg-skeleton h-24 w-full" />
                  <div className="cg-skeleton h-40 w-full" />
                </div>
              ) : (
                <>
                  {/* Meta chips + Source URL */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded bg-[var(--bg-surface-subtle)] px-2 py-0.5 font-medium text-[var(--text-primary)]">
                      {getAtsLabel(
                        drawerJobDetail?.ats_platform ??
                          selectedUnified?.atsPlatform,
                      )}
                    </span>
                    {selectedUnified?.updatedAt && (
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        {t("jobsHub.drawerUpdatedAt", {
                          timestamp:
                            formatLocalTimestamp(selectedUnified.updatedAt) ??
                            "",
                        })}
                      </span>
                    )}
                    {getSafeExternalUrl(
                      drawerJobDetail?.resolved_url ??
                        drawerJobDetail?.source_url ??
                        selectedUnified?.sourceUrl,
                    ) && (
                      <a
                        href={
                          getSafeExternalUrl(
                            drawerJobDetail?.resolved_url ??
                              drawerJobDetail?.source_url ??
                              selectedUnified?.sourceUrl,
                          )!
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary)] hover:underline"
                      >
                        <span>{t("jobsHub.drawerOpenSource")}</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  {/* Case A: Needs Manual Paste */}
                  {drawerJobDetail?.status === "needs_manual_paste" && (
                    <form
                      onSubmit={(e) => void handleDrawerManualPaste(e)}
                      className="space-y-2.5 rounded-[var(--radius-md)] border p-4"
                      style={{
                        backgroundColor: "var(--status-warning-soft)",
                        borderColor: "var(--status-warning)",
                      }}
                    >
                      <p
                        className="text-xs font-semibold"
                        style={{ color: "var(--status-warning)" }}
                      >
                        {t("jobsHub.drawerManualPasteTitle")}
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <input
                          type="text"
                          value={drawerManualTitle}
                          onChange={(e) => setDrawerManualTitle(e.target.value)}
                          placeholder={t("jobsHub.fieldTitle")}
                          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                        />
                        <input
                          type="text"
                          value={drawerManualCompany}
                          onChange={(e) =>
                            setDrawerManualCompany(e.target.value)
                          }
                          placeholder={t("jobsHub.fieldCompany")}
                          className="rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                        />
                      </div>
                      <textarea
                        rows={5}
                        required
                        value={drawerManualText}
                        onChange={(e) => setDrawerManualText(e.target.value)}
                        placeholder={t("jobsHub.descPlaceholder")}
                        className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5 text-xs text-[var(--text-primary)]"
                      />
                      <button
                        type="submit"
                        disabled={drawerManualBusy}
                        className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                      >
                        {drawerManualBusy && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        <span>{t("jobsHub.drawerManualPasteBtn")}</span>
                      </button>
                    </form>
                  )}

                  {/* Case B: Queued & Ingested -> Tailor CV */}
                  {!selectedUnified?.tracker &&
                    (drawerJobDetail?.status === "ingested" ||
                      selectedUnified?.jobStatus === "ingested") && (
                      <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                          {t("jobsHub.drawerTailorSection")}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={t("jobsHub.batchLevelLabel")}
                            value={drawerTailorLevel}
                            onChange={(e) =>
                              setDrawerTailorLevel(
                                e.target.value as DefaultTailoringLevel,
                              )
                            }
                            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
                          >
                            <option value="conservative">
                              {t("common.level.conservative")}
                            </option>
                            <option value="balanced">
                              {t("common.level.balanced")}
                            </option>
                            <option value="aggressive">
                              {t("common.level.aggressive")}
                            </option>
                          </select>
                          <button
                            type="button"
                            disabled={effectiveTailoringJobIds.has(drawerJobId)}
                            onClick={() =>
                              void handleTailorSingle(
                                drawerJobId,
                                drawerTailorLevel,
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                          >
                            {effectiveTailoringJobIds.has(drawerJobId) ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Sparkles
                                className="h-3.5 w-3.5"
                                strokeWidth={1.75}
                              />
                            )}
                            <span>
                              {effectiveTailoringJobIds.has(drawerJobId)
                                ? t("jobsHub.tailoringNow")
                                : t("jobsHub.drawerTailorBtn")}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}

                  {/* Case C: Tailored Application -> Stage, Quality, Delivery, Downloads, Notes */}
                  {selectedUnified?.tracker && (
                    <div className="space-y-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                      <div>
                        <label
                          htmlFor="drawer-stage-select"
                          className="block text-xs font-semibold text-[var(--text-primary)]"
                        >
                          {t("jobsHub.drawerStageLabel")}
                        </label>
                        <select
                          id="drawer-stage-select"
                          disabled={
                            updatingRunId === selectedUnified.tracker.run_id
                          }
                          value={selectedUnified.tracker.application_status}
                          onChange={(e) =>
                            void handleStageChange(
                              selectedUnified.tracker!,
                              e.target.value as ApplicationStatus,
                            )
                          }
                          className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]"
                        >
                          {APPLICATION_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {t(STAGE_LABEL_KEYS[st])}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Quality Badges */}
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                          {t("jobsHub.drawerQualityTitle")}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {selectedUnified.tracker.recruiter_score != null && (
                            <span
                              className="rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums"
                              style={{
                                backgroundColor: "var(--status-success-soft)",
                                color: "var(--status-success)",
                              }}
                            >
                              {t("jobsHub.scoreLabel", {
                                score: selectedUnified.tracker.recruiter_score,
                              })}
                            </span>
                          )}
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                            style={
                              selectedUnified.tracker.anti_hallucination_passed
                                ? {
                                    backgroundColor:
                                      "var(--status-success-soft)",
                                    color: "var(--status-success)",
                                  }
                                : {
                                    backgroundColor:
                                      "var(--status-warning-soft)",
                                    color: "var(--status-warning)",
                                  }
                            }
                          >
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {selectedUnified.tracker.anti_hallucination_passed
                                ? t("jobsHub.drawerHallucinationPass")
                                : t("jobsHub.drawerHallucinationWarn")}
                            </span>
                          </span>
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                            style={
                              selectedUnified.tracker.parser_audit_passed
                                ? {
                                    backgroundColor:
                                      "var(--status-success-soft)",
                                    color: "var(--status-success)",
                                  }
                                : {
                                    backgroundColor:
                                      "var(--status-warning-soft)",
                                    color: "var(--status-warning)",
                                  }
                            }
                          >
                            <Check className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {selectedUnified.tracker.parser_audit_passed
                                ? t("jobsHub.drawerParserPass")
                                : t("jobsHub.drawerParserWarn")}
                            </span>
                          </span>
                        </div>
                      </div>

                      {/* Delivery + Downloads */}
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/analysis/${selectedUnified.tracker.run_id}`}
                          className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)]"
                        >
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("jobsHub.drawerOpenDelivery")}</span>
                        </Link>
                        {selectedUnified.tracker.has_pdf && (
                          <a
                            href={`/api/backend/api/v1/tailor/runs/${selectedUnified.tracker.run_id}/export/pdf`}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 font-mono text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            <span>PDF</span>
                          </a>
                        )}
                        {selectedUnified.tracker.has_docx && (
                          <a
                            href={`/api/backend/api/v1/tailor/runs/${selectedUnified.tracker.run_id}/export/docx`}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 font-mono text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            <span>DOCX</span>
                          </a>
                        )}
                        {selectedUnified.tracker.has_markdown && (
                          <a
                            href={`/api/backend/api/v1/tailor/runs/${selectedUnified.tracker.run_id}/export/md`}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 font-mono text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" />
                            <span>MD</span>
                          </a>
                        )}
                      </div>

                      {/* Notes */}
                      <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                        <label
                          htmlFor="drawer-notes"
                          className="block text-xs font-semibold text-[var(--text-primary)]"
                        >
                          {t("jobsHub.drawerNotesLabel")}
                        </label>
                        <textarea
                          id="drawer-notes"
                          rows={3}
                          value={drawerNotes}
                          onChange={(e) => setDrawerNotes(e.target.value)}
                          placeholder={t("jobsHub.drawerNotesPlaceholder")}
                          className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2.5 text-xs text-[var(--text-primary)]"
                        />
                        <button
                          type="button"
                          disabled={savingNotes}
                          onClick={() => void handleSaveNotes()}
                          className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] disabled:opacity-50"
                        >
                          {savingNotes
                            ? t("jobsHub.drawerSavingNotes")
                            : t("jobsHub.drawerSaveNotes")}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Cover Letter & Recruiter Message (right inside the 50% drawer) */}
                  {selectedUnified?.tracker && (
                    <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                            {t("jobsHub.drawerTabOutreach")}
                          </h3>
                          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                            {t("delivery.outreachDesc")}
                          </p>
                        </div>
                        {drawerDeliveryLoading && (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin text-[var(--text-muted)]"
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-3">
                        {(
                          [
                            {
                              kind: "cover_letter" as const,
                              title: t("delivery.coverLetterTitle"),
                              subtitle: t("delivery.coverLetterDesc"),
                              draft: drawerDelivery?.outreach.cover_letter ?? null,
                            },
                            {
                              kind: "recruiter_message" as const,
                              title: t("delivery.recruiterMsgTitle"),
                              subtitle: t("delivery.recruiterMsgDesc"),
                              draft:
                                drawerDelivery?.outreach.recruiter_message ?? null,
                            },
                          ] as const
                        ).map(({ kind, title, subtitle, draft }) => {
                          const isGenerating = generatingOutreach[kind];
                          const selectedLang = outreachLanguages[kind];
                          const errorState = outreachErrors[kind];
                          const isCopied = copiedOutreach[kind];
                          const draftText = outreachDraftTexts[kind];
                          const runId = selectedUnified.tracker!.run_id;

                          return (
                            <div
                              key={kind}
                              className="space-y-2.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                                    {title}
                                  </h4>
                                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                                    {subtitle}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <select
                                    aria-label={t("delivery.outreachLangAria", {
                                      title,
                                    })}
                                    value={selectedLang}
                                    onChange={(e) => {
                                      setOutreachLanguages((prev) => ({
                                        ...prev,
                                        [kind]: e.target.value,
                                      }));
                                      setOutreachErrors((prev) => ({
                                        ...prev,
                                        [kind]: null,
                                      }));
                                    }}
                                    disabled={isGenerating}
                                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] disabled:opacity-50"
                                  >
                                    <option value="">
                                      {t("jobsHub.drawerOutreachAuto")}
                                    </option>
                                    <option value="en">
                                      {t("common.lang.en")} (EN)
                                    </option>
                                    <option value="pt">
                                      {t("common.lang.pt")}
                                    </option>
                                    <option value="es">
                                      {t("common.lang.es")} (ES)
                                    </option>
                                  </select>
                                  <button
                                    type="button"
                                    disabled={isGenerating}
                                    onClick={() =>
                                      void handleGenerateOutreach(kind)
                                    }
                                    className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                                  >
                                    {isGenerating && (
                                      <Loader2 className="h-3 w-3 animate-spin" />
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
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 py-2 text-[11px]"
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
                                <div className="space-y-2">
                                  <textarea
                                    rows={kind === "cover_letter" ? 8 : 4}
                                    value={draftText}
                                    onChange={(e) =>
                                      setOutreachDraftTexts((prev) => ({
                                        ...prev,
                                        [kind]: e.target.value,
                                      }))
                                    }
                                    aria-label={title}
                                    className="w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs leading-relaxed text-[var(--text-primary)]"
                                  />
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void copyPlainText(draftText, () => {
                                          setCopiedOutreach((prev) => ({
                                            ...prev,
                                            [kind]: true,
                                          }));
                                          window.setTimeout(() => {
                                            setCopiedOutreach((prev) => ({
                                              ...prev,
                                              [kind]: false,
                                            }));
                                          }, 1800);
                                        })
                                      }
                                      className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                                    >
                                      {isCopied ? (
                                        <Check
                                          className="h-3 w-3"
                                          style={{
                                            color: "var(--status-success)",
                                          }}
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <Copy
                                          className="h-3 w-3"
                                          aria-hidden="true"
                                        />
                                      )}
                                      <span>
                                        {isCopied
                                          ? t("common.copied")
                                          : t("common.copy")}
                                      </span>
                                    </button>
                                    {kind === "cover_letter" && (
                                      <a
                                        href={`/api/backend/api/v1/tailor/runs/${encodeURIComponent(runId)}/outreach/cover_letter/download?fmt=pdf`}
                                        download
                                        className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-[10px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                                      >
                                        <Download
                                          className="h-3 w-3"
                                          aria-hidden="true"
                                        />
                                        <span>PDF</span>
                                      </a>
                                    )}
                                    <a
                                      href={`/api/backend/api/v1/tailor/runs/${encodeURIComponent(runId)}/outreach/${kind}/download?fmt=txt`}
                                      download
                                      className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-[10px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                                    >
                                      <Download
                                        className="h-3 w-3"
                                        aria-hidden="true"
                                      />
                                      <span>TXT</span>
                                    </a>
                                    <a
                                      href={`/api/backend/api/v1/tailor/runs/${encodeURIComponent(runId)}/outreach/${kind}/download?fmt=md`}
                                      download
                                      className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-[10px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                                    >
                                      <Download
                                        className="h-3 w-3"
                                        aria-hidden="true"
                                      />
                                      <span>MD</span>
                                    </a>
                                  </div>
                                </div>
                              ) : (
                                <p className="rounded-[var(--radius-sm)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-3 text-center text-[11px] text-[var(--text-muted)]">
                                  {t("delivery.outreachEmptyHint", {
                                    kind: title.toLowerCase(),
                                  })}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* ATS Rules */}
                  {drawerJobDetail?.ats_rules && (
                    <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs">
                      <p className="font-semibold text-[var(--text-primary)]">
                        {t("jobsHub.drawerAtsRulesTitle")}:{" "}
                        {drawerJobDetail.ats_rules.display_name}
                      </p>
                      <p className="text-[var(--text-muted)]">
                        {ATS_NOTES_KEYS[
                          (drawerJobDetail.ats_platform || "generic")
                            .trim()
                            .toLowerCase()
                        ]
                          ? t(
                              ATS_NOTES_KEYS[
                                (drawerJobDetail.ats_platform || "generic")
                                  .trim()
                                  .toLowerCase()
                              ],
                            )
                          : drawerJobDetail.ats_rules.parser_notes}
                      </p>
                    </div>
                  )}

                  {/* Job Description */}
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                      {t("jobsHub.drawerDescriptionTitle")}
                    </h3>
                    <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs leading-relaxed text-[var(--text-primary)]">
                      {drawerJobDetail?.description_text?.trim() ||
                        t("jobsHub.drawerNoDescription")}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Drawer Footer */}
            <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-5 py-3">
              <button
                type="button"
                disabled={deletingJobId === drawerJobId}
                onClick={() => void handleDeleteJob(drawerJobId)}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-xs font-semibold transition-colors hover:bg-[var(--status-danger-soft)]"
                style={{ color: "var(--status-danger)" }}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("jobsHub.drawerDeleteBtn")}</span>
              </button>
              <button
                type="button"
                onClick={() => setDrawerJobId(null)}
                className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
              >
                {t("common.close")}
              </button>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
