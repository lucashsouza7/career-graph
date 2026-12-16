"use client";

import Link from "next/link";
import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { TopNav } from "@/components/top-nav";
import { formatFileSize, formatLocalTimestamp } from "@/lib/format";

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

const STEPS: ReadonlyArray<{ id: WizardStep; label: string }> = [
  { id: 1, label: "1. LLM Check" },
  { id: 2, label: "2. Base CV" },
  { id: 3, label: "3. Gap Interview" },
  { id: 4, label: "4. Conflicts & Ready" },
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
      error: "Could not reach the backend API. Check that the backend container is running.",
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
  if (!llmUsed) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-300">
      <span>
        Model used:{" "}
        <code className="font-mono text-slate-100">
          {llmUsed.provider} / {llmUsed.model}
        </code>
      </span>
      {llmUsed.used_ollama_fallback && (
        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-200">
          Local Ollama fallback used
        </span>
      )}
    </div>
  );
}

export function OnboardingWizard() {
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
      setStatusError(res.error ?? "Could not load onboarding status.");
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
  }, [loadConflicts, loadFacts]);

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
      setUploadFeedback({
        kind: "error",
        text: "Unsupported file format. Choose a .pdf, .docx, .md, or .txt file.",
      });
      return;
    }

    if (file.size === 0) {
      setSelectedFile(null);
      setUploadFeedback({
        kind: "error",
        text: "The selected file is empty. Choose a non-empty CV file.",
      });
      return;
    }

    if (file.size > MAX_CV_BYTES) {
      setSelectedFile(null);
      setUploadFeedback({
        kind: "error",
        text: "File exceeds the 10 MB limit. Upload a smaller CV file.",
      });
      return;
    }

    setSelectedFile(file);
  }

  async function handleUploadCv(event: FormEvent) {
    event.preventDefault();
    setUploadFeedback(null);

    if (!selectedFile) {
      setUploadFeedback({
        kind: "error",
        text: "Select a CV file (.pdf, .docx, .md, or .txt) before uploading.",
      });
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
        text: res.error ?? "Could not upload and index the CV.",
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
      text: `Indexed ${data.extracted_facts.length} atomic fact${data.extracted_facts.length === 1 ? "" : "s"} from ${data.cv.filename} and generated ${data.session.questions.length} follow-up question${data.session.questions.length === 1 ? "" : "s"}.`,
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
        text: "Enter an answer or click Skip Question.",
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
        text: res.error ?? "Could not save your answer.",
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
        text: "Question skipped.",
      });
    } else {
      setInterviewFeedback({
        kind: "success",
        text: `Saved answer: ${data.added_facts.length} new fact${data.added_facts.length === 1 ? "" : "s"} indexed${
          data.new_conflicts.length > 0
            ? `, ${data.new_conflicts.length} conflict${data.new_conflicts.length === 1 ? "" : "s"} flagged for review`
            : ""
        }.`,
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
        text: res.error ?? "Could not resolve conflict.",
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
      keep_old: "Kept existing fact.",
      replace: "Replaced existing fact with the new candidate.",
      keep_both: "Kept both facts in RAG memory.",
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
        text: res.error ?? "Could not finish onboarding.",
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
      text: `Onboarding completed. ${res.data.active_facts_count} atomic facts are ready for CV generation.`,
    });
  }

  async function handleRagSearch(event: FormEvent) {
    event.preventDefault();
    setSearchError(null);

    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchError("Enter a search query in English or Portuguese.");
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
      setSearchError(res.error ?? "RAG search failed.");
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
          aria-label="Onboarding progress"
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-medium text-white">Onboarding Wizard</h2>
              <p className="mt-1 text-xs text-slate-400">
                Build your local career memory in four steps with Agent 0.
              </p>
            </div>
            <span className="rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-medium text-slate-200">
              Step {step} of 4
            </span>
          </div>

          <nav
            aria-label="Onboarding steps"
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
                  <span>{item.label}</span>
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
            aria-label="Step 1: LLM Check"
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-medium text-white">
                  Step 1: Verify LLM Provider
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Agent 0 needs an active cloud API key or a local Ollama route before
                  extracting facts from your CV.
                </p>
              </div>
              {initialLoading ? (
                <span className="rounded-full border border-slate-600 bg-slate-700/40 px-2.5 py-0.5 text-xs font-medium text-slate-300">
                  Checking...
                </span>
              ) : status?.llm_ready ? (
                <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                  Ready
                </span>
              ) : (
                <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                  Action needed
                </span>
              )}
            </div>

            {status?.vault_locked && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm text-amber-100"
              >
                Your local vault is locked. Unlock it in{" "}
                <Link href="/settings" className="font-medium underline hover:text-white">
                  LLM &amp; Vault Settings
                </Link>{" "}
                so Agent 0 can read your encrypted API keys.
              </div>
            )}

            {status && (
              <dl className="mt-4 divide-y divide-slate-800/80 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-slate-400">Active Provider &amp; Model</dt>
                  <dd className="font-mono text-xs text-slate-100">
                    {status.active_provider} / {status.active_model}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-slate-400">Local Ollama Fallback</dt>
                  <dd className="text-xs text-slate-200">
                    {status.fallback_to_ollama_on_exhausted
                      ? `Enabled (${status.ollama_fallback_model || "qwen3:14b"})`
                      : "Disabled"}
                  </dd>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="text-slate-400">Indexed RAG Memory</dt>
                  <dd className="text-xs text-slate-200">
                    {status.active_facts_count} atomic fact
                    {status.active_facts_count === 1 ? "" : "s"}
                    {status.pending_conflicts_count > 0
                      ? ` · ${status.pending_conflicts_count} pending conflict${status.pending_conflicts_count === 1 ? "" : "s"}`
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
                  Continue to Base CV &rarr;
                </button>
              ) : (
                <Link
                  href="/settings"
                  className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30"
                >
                  Configure in LLM &amp; Vault &rarr;
                </Link>
              )}

              {status?.llm_ready && (
                <Link
                  href="/settings"
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
                >
                  LLM &amp; Vault Settings
                </Link>
              )}

              <button
                type="button"
                onClick={() => void loadStatus()}
                disabled={initialLoading}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
              >
                {initialLoading ? "Checking..." : "Re-check Status"}
              </button>
            </div>
          </section>
        )}

        {/* Step 2: Base CV Upload & Extracted Facts */}
        {step === 2 && (
          <section
            aria-label="Step 2: Base CV Upload"
            className="space-y-6 rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
          >
            <div className="border-b border-slate-800 pb-4">
              <h3 className="text-base font-medium text-white">
                Step 2: Upload Base CV
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Upload your resume in PDF, DOCX, Markdown, or plain text (max 10 MB).
                Agent 0 extracts atomic career facts and indexes them locally in PostgreSQL
                pgvector.
              </p>
            </div>

            <FeedbackBanner feedback={uploadFeedback} />
            <LlmUsedBadge llmUsed={uploadLlmUsed} />

            {uploadConflictsCount > 0 && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-100"
              >
                <span>
                  {uploadConflictsCount} conflicting fact
                  {uploadConflictsCount === 1 ? " was" : "s were"} detected against your
                  existing memory.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStep(4);
                    void loadConflicts();
                  }}
                  className="rounded-md border border-amber-500/40 bg-amber-500/20 px-3 py-1 text-xs font-medium text-amber-100 hover:bg-amber-500/30"
                >
                  Review Conflicts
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
                  Base CV File (.pdf, .docx, .md, .txt &mdash; max 10 MB)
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
                    Selected: <span className="text-slate-200">{selectedFile.name}</span>{" "}
                    ({formatFileSize(selectedFile.size)})
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={uploadBusy || !selectedFile}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {uploadBusy ? "Extracting facts with Agent 0..." : "Upload & Index CV"}
                </button>
                {(status?.has_base_cv || status?.session) && (
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-100 transition hover:bg-slate-700"
                  >
                    Continue to Gap Interview &rarr;
                  </button>
                )}
              </div>
            </form>

            {/* Active CV Metadata */}
            {status?.active_cv && (
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Active Base CV
                </h4>
                <div className="mt-2 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <div className="text-xs text-slate-400">Filename</div>
                    <div className="mt-0.5 truncate font-medium text-slate-100">
                      {status.active_cv.filename}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Detected Language</div>
                    <div className="mt-0.5 font-mono text-xs uppercase text-slate-200">
                      {status.active_cv.detected_language}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">File Size</div>
                    <div className="mt-0.5 text-slate-200">
                      {formatFileSize(status.active_cv.file_size_bytes)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">Uploaded At</div>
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
                  Extracted Atomic Facts ({facts.length})
                </h4>
              </div>

              {facts.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-800 px-4 py-6 text-center text-sm text-slate-400">
                  No career facts indexed yet. Upload your base CV above to extract facts.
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
                            Note: {fact.context_note}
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
            aria-label="Step 3: Agent 0 Gap Interview"
            className="space-y-6 rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-medium text-white">
                  Step 3: Agent 0 Gap Interview
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Fill in missing metrics, scope, or technical details so future tailored
                  CVs stay accurate.
                </p>
              </div>
              {questions.length > 0 && (
                <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs text-slate-200">
                  {answeredOrSkippedCount} / {questions.length} completed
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
                      Newly extracted facts ({lastAnswerResult.addedFacts.length}):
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
                      {lastAnswerResult.newConflictsCount} new conflict
                      {lastAnswerResult.newConflictsCount === 1 ? "" : "s"} detected.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStep(4);
                        void loadConflicts();
                      }}
                      className="font-medium underline hover:text-white"
                    >
                      Go to Conflict Resolution &rarr;
                    </button>
                  </div>
                )}
              </div>
            )}

            {!status?.session || questions.length === 0 ? (
              <div className="space-y-3 rounded-lg border border-dashed border-slate-800 p-6 text-center">
                <p className="text-sm text-slate-300">
                  No interview questions are active yet. Upload your base CV in Step 2 to
                  start the Agent 0 interview.
                </p>
                <div className="flex justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 hover:bg-sky-500/30"
                  >
                    Go to Base CV Upload
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStep(4);
                      void loadConflicts();
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
                  >
                    Continue to Step 4 &rarr;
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
                        Q{index + 1}
                        {q.answered ? " (Answered)" : q.skipped ? " (Skipped)" : ""}
                      </button>
                    );
                  })}
                </div>

                {currentQuestion && (
                  <div className="space-y-4 rounded-lg border border-slate-800 bg-slate-950/60 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-slate-400">
                          Question {activeQuestionIndex + 1} of {questions.length}
                        </span>
                        <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-200">
                          {formatCategory(currentQuestion.category)}
                        </span>
                      </div>
                      {currentQuestion.answered && (
                        <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          Answered
                        </span>
                      )}
                      {currentQuestion.skipped && (
                        <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                          Skipped
                        </span>
                      )}
                    </div>

                    <p className="text-base font-medium text-white">
                      {currentQuestion.question}
                    </p>
                    <p className="text-xs text-slate-400">
                      Why Agent 0 asked: {currentQuestion.rationale}
                    </p>

                    <div>
                      <label
                        htmlFor="interview-answer"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Your Answer
                      </label>
                      <textarea
                        id="interview-answer"
                        rows={4}
                        value={answerText}
                        onChange={(e) => setAnswerText(e.target.value)}
                        disabled={interviewBusy}
                        placeholder="Share concrete numbers, tools, team size, or outcomes..."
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
                            ? "Saving..."
                            : currentQuestion.answered
                              ? "Update Answer"
                              : "Save Answer"}
                        </button>
                        <button
                          type="button"
                          disabled={interviewBusy}
                          onClick={() => void submitInterviewAnswer(true)}
                          className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Skip Question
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
                        Continue to Conflict Resolution &rarr;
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
              aria-label="Step 4: Conflict Resolution and Ready"
              className="space-y-5 rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <h3 className="text-base font-medium text-white">
                    Step 4: Conflict Resolution &amp; Ready
                  </h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Resolve any conflicting facts detected by Agent 0, then finish
                    onboarding.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadConflicts()}
                  disabled={conflictsLoading}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
                >
                  {conflictsLoading ? "Refreshing..." : "Refresh Conflicts"}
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
                              {formatSimilarity(conflict.similarity_score)} similarity
                            </span>
                            <span className="text-slate-400">
                              Detected{" "}
                              {formatLocalTimestamp(conflict.created_at) ?? "recently"}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-slate-500">
                            Source: {conflict.candidate_source}
                          </span>
                        </div>

                        <p className="rounded-md border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs text-slate-300">
                          <span className="font-medium text-slate-200">
                            Agent 0 note:
                          </span>{" "}
                          {conflict.reason}
                        </p>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                                Existing Fact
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
                                Note: {conflict.existing_fact.context_note}
                              </p>
                            )}
                          </div>

                          <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold uppercase tracking-wide text-sky-300">
                                New Candidate Fact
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
                            Optional Context Note (for Keep Both)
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
                            placeholder='e.g. "2022 role vs 2024 role"'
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
                            Keep Existing
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleResolveConflict(conflict.id, "replace")
                            }
                            className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-3.5 py-1.5 text-xs font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:opacity-50"
                          >
                            Replace with New
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleResolveConflict(conflict.id, "keep_both")
                            }
                            className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                          >
                            Keep Both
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
                        RAG Memory Ready &mdash; {activeFactsCount} atomic fact
                        {activeFactsCount === 1 ? "" : "s"} indexed
                      </h4>
                      {status?.session?.status === "completed" && (
                        <span className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
                          Completed
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-emerald-200/80">
                      {status?.session?.status === "completed" && status.session.updated_at
                        ? `Completed at ${formatLocalTimestamp(status.session.updated_at) ?? "—"}.`
                        : "Zero pending conflicts remain."}
                    </p>
                  </div>

                  {status?.session && status.session.status !== "completed" && (
                    <button
                      type="button"
                      disabled={completeBusy}
                      onClick={() => void handleCompleteOnboarding()}
                      className="rounded-lg border border-emerald-400/50 bg-emerald-500/25 px-4 py-2 text-sm font-medium text-emerald-50 transition hover:bg-emerald-500/35 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {completeBusy ? "Finishing..." : "Finish Onboarding"}
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Cross-Lingual RAG Search Preview */}
            <section
              aria-label="Cross-Lingual RAG Search"
              className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
            >
              <div className="border-b border-slate-800 pb-4">
                <h3 className="text-base font-medium text-white">
                  Cross-Lingual RAG Search Preview
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Test semantic retrieval across English and Portuguese queries against
                  your indexed career facts.
                </p>
              </div>

              <form onSubmit={handleRagSearch} className="flex flex-wrap items-end gap-3">
                <div className="min-w-[240px] flex-1">
                  <label
                    htmlFor="rag-search-query"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Search Query (EN or PT)
                  </label>
                  <input
                    id="rag-search-query"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder='e.g. "Python backend leadership" or "liderança técnica em Python"'
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </div>

                <div className="w-24">
                  <label
                    htmlFor="rag-search-limit"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Top K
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
                  {searchBusy ? "Searching..." : "Search Memory"}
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
                      No matching facts found. Upload a CV or answer interview questions
                      first.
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
                              {formatSimilarity(item.similarity_score)} match
                            </span>
                          </div>
                          <p className="mt-2 text-sm text-slate-100">{item.content}</p>
                          {item.context_note && (
                            <p className="mt-1 text-xs text-slate-400">
                              Note: {item.context_note}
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
        Local-first privacy: resumes, RAG memory, and API keys stay on your machine.
      </footer>
    </main>
  );
}
