"use client";

import { FormEvent, useMemo, useState } from "react";

export type HitlType = "manual_paste" | "novel_question" | "rag_conflict";

export interface NovelQuestionItem {
  id: string;
  skill: string;
  question: string;
  rationale: string;
}

export interface RagConflictItem {
  conflictId: string;
  existingFact: string;
  newFact: string;
  reason: string;
  similarity: number | null;
}

export interface ManualPasteSubmission {
  raw_text: string;
  title: string | null;
  company: string | null;
  location: string | null;
}

export interface NovelAnswerSubmission {
  answers: Array<{
    question_id: string;
    answer: string;
    skipped: boolean;
  }>;
}

export interface ConflictResolutionSubmission {
  resolutions: Array<{
    conflict_id: string;
    resolution: "keep_old" | "replace" | "keep_both";
    context_note: string | null;
  }>;
}

interface HitlCardProps {
  hitlType: HitlType;
  payload: Record<string, unknown> | null | undefined;
  submitting: boolean;
  skipping: boolean;
  error: string | null;
  onSubmitManualPaste: (body: ManualPasteSubmission) => Promise<void>;
  onSubmitAnswers: (body: NovelAnswerSubmission) => Promise<void>;
  onSubmitConflictResolutions: (body: ConflictResolutionSubmission) => Promise<void>;
  onSkip: () => Promise<void>;
}

const MIN_MANUAL_PASTE_CHARS = 40;
const MAX_MANUAL_PASTE_CHARS = 100_000;
const MAX_ANSWER_CHARS = 6_000;

function readString(record: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return "";
}

function readNumber(record: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
  }
  return null;
}

function parseQuestions(payload: Record<string, unknown> | null | undefined): NovelQuestionItem[] {
  if (!payload || !Array.isArray(payload.questions)) {
    return [];
  }
  return payload.questions
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((entry, index) => ({
      id: readString(entry, "id", "question_id") || `q${index + 1}`,
      skill: readString(entry, "skill") || "Required skill",
      question: readString(entry, "question") || "Describe your experience with this requirement.",
      rationale: readString(entry, "rationale"),
    }));
}

function parseConflicts(payload: Record<string, unknown> | null | undefined): RagConflictItem[] {
  if (!payload || !Array.isArray(payload.conflicts)) {
    return [];
  }
  return payload.conflicts
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === "object"))
    .map((entry, index) => {
      const existingObj =
        entry.existing_fact && typeof entry.existing_fact === "object"
          ? (entry.existing_fact as Record<string, unknown>)
          : null;
      const existingFact =
        (existingObj ? readString(existingObj, "content") : "") ||
        readString(entry, "existing_fact_text", "existing_fact", "old_fact_text", "old_fact") ||
        "Existing career fact";
      const newFact =
        readString(
          entry,
          "candidate_content",
          "new_fact_text",
          "new_fact",
          "candidate_fact_text",
          "candidate_fact",
        ) || "New fact from your answer";

      return {
        conflictId: readString(entry, "conflict_id", "id") || `conflict-${index + 1}`,
        existingFact,
        newFact,
        reason: readString(entry, "reason", "explanation") || "Potential overlap or contradiction detected.",
        similarity: readNumber(entry, "similarity_score", "similarity"),
      };
    });
}

export function HitlCard({
  hitlType,
  payload,
  submitting,
  skipping,
  error,
  onSubmitManualPaste,
  onSubmitAnswers,
  onSubmitConflictResolutions,
  onSkip,
}: HitlCardProps) {
  const safePayload = useMemo(() => payload ?? {}, [payload]);

  // Mode 1: manual_paste
  const [rawText, setRawText] = useState("");
  const [title, setTitle] = useState(() => readString(safePayload, "title"));
  const [company, setCompany] = useState(() => readString(safePayload, "company"));
  const [location, setLocation] = useState(() => readString(safePayload, "location"));
  const [localError, setLocalError] = useState<string | null>(null);

  // Mode 2: novel_question
  const questions = useMemo(() => parseQuestions(safePayload), [safePayload]);
  const [answersById, setAnswersById] = useState<Record<string, string>>({});
  const [skippedById, setSkippedById] = useState<Record<string, boolean>>({});

  // Mode 3: rag_conflict
  const conflicts = useMemo(() => parseConflicts(safePayload), [safePayload]);
  const [resolutionsById, setResolutionsById] = useState<
    Record<string, "keep_old" | "replace" | "keep_both">
  >({});
  const [contextNotesById, setContextNotesById] = useState<Record<string, string>>({});

  const busy = submitting || skipping;
  const displayError = localError || error;

  async function handleManualPasteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = rawText.trim();
    if (trimmed.length < MIN_MANUAL_PASTE_CHARS) {
      setLocalError(`Paste at least ${MIN_MANUAL_PASTE_CHARS} characters of the job description.`);
      return;
    }
    if (trimmed.length > MAX_MANUAL_PASTE_CHARS) {
      setLocalError(`Job description must be ${MAX_MANUAL_PASTE_CHARS.toLocaleString("en-US")} characters or fewer.`);
      return;
    }
    setLocalError(null);
    await onSubmitManualPaste({
      raw_text: trimmed,
      title: title.trim() || null,
      company: company.trim() || null,
      location: location.trim() || null,
    });
  }

  async function handleAnswersSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entries = questions.map((item) => {
      const skipped = Boolean(skippedById[item.id]);
      const answer = (answersById[item.id] ?? "").trim();
      return { question_id: item.id, answer, skipped };
    });

    for (const entry of entries) {
      if (!entry.skipped && entry.answer.length === 0) {
        setLocalError("Answer each question or mark it as skipped before resuming.");
        return;
      }
      if (entry.answer.length > MAX_ANSWER_CHARS) {
        setLocalError(`Each answer must be ${MAX_ANSWER_CHARS.toLocaleString("en-US")} characters or fewer.`);
        return;
      }
    }

    setLocalError(null);
    await onSubmitAnswers({ answers: entries });
  }

  async function handleConflictsSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const resolutions = conflicts.map((conflict) => {
      const resolution = resolutionsById[conflict.conflictId] ?? "keep_old";
      const note = (contextNotesById[conflict.conflictId] ?? "").trim();
      return {
        conflict_id: conflict.conflictId,
        resolution,
        context_note: resolution === "keep_both" && note ? note : null,
      };
    });

    setLocalError(null);
    await onSubmitConflictResolutions({ resolutions });
  }

  if (hitlType === "manual_paste") {
    const blockReason =
      readString(safePayload, "block_reason", "reason") ||
      "Automatic extraction was blocked by this job board. Paste the job description below to continue.";

    return (
      <section
        aria-label="Manual job paste required"
        className="mt-4 rounded-xl border border-amber-500/40 bg-amber-950/20 p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-200">
              Action Required · Manual Paste
            </span>
            <p className="mt-2 text-sm text-amber-100">{blockReason}</p>
          </div>
        </div>

        <form onSubmit={handleManualPasteSubmit} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs text-slate-300">
              <span>Job Title (optional)</span>
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                disabled={busy}
                placeholder="Staff Backend Engineer"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </label>
            <label className="block text-xs text-slate-300">
              <span>Company (optional)</span>
              <input
                type="text"
                value={company}
                onChange={(event) => setCompany(event.target.value)}
                disabled={busy}
                placeholder="Acme Corp"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </label>
            <label className="block text-xs text-slate-300">
              <span>Location (optional)</span>
              <input
                type="text"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                disabled={busy}
                placeholder="Remote"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </label>
          </div>

          <label className="block text-xs text-slate-300">
            <div className="flex items-center justify-between">
              <span>Job Description (minimum {MIN_MANUAL_PASTE_CHARS} characters)</span>
              <span className="text-slate-400">
                {rawText.trim().length.toLocaleString("en-US")} chars
              </span>
            </div>
            <textarea
              rows={6}
              value={rawText}
              onChange={(event) => setRawText(event.target.value)}
              disabled={busy}
              placeholder="Paste the full job description from your browser..."
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </label>

          {displayError ? (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
            >
              {displayError}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Submitting..." : "Submit & Resume"}
            </button>
            <button
              type="button"
              onClick={() => void onSkip()}
              disabled={busy}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {skipping ? "Skipping..." : "Skip Job"}
            </button>
          </div>
        </form>
      </section>
    );
  }

  if (hitlType === "novel_question") {
    return (
      <section
        aria-label="Follow-up questions required"
        className="mt-4 rounded-xl border border-sky-500/40 bg-sky-950/20 p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-0.5 text-xs font-medium text-sky-200">
              Action Required · Career Gap Check
            </span>
            <p className="mt-2 text-sm text-slate-200">
              This role asks for skills not yet found in your Base CV or RAG memory. Your answers are
              saved to RAG memory and reused automatically for the remaining jobs in this queue.
            </p>
          </div>
        </div>

        <form onSubmit={handleAnswersSubmit} className="mt-4 space-y-4">
          {questions.length === 0 ? (
            <p className="text-sm text-slate-300">
              No pending questions found. Resume to continue tailoring this job.
            </p>
          ) : (
            questions.map((item, index) => {
              const isSkipped = Boolean(skippedById[item.id]);
              return (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-800 bg-slate-950/80 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-xs font-medium text-sky-200">
                      Question {index + 1} · {item.skill}
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={isSkipped}
                        disabled={busy}
                        onChange={(event) =>
                          setSkippedById((prev) => ({
                            ...prev,
                            [item.id]: event.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-sky-400 focus:ring-sky-400"
                      />
                      <span>I don&apos;t have this / Skip</span>
                    </label>
                  </div>

                  <p className="mt-2 text-sm font-medium text-white">{item.question}</p>
                  {item.rationale ? (
                    <p className="mt-1 text-xs text-slate-400">Why this matters: {item.rationale}</p>
                  ) : null}

                  <textarea
                    rows={3}
                    value={answersById[item.id] ?? ""}
                    onChange={(event) =>
                      setAnswersById((prev) => ({
                        ...prev,
                        [item.id]: event.target.value,
                      }))
                    }
                    disabled={busy || isSkipped}
                    placeholder={
                      isSkipped
                        ? "Marked as skipped for this skill."
                        : "Share concrete projects, tools, scope, or measurable outcomes..."
                    }
                    className="mt-2.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none disabled:opacity-50"
                  />
                </div>
              );
            })
          )}

          {displayError ? (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
            >
              {displayError}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-sky-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Saving to RAG..." : "Save & Resume"}
            </button>
            <button
              type="button"
              onClick={() => void onSkip()}
              disabled={busy}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {skipping ? "Skipping..." : "Skip Job"}
            </button>
          </div>
        </form>
      </section>
    );
  }

  // Mode 3: rag_conflict
  return (
    <section
      aria-label="RAG memory conflict resolution required"
      className="mt-4 rounded-xl border border-violet-500/40 bg-violet-950/20 p-4"
    >
      <div>
        <span className="inline-flex items-center rounded-full border border-violet-500/40 bg-violet-500/10 px-2.5 py-0.5 text-xs font-medium text-violet-200">
          Action Required · RAG Fact Conflict
        </span>
        <p className="mt-2 text-sm text-slate-200">
          Your answer overlaps with an existing fact in your RAG memory. Pick how to reconcile each
          item before resuming.
        </p>
      </div>

      <form onSubmit={handleConflictsSubmit} className="mt-4 space-y-4">
        {conflicts.length === 0 ? (
          <p className="text-sm text-slate-300">
            No pending conflicts found. Click Apply &amp; Resume to continue.
          </p>
        ) : (
          conflicts.map((conflict, index) => {
            const selected = resolutionsById[conflict.conflictId] ?? "keep_old";
            return (
              <div
                key={conflict.conflictId}
                className="rounded-lg border border-slate-800 bg-slate-950/80 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-violet-200">
                    Conflict {index + 1}
                  </span>
                  {conflict.similarity !== null ? (
                    <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-xs text-slate-300">
                      Similarity {(conflict.similarity * 100).toFixed(0)}%
                    </span>
                  ) : null}
                </div>

                <p className="mt-1.5 text-xs text-slate-400">{conflict.reason}</p>

                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                      Existing RAG Fact
                    </p>
                    <p className="mt-1.5 text-sm text-slate-200">{conflict.existingFact}</p>
                  </div>
                  <div className="rounded-lg border border-violet-500/30 bg-violet-950/30 p-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-violet-200">
                      New Candidate Fact
                    </p>
                    <p className="mt-1.5 text-sm text-white">{conflict.newFact}</p>
                  </div>
                </div>

                <fieldset className="mt-3">
                  <legend className="sr-only">Resolution choice for conflict {index + 1}</legend>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { value: "keep_old", label: "Keep Old" },
                        { value: "replace", label: "Replace" },
                        { value: "keep_both", label: "Keep Both" },
                      ] as const
                    ).map((option) => {
                      const active = selected === option.value;
                      return (
                        <label
                          key={option.value}
                          className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                            active
                              ? "border-violet-400 bg-violet-500/20 text-white"
                              : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                          }`}
                        >
                          <input
                            type="radio"
                            name={`conflict-${conflict.conflictId}`}
                            value={option.value}
                            checked={active}
                            disabled={busy}
                            onChange={() =>
                              setResolutionsById((prev) => ({
                                ...prev,
                                [conflict.conflictId]: option.value,
                              }))
                            }
                            className="sr-only"
                          />
                          <span>{option.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>

                {selected === "keep_both" ? (
                  <label className="mt-3 block text-xs text-slate-300">
                    <span>Context note (optional)</span>
                    <input
                      type="text"
                      value={contextNotesById[conflict.conflictId] ?? ""}
                      onChange={(event) =>
                        setContextNotesById((prev) => ({
                          ...prev,
                          [conflict.conflictId]: event.target.value,
                        }))
                      }
                      disabled={busy}
                      placeholder="e.g., Different roles or date ranges"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                    />
                  </label>
                ) : null}
              </div>
            );
          })
        )}

        {displayError ? (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
          >
            {displayError}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-violet-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-violet-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Applying..." : "Apply & Resume"}
          </button>
          <button
            type="button"
            onClick={() => void onSkip()}
            disabled={busy}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {skipping ? "Skipping..." : "Skip Job"}
          </button>
        </div>
      </form>
    </section>
  );
}
