"use client";

import Link from "next/link";
import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { TopNav } from "@/components/top-nav";
import { formatFileSize, formatLocalTimestamp } from "@/lib/format";
import { type TranslationKey, useI18n } from "@/lib/i18n";

type WizardStep = 1 | 2 | 3 | 4;

interface ActiveCvSummary {
  id: string;
  filename: string;
  detected_language: string;
  file_size_bytes: number;
  created_at: string;
}

interface InterviewQuestion {
  id: string;
  category: string;
  question: string;
  rationale: string;
  answered: boolean;
  skipped: boolean;
  answer?: string | null;
}

interface OnboardingSession {
  id: string;
  status: string;
  questions: InterviewQuestion[];
  updated_at: string;
}

interface OnboardingStatus {
  llm_ready: boolean;
  vault_locked: boolean;
  active_provider: string;
  active_model: string;
  fallback_to_ollama_on_exhausted: boolean;
  ollama_fallback_model: string | null;
  has_base_cv: boolean;
  active_cv: ActiveCvSummary | null;
  active_facts_count: number;
  pending_conflicts_count: number;
  session: OnboardingSession | null;
}

interface ExtractedFact {
  id: string;
  category: string;
  content: string;
  source: string;
  context_note?: string | null;
}

interface LlmUsed {
  provider: string;
  model: string;
  used_ollama_fallback: boolean;
}

interface ExistingFactSummary {
  id: string;
  category: string;
  content: string;
  context_note: string | null;
}

interface FactConflict {
  id: string;
  existing_fact: ExistingFactSummary;
  candidate_category: string;
  candidate_content: string;
  candidate_source: string;
  similarity_score: number;
  reason: string;
  status: string;
  resolution: string | null;
  created_at: string;
}

interface CvUploadResponse {
  cv: ActiveCvSummary;
  extracted_facts: ExtractedFact[];
  new_conflicts: FactConflict[];
  session: OnboardingSession;
  llm_used: LlmUsed;
}

interface InterviewAnswerResponse {
  question_id: string;
  added_facts: ExtractedFact[];
  new_conflicts: FactConflict[];
  session: OnboardingSession;
  llm_used: LlmUsed | null;
}

interface ResolveConflictResponse {
  conflict: FactConflict;
  active_facts_count: number;
  pending_conflicts_count: number;
  session: OnboardingSession | null;
}

interface CompleteOnboardingResponse {
  session: OnboardingSession;
  active_facts_count: number;
}

interface RagSearchResult {
  id: string;
  category: string;
  content: string;
  context_note: string | null;
  source: string;
  similarity_score: number;
}

interface RagSearchResponse {
  query: string;
  results: RagSearchResult[];
}

interface FeedbackMessage {
  kind: "success" | "error";
  text: string;
}

const MAX_CV_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".md", ".txt"];

const STEPS: ReadonlyArray<{ id: WizardStep; labelKey: TranslationKey }> = [
  { id: 1, labelKey: "onboarding.step1Label" },
  { id: 2, labelKey: "onboarding.step2Label" },
  { id: 3, labelKey: "onboarding.step3Label" },
  { id: 4, labelKey: "onboarding.step4Label" },
];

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
        ...(options?.body && !(options.body instanceof FormData)
          ? { "Content-Type": "application/json" }
          : {}),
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

function formatCategory(category: string): string {
  return category
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatSimilarity(score: number): string {
  const clamped = Math.max(0, Math.min(1, score));
  return `${Math.round(clamped * 100)}%`;
}

function FeedbackBanner({ feedback }: { feedback: FeedbackMessage | null }) {
  if (!feedback) {
    return null;
  }

  const styles =
    feedback.kind === "success"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
      : "border-rose-500/30 bg-rose-500/10 text-rose-200";

  return (
    <div role="status" className={`rounded-lg border px-3.5 py-2.5 text-sm ${styles}`}>
      {feedback.text}
    </div>
  );
}

function LlmUsedBadge({ llmUsed }: { llmUsed: LlmUsed | null }) {
  const { t } = useI18n();
  if (!llmUsed) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-300">
      <span>
        {t("onboarding.modelUsed")}{" "}
        <code className="font-mono text-slate-100">
          {llmUsed.provider} / {llmUsed.model}
        </code>
      </span>
      {llmUsed.used_ollama_fallback && (
        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-200">
          {t("onboarding.ollamaFallbackBadge")}
        </span>
      )}
    </div>
  );
}

export function OnboardingWizard() {
  const { t } = useI18n();
  const [step, setStep] = useState<WizardStep>(1);
  const [initialLoading, setInitialLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [status, setStatus] = useState<OnboardingStatus | null>(null);

  // Step 2: Base CV upload & facts
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadFeedback, setUploadFeedback] = useState<FeedbackMessage | null>(null);
  const [uploadLlmUsed, setUploadLlmUsed] = useState<LlmUsed | null>(null);
  const [facts, setFacts] = useState<ExtractedFact[]>([]);
  const [uploadConflictsCount, setUploadConflictsCount] = useState(0);

  // Step 3: Gap interview
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const [answerText, setAnswerText] = useState("");
  const [interviewBusy, setInterviewBusy] = useState(false);
  const [interviewFeedback, setInterviewFeedback] = useState<FeedbackMessage | null>(null);
  const [lastAnswerResult, setLastAnswerResult] = useState<{
    addedFacts: ExtractedFact[];
    newConflictsCount: number;
    llmUsed: LlmUsed | null;
  } | null>(null);

  // Step 4: Conflicts, completion & RAG search
  const [conflicts, setConflicts] = useState<FactConflict[]>([]);
  const [conflictsLoading, setConflictsLoading] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [contextNotes, setContextNotes] = useState<Record<string, string>>({});
  const [conflictFeedback, setConflictFeedback] = useState<FeedbackMessage | null>(null);
  const [completeBusy, setCompleteBusy] = useState(false);
  const [completeFeedback, setCompleteFeedback] = useState<FeedbackMessage | null>(null);

  // Quick cross-lingual RAG search preview
  const [searchQuery, setSearchQuery] = useState("");
  const [searchLimit, setSearchLimit] = useState(5);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<RagSearchResult[] | null>(null);

  const loadConflicts = useCallback(async () => {
    setConflictsLoading(true);
    const res = await apiJson<{ conflicts: FactConflict[] }>(
      "api/v1/onboarding/conflicts?status=pending",
    );
    setConflictsLoading(false);
    if (res.ok && res.data) {
      setConflicts(res.data.conflicts);
    }
  }, []);

  const loadFacts = useCallback(async () => {
    const res = await apiJson<{ facts: ExtractedFact[]; total: number }>("api/v1/rag/facts");
    if (res.ok && res.data) {
      setFacts(res.data.facts);
    }
  }, []);

  const loadStatus = useCallback(async () => {
    setInitialLoading(true);
    setStatusError(null);

    const res = await apiJson<OnboardingStatus>("api/v1/onboarding/status");
    if (!res.ok || !res.data) {
      setStatusError(
        res.error ??
          (res.status === 0
            ? t("common.backendUnreachable")
            : t("onboarding.loadError")),
      );
      setInitialLoading(false);
      return;
    }

    setStatus(res.data);

    const questions = res.data.session?.questions ?? [];
    const firstOpenIndex = questions.findIndex((q) => !q.answered && !q.skipped);
    const initialIdx = firstOpenIndex >= 0 ? firstOpenIndex : 0;
    setActiveQuestionIndex(initialIdx);
    setAnswerText(questions[initialIdx]?.answer ?? "");

    await Promise.all([
      res.data.active_facts_count > 0 ? loadFacts() : Promise.resolve(),
      loadConflicts(),
    ]);

    setInitialLoading(false);
  }, [loadConflicts, loadFacts, t]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setUploadFeedback(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const lowerName = file.name.toLowerCase();
    const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
    if (!hasAllowedExt) {
      setSelectedFile(null);
      setUploadFeedback({ kind: "error", text: t("onboarding.unsupportedFormat") });
      return;
    }

    if (file.size === 0) {
      setSelectedFile(null);
      setUploadFeedback({ kind: "error", text: t("onboarding.emptyFile") });
      return;
    }

    if (file.size > MAX_CV_BYTES) {
      setSelectedFile(null);
      setUploadFeedback({ kind: "error", text: t("onboarding.fileTooLarge") });
      return;
    }

    setSelectedFile(file);
  }

  async function handleUploadCv(event: FormEvent) {
    event.preventDefault();
    setUploadFeedback(null);

    if (!selectedFile) {
      setUploadFeedback({ kind: "error", text: t("onboarding.selectFileFirst") });
      return;
    }

    const formData = new FormData();
    formData.append("file", selectedFile);

    setUploadBusy(true);
    const res = await apiJson<CvUploadResponse>("api/v1/onboarding/cv", {
      method: "POST",
      body: formData,
    });
    setUploadBusy(false);

    if (!res.ok || !res.data) {
      setUploadFeedback({
        kind: "error",
        text:
          res.error ??
          (res.status === 0
            ? t("common.backendUnreachable")
            : t("onboarding.uploadFailed")),
      });
      return;
    }

    const data = res.data;
    setUploadLlmUsed(data.llm_used);
    setFacts(data.extracted_facts);
    setUploadConflictsCount(data.new_conflicts.length);
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }

    setStatus((prev) =>
      prev
        ? {
            ...prev,
            has_base_cv: true,
            active_cv: data.cv,
            active_facts_count: Math.max(
              prev.active_facts_count,
              data.extracted_facts.length,
            ),
            pending_conflicts_count: prev.pending_conflicts_count + data.new_conflicts.length,
            session: data.session,
          }
        : prev,
    );

    const firstOpenIndex = data.session.questions.findIndex(
      (q) => !q.answered && !q.skipped,
    );
    setActiveQuestionIndex(firstOpenIndex >= 0 ? firstOpenIndex : 0);

    await Promise.all([loadFacts(), loadConflicts()]);

    setUploadFeedback({
      kind: "success",
      text: t("onboarding.uploadSuccess", {
        factsCount: data.extracted_facts.length,
        filename: data.cv.filename,
        questionsCount: data.session.questions.length,
      }),
    });
  }

  async function submitInterviewAnswer(skip: boolean) {
    const session = status?.session;
    const questions = session?.questions ?? [];
    const currentQuestion = questions[activeQuestionIndex];

    if (!session || !currentQuestion) {
      return;
    }

    setInterviewFeedback(null);
    const trimmed = answerText.trim();
    if (!skip && !trimmed) {
      setInterviewFeedback({
        kind: "error",
        text: t("onboarding.enterAnswerOrSkip"),
      });
      return;
    }

    setInterviewBusy(true);
    const res = await apiJson<InterviewAnswerResponse>(
      `api/v1/onboarding/interview/${session.id}/answer`,
      {
        method: "POST",
        body: JSON.stringify({
          question_id: currentQuestion.id,
          answer: skip ? "" : trimmed,
          skip,
        }),
      },
    );
    setInterviewBusy(false);

    if (!res.ok || !res.data) {
      setInterviewFeedback({
        kind: "error",
        text:
          res.error ??
          (res.status === 0
            ? t("common.backendUnreachable")
            : t("onboarding.saveAnswerFailed")),
      });
      return;
    }

    const data = res.data;
    setLastAnswerResult({
      addedFacts: data.added_facts,
      newConflictsCount: data.new_conflicts.length,
      llmUsed: data.llm_used,
    });

    setStatus((prev) =>
      prev
        ? {
            ...prev,
            session: data.session,
            active_facts_count: prev.active_facts_count + data.added_facts.length,
            pending_conflicts_count: prev.pending_conflicts_count + data.new_conflicts.length,
          }
        : prev,
    );

    if (skip) {
      setInterviewFeedback({
        kind: "success",
        text: t("onboarding.questionSkipped"),
      });
    } else if (data.new_conflicts.length > 0) {
      setInterviewFeedback({
        kind: "success",
        text: t("onboarding.answerSavedWithConflicts", {
          count: data.added_facts.length,
          conflicts: data.new_conflicts.length,
        }),
      });
    } else {
      setInterviewFeedback({
        kind: "success",
        text: t("onboarding.answerSaved", { count: data.added_facts.length }),
      });
    }

    const nextOpen = data.session.questions.findIndex(
      (q, idx) => idx > activeQuestionIndex && !q.answered && !q.skipped,
    );
    const anyOpen =
      nextOpen >= 0
        ? nextOpen
        : data.session.questions.findIndex((q) => !q.answered && !q.skipped);
    const targetIndex = anyOpen >= 0 ? anyOpen : activeQuestionIndex;
    setActiveQuestionIndex(targetIndex);
    setAnswerText(data.session.questions[targetIndex]?.answer ?? "");

    await Promise.all([loadFacts(), loadConflicts()]);
  }

  async function handleResolveConflict(
    conflictId: string,
    resolution: "keep_old" | "replace" | "keep_both",
  ) {
    setConflictFeedback(null);
    setResolvingId(conflictId);

    const note = contextNotes[conflictId]?.trim();
    const res = await apiJson<ResolveConflictResponse>(
      `api/v1/onboarding/conflicts/${conflictId}/resolve`,
      {
        method: "POST",
        body: JSON.stringify({
          resolution,
          ...(note ? { context_note: note } : {}),
        }),
      },
    );
    setResolvingId(null);

    if (!res.ok || !res.data) {
      setConflictFeedback({
        kind: "error",
        text:
          res.error ??
          (res.status === 0
            ? t("common.backendUnreachable")
            : t("onboarding.resolveFailed")),
      });
      return;
    }

    const data = res.data;
    setConflicts((prev) => prev.filter((item) => item.id !== conflictId));
    setStatus((prev) =>
      prev
        ? {
            ...prev,
            active_facts_count: data.active_facts_count,
            pending_conflicts_count: data.pending_conflicts_count,
            session: data.session ?? prev.session,
          }
        : prev,
    );

    const actionLabels: Record<typeof resolution, string> = {
      keep_old: t("onboarding.resolvedKeepOld"),
      replace: t("onboarding.resolvedReplace"),
      keep_both: t("onboarding.resolvedKeepBoth"),
    };
    setConflictFeedback({
      kind: "success",
      text: actionLabels[resolution],
    });
    await loadFacts();
  }

  async function handleCompleteOnboarding() {
    const sessionId = status?.session?.id;
    if (!sessionId) {
      return;
    }

    setCompleteFeedback(null);
    setCompleteBusy(true);
    const res = await apiJson<CompleteOnboardingResponse>(
      `api/v1/onboarding/complete/${sessionId}`,
      {
        method: "POST",
      },
    );
    setCompleteBusy(false);

    if (!res.ok || !res.data) {
      setCompleteFeedback({
        kind: "error",
        text:
          res.error ??
          (res.status === 0
            ? t("common.backendUnreachable")
            : t("onboarding.completeFailed")),
      });
      return;
    }

    setStatus((prev) =>
      prev
        ? {
            ...prev,
            session: res.data!.session,
            active_facts_count: res.data!.active_facts_count,
          }
        : prev,
    );
    setCompleteFeedback({
      kind: "success",
      text: t("onboarding.completeSuccess", { count: res.data.active_facts_count }),
    });
  }

  async function handleRagSearch(event: FormEvent) {
    event.preventDefault();
    setSearchError(null);

    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchError(t("onboarding.searchEmptyError"));
      return;
    }

    setSearchBusy(true);
    const res = await apiJson<RagSearchResponse>("api/v1/rag/search", {
      method: "POST",
      body: JSON.stringify({
        query: trimmed,
        limit: searchLimit,
      }),
    });
    setSearchBusy(false);

    if (!res.ok || !res.data) {
      setSearchError(
        res.error ??
          (res.status === 0
            ? t("common.backendUnreachable")
            : t("onboarding.searchFailed")),
      );
      return;
    }

    setSearchResults(res.data.results);
  }

  const questions = status?.session?.questions ?? [];
  const currentQuestion = questions[activeQuestionIndex] ?? null;
  const answeredOrSkippedCount = questions.filter((q) => q.answered || q.skipped).length;
  const pendingConflictsCount = conflicts.length;
  const activeFactsCount = status?.active_facts_count ?? facts.length;

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-between px-6 py-12">
      <div className="space-y-8">
        <TopNav />

        {/* Wizard Header & Stepper */}
        <section
          aria-label={t("onboarding.progressAria")}
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-medium text-white">{t("onboarding.title")}</h2>
              <p className="mt-1 text-xs text-slate-400">{t("onboarding.subtitle")}</p>
            </div>
            <span className="rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-200">
              {t("onboarding.stepOf", { step })}
            </span>
          </div>

          <nav
            aria-label={t("onboarding.stepsAria")}
            className="mt-5 grid gap-2 sm:grid-cols-4"
          >
            {STEPS.map((item) => {
              const isActive = step === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setStep(item.id);
                    if (item.id === 4) {
                      void loadConflicts();
                    }
                  }}
                  aria-current={isActive ? "step" : undefined}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                    isActive
                      ? "border-sky-500/50 bg-sky-500/15 text-sky-100"
                      : "border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700 hover:text-white"
                  }`}
                >
                  <span>{t(item.labelKey)}</span>
                  {item.id === 4 && pendingConflictsCount > 0 && (
                    <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                      {pendingConflictsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </section>

        {statusError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            {statusError}
          </div>
        )}

        {/* Step 1: LLM Check */}
        {step === 1 && (
          <section
            aria-label={t("onboarding.step1Title")}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-medium text-white">
                  {t("onboarding.step1Title")}
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  {t("onboarding.step1Desc")}
                </p>
              </div>
              {initialLoading ? (
                <span className="rounded-full border border-slate-600 bg-slate-700/40 px-2.5 py-0.5 text-xs font-medium text-slate-300">
                  {t("common.checking")}
                </span>
              ) : status?.llm_ready ? (
                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                  {t("onboarding.badgeReady")}
                </span>
              ) : (
                <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                  {t("onboarding.badgeActionNeeded")}
                </span>
              )}
            </div>

            {status?.vault_locked && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm text-amber-100"
              >
                {t("onboarding.vaultLockedPrefix")}{" "}
                <Link href="/settings" className="font-medium underline hover:text-white">
                  {t("onboarding.vaultLockedLink")}
                </Link>{" "}
                {t("onboarding.vaultLockedSuffix")}
              </div>
            )}

            {status && (
              <dl className="mt-4 divide-y divide-slate-800/80 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-slate-400">
                    {t("onboarding.activeProviderModel")}
                  </dt>
                  <dd className="font-mono text-xs text-slate-100">
                    {status.active_provider} / {status.active_model}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-slate-400">
                    {t("onboarding.localOllamaFallback")}
                  </dt>
                  <dd className="text-xs text-slate-200">
                    {status.fallback_to_ollama_on_exhausted
                      ? t("onboarding.ollamaFallbackEnabled", {
                          model: status.ollama_fallback_model || "qwen3:14b",
                        })
                      : t("common.disabled")}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-slate-400">{t("onboarding.indexedRagMemory")}</dt>
                  <dd className="text-xs text-slate-200">
                    {status.active_facts_count === 1
                      ? t("onboarding.atomicFactCount", { count: 1 })
                      : t("onboarding.atomicFactsCount", {
                          count: status.active_facts_count,
                        })}
                    {status.pending_conflicts_count > 0
                      ? status.pending_conflicts_count === 1
                        ? t("onboarding.pendingConflictSuffix", { count: 1 })
                        : t("onboarding.pendingConflictsSuffix", {
                            count: status.pending_conflicts_count,
                          })
                      : ""}
                  </dd>
                </div>
              </dl>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {status?.llm_ready ? (
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30"
                >
                  {t("onboarding.continueToBaseCv")} &rarr;
                </button>
              ) : (
                <Link
                  href="/settings"
                  className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30"
                >
                  {t("onboarding.configureInLlmVault")} &rarr;
                </Link>
              )}

              {status?.llm_ready && (
                <Link
                  href="/settings"
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
                >
                  {t("onboarding.vaultLockedLink")}
                </Link>
              )}

              <button
                type="button"
                onClick={() => void loadStatus()}
                disabled={initialLoading}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
              >
                {initialLoading ? t("common.checking") : t("onboarding.recheckStatus")}
              </button>
            </div>
          </section>
        )}

        {/* Step 2: Base CV Upload & Extracted Facts */}
        {step === 2 && (
          <section
            aria-label={t("onboarding.step2Title")}
            className="space-y-6 rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
          >
            <div className="border-b border-slate-800 pb-4">
              <h3 className="text-base font-medium text-white">
                {t("onboarding.step2Title")}
              </h3>
              <p className="mt-1 text-xs text-slate-400">{t("onboarding.step2Desc")}</p>
            </div>

            <FeedbackBanner feedback={uploadFeedback} />
            <LlmUsedBadge llmUsed={uploadLlmUsed} />

            {uploadConflictsCount > 0 && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100"
              >
                <span>
                  {t("onboarding.conflictsDetected", { count: uploadConflictsCount })}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStep(4);
                    void loadConflicts();
                  }}
                  className="rounded-md border border-amber-500/40 bg-amber-500/20 px-3 py-1 text-xs font-medium text-amber-100 hover:bg-amber-500/30"
                >
                  {t("onboarding.reviewConflicts")}
                </button>
              </div>
            )}

            <form
              onSubmit={handleUploadCv}
              className="space-y-4 rounded-lg border border-slate-800 bg-slate-950/50 p-4"
            >
              <div>
                <label
                  htmlFor="base-cv-file"
                  className="block text-xs font-medium text-slate-300"
                >
                  {t("onboarding.baseCvFileLabel")}
                </label>
                <input
                  ref={fileInputRef}
                  id="base-cv-file"
                  type="file"
                  accept=".pdf,.docx,.md,.txt"
                  onChange={handleFileChange}
                  disabled={uploadBusy}
                  className="mt-2 block w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 file:mr-3 file:rounded-md file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-100 hover:file:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                />
                {selectedFile && (
                  <p className="mt-1.5 text-xs text-slate-400">
                    {t("onboarding.selectedFile")}{" "}
                    <span className="text-slate-200">{selectedFile.name}</span> (
                    {formatFileSize(selectedFile.size)})
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={uploadBusy || !selectedFile}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {uploadBusy
                    ? t("onboarding.extractingFacts")
                    : t("onboarding.uploadAndIndex")}
                </button>
                {(status?.has_base_cv || status?.session) && (
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 transition hover:bg-slate-700"
                  >
                    {t("onboarding.continueToInterview")} &rarr;
                  </button>
                )}
              </div>
            </form>

            {/* Active CV Metadata */}
            {status?.active_cv && (
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  {t("onboarding.activeBaseCv")}
                </h4>
                <div className="mt-2 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <div className="text-xs text-slate-400">
                      {t("onboarding.filename")}
                    </div>
                    <div className="mt-0.5 truncate font-medium text-slate-100">
                      {status.active_cv.filename}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">
                      {t("onboarding.detectedLanguage")}
                    </div>
                    <div className="mt-0.5 font-mono text-xs uppercase text-slate-200">
                      {status.active_cv.detected_language}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">
                      {t("onboarding.fileSize")}
                    </div>
                    <div className="mt-0.5 text-slate-200">
                      {formatFileSize(status.active_cv.file_size_bytes)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">
                      {t("onboarding.uploadedAt")}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-slate-200">
                      {formatLocalTimestamp(status.active_cv.created_at) ?? "—"}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Extracted Atomic Facts */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-medium text-slate-200">
                  {t("onboarding.extractedFactsTitle", { count: facts.length })}
                </h4>
              </div>

              {facts.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-800 px-4 py-6 text-center text-sm text-slate-400">
                  {t("onboarding.noFactsYet")}
                </p>
              ) : (
                <ul className="space-y-2">
                  {facts.map((fact) => (
                    <li
                      key={fact.id}
                      className="flex flex-col gap-1.5 rounded-lg border border-slate-800 bg-slate-950/50 p-3.5 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="space-y-1">
                        <span className="inline-flex rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-200">
                          {formatCategory(fact.category)}
                        </span>
                        <p className="text-sm text-slate-100">{fact.content}</p>
                        {fact.context_note && (
                          <p className="text-xs text-slate-400">
                            {t("onboarding.notePrefix")} {fact.context_note}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-slate-500">
                        {fact.source}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}

        {/* Step 3: Agent 0 Gap Interview */}
        {step === 3 && (
          <section
            aria-label={t("onboarding.step3Title")}
            className="space-y-6 rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-medium text-white">
                  {t("onboarding.step3Title")}
                </h3>
                <p className="mt-1 text-xs text-slate-400">{t("onboarding.step3Desc")}</p>
              </div>
              {questions.length > 0 && (
                <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs text-slate-200">
                  {t("onboarding.completedProgress", {
                    done: answeredOrSkippedCount,
                    total: questions.length,
                  })}
                </span>
              )}
            </div>

            <FeedbackBanner feedback={interviewFeedback} />

            {lastAnswerResult && (
              <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-sm">
                <LlmUsedBadge llmUsed={lastAnswerResult.llmUsed} />
                {lastAnswerResult.addedFacts.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-emerald-300">
                      {t("onboarding.newlyExtractedFacts", {
                        count: lastAnswerResult.addedFacts.length,
                      })}
                    </p>
                    <ul className="space-y-1 text-xs text-slate-200">
                      {lastAnswerResult.addedFacts.map((fact) => (
                        <li key={fact.id} className="flex items-start gap-2">
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-sky-200">
                            {formatCategory(fact.category)}
                          </span>
                          <span>{fact.content}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {lastAnswerResult.newConflictsCount > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
                    <span>
                      {t("onboarding.newConflictsDetected", {
                        count: lastAnswerResult.newConflictsCount,
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStep(4);
                        void loadConflicts();
                      }}
                      className="font-medium underline hover:text-white"
                    >
                      {t("onboarding.goToConflicts")} &rarr;
                    </button>
                  </div>
                )}
              </div>
            )}

            {!status?.session || questions.length === 0 ? (
              <div className="space-y-3 rounded-lg border border-dashed border-slate-800 p-6 text-center">
                <p className="text-sm text-slate-300">{t("onboarding.noQuestionsYet")}</p>
                <div className="flex justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 hover:bg-sky-500/30"
                  >
                    {t("onboarding.goToBaseCvUpload")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStep(4);
                      void loadConflicts();
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
                  >
                    {t("onboarding.continueToStep4")} &rarr;
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Question switcher pills */}
                <div className="flex flex-wrap gap-1.5">
                  {questions.map((q, index) => {
                    const isCurrent = index === activeQuestionIndex;
                    const done = q.answered || q.skipped;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          setActiveQuestionIndex(index);
                          setAnswerText(q.answer ?? "");
                          setInterviewFeedback(null);
                        }}
                        className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                          isCurrent
                            ? "border-sky-500/50 bg-sky-500/20 text-sky-100"
                            : done
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                        }`}
                      >
                        {t("onboarding.qShort", { num: index + 1 })}
                        {q.answered
                          ? ` ${t("onboarding.answeredTag")}`
                          : q.skipped
                            ? ` ${t("onboarding.skippedTag")}`
                            : ""}
                      </button>
                    );
                  })}
                </div>

                {currentQuestion && (
                  <div className="space-y-4 rounded-lg border border-slate-800 bg-slate-950/60 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-slate-400">
                          {t("onboarding.questionOf", {
                            current: activeQuestionIndex + 1,
                            total: questions.length,
                          })}
                        </span>
                        <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-200">
                          {formatCategory(currentQuestion.category)}
                        </span>
                      </div>
                      {currentQuestion.answered && (
                        <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          {t("onboarding.answered")}
                        </span>
                      )}
                      {currentQuestion.skipped && (
                        <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                          {t("onboarding.skipped")}
                        </span>
                      )}
                    </div>

                    <p className="text-base font-medium text-white">
                      {currentQuestion.question}
                    </p>
                    <p className="text-xs text-slate-400">
                      {t("onboarding.whyAgentAsked")} {currentQuestion.rationale}
                    </p>

                    <div>
                      <label
                        htmlFor="interview-answer"
                        className="block text-xs font-medium text-slate-300"
                      >
                        {t("onboarding.yourAnswer")}
                      </label>
                      <textarea
                        id="interview-answer"
                        rows={4}
                        value={answerText}
                        onChange={(e) => setAnswerText(e.target.value)}
                        disabled={interviewBusy}
                        placeholder={t("onboarding.answerPlaceholder")}
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-50"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={interviewBusy}
                          onClick={() => void submitInterviewAnswer(false)}
                          className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {interviewBusy
                            ? t("common.saving")
                            : currentQuestion.answered
                              ? t("onboarding.updateAnswer")
                              : t("onboarding.saveAnswer")}
                        </button>
                        <button
                          type="button"
                          disabled={interviewBusy}
                          onClick={() => void submitInterviewAnswer(true)}
                          className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {t("onboarding.skipQuestion")}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setStep(4);
                          void loadConflicts();
                        }}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-800 hover:text-white"
                      >
                        {t("onboarding.continueToConflicts")} &rarr;
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Step 4: Conflict Resolution, Completion & Cross-Lingual RAG Search */}
        {step === 4 && (
          <div className="space-y-6">
            <section
              aria-label={t("onboarding.step4Title")}
              className="space-y-5 rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h3 className="text-base font-medium text-white">
                    {t("onboarding.step4Title")}
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    {t("onboarding.step4Desc")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadConflicts()}
                  disabled={conflictsLoading}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
                >
                  {conflictsLoading
                    ? t("common.refreshing")
                    : t("onboarding.refreshConflicts")}
                </button>
              </div>

              <FeedbackBanner feedback={conflictFeedback} />
              <FeedbackBanner feedback={completeFeedback} />

              {conflicts.length > 0 ? (
                <div className="space-y-4">
                  {conflicts.map((conflict) => {
                    const isBusy = resolvingId === conflict.id;
                    return (
                      <article
                        key={conflict.id}
                        className="space-y-4 rounded-lg border border-amber-500/30 bg-slate-950/70 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 font-medium text-amber-200">
                              {t("onboarding.similarity", {
                                pct: formatSimilarity(conflict.similarity_score),
                              })}
                            </span>
                            <span className="text-slate-400">
                              {t("onboarding.detected", {
                                ts:
                                  formatLocalTimestamp(conflict.created_at) ??
                                  t("onboarding.recently"),
                              })}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-slate-500">
                            {t("onboarding.source", { source: conflict.candidate_source })}
                          </span>
                        </div>

                        <p className="rounded-md border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs text-slate-300">
                          <span className="font-medium text-slate-200">
                            {t("onboarding.agent0Note")}
                          </span>{" "}
                          {conflict.reason}
                        </p>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                                {t("onboarding.existingFact")}
                              </span>
                              <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                                {formatCategory(conflict.existing_fact.category)}
                              </span>
                            </div>
                            <p className="mt-2 text-sm text-slate-100">
                              {conflict.existing_fact.content}
                            </p>
                            {conflict.existing_fact.context_note && (
                              <p className="mt-1.5 text-xs text-slate-400">
                                {t("onboarding.notePrefix")}{" "}
                                {conflict.existing_fact.context_note}
                              </p>
                            )}
                          </div>

                          <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold uppercase tracking-wide text-sky-300">
                                {t("onboarding.newCandidateFact")}
                              </span>
                              <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] text-sky-200">
                                {formatCategory(conflict.candidate_category)}
                              </span>
                            </div>
                            <p className="mt-2 text-sm text-slate-100">
                              {conflict.candidate_content}
                            </p>
                          </div>
                        </div>

                        <div>
                          <label
                            htmlFor={`context-note-${conflict.id}`}
                            className="block text-xs font-medium text-slate-300"
                          >
                            {t("onboarding.contextNoteLabel")}
                          </label>
                          <input
                            id={`context-note-${conflict.id}`}
                            type="text"
                            maxLength={255}
                            value={contextNotes[conflict.id] ?? ""}
                            onChange={(e) =>
                              setContextNotes((prev) => ({
                                ...prev,
                                [conflict.id]: e.target.value,
                              }))
                            }
                            placeholder={t("onboarding.contextNotePlaceholder")}
                            disabled={isBusy}
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-50"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleResolveConflict(conflict.id, "keep_old")
                            }
                            className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-medium text-slate-100 transition hover:bg-slate-700 disabled:opacity-50"
                          >
                            {t("onboarding.keepExisting")}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleResolveConflict(conflict.id, "replace")
                            }
                            className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-3.5 py-1.5 text-xs font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:opacity-50"
                          >
                            {t("onboarding.replaceWithNew")}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleResolveConflict(conflict.id, "keep_both")
                            }
                            className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                          >
                            {t("onboarding.keepBoth")}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-medium text-emerald-100">
                        {t("onboarding.ragMemoryReady", { count: activeFactsCount })}
                      </h4>
                      {status?.session?.status === "completed" && (
                        <span className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
                          {t("onboarding.completedBadge")}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-emerald-200/80">
                      {status?.session?.status === "completed" && status.session.updated_at
                        ? t("onboarding.completedAt", {
                            ts: formatLocalTimestamp(status.session.updated_at) ?? "—",
                          })
                        : t("onboarding.zeroConflicts")}
                    </p>
                  </div>

                  {status?.session && status.session.status !== "completed" && (
                    <button
                      type="button"
                      disabled={completeBusy}
                      onClick={() => void handleCompleteOnboarding()}
                      className="rounded-lg border border-emerald-400/50 bg-emerald-500/25 px-4 py-2 text-sm font-medium text-emerald-50 transition hover:bg-emerald-500/35 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {completeBusy
                        ? t("onboarding.finishing")
                        : t("onboarding.finishOnboarding")}
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Cross-Lingual RAG Search Preview */}
            <section
              aria-label={t("onboarding.searchTitle")}
              className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
            >
              <div className="border-b border-slate-800 pb-4">
                <h3 className="text-base font-medium text-white">
                  {t("onboarding.searchTitle")}
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  {t("onboarding.searchDesc")}
                </p>
              </div>

              <form onSubmit={handleRagSearch} className="flex flex-wrap items-end gap-3">
                <div className="min-w-[240px] flex-1">
                  <label
                    htmlFor="rag-search-query"
                    className="block text-xs font-medium text-slate-300"
                  >
                    {t("onboarding.searchQueryLabel")}
                  </label>
                  <input
                    id="rag-search-query"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t("onboarding.searchQueryPlaceholder")}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="w-24">
                  <label
                    htmlFor="rag-search-limit"
                    className="block text-xs font-medium text-slate-300"
                  >
                    {t("onboarding.topK")}
                  </label>
                  <select
                    id="rag-search-limit"
                    value={searchLimit}
                    onChange={(e) => setSearchLimit(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                  >
                    <option value={3}>3</option>
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={searchBusy}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {searchBusy ? t("common.searching") : t("onboarding.searchMemory")}
                </button>
              </form>

              {searchError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200"
                >
                  {searchError}
                </div>
              )}

              {searchResults !== null && (
                <div className="space-y-2">
                  {searchResults.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-800 px-4 py-5 text-center text-sm text-slate-400">
                      {t("onboarding.noSearchMatches")}
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {searchResults.map((item) => (
                        <li
                          key={item.id}
                          className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-200">
                                {formatCategory(item.category)}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {item.source}
                              </span>
                            </div>
                            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
                              {t("onboarding.matchBadge", {
                                pct: formatSimilarity(item.similarity_score),
                              })}
                            </span>
                          </div>
                          <p className="mt-2 text-sm text-slate-100">{item.content}</p>
                          {item.context_note && (
                            <p className="mt-1 text-xs text-slate-400">
                              {t("onboarding.notePrefix")} {item.context_note}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      <footer className="mt-10 border-t border-slate-800/80 pt-5 text-xs text-slate-500">
        {t("common.footerPrivacy")}
      </footer>
    </main>
  );
}
