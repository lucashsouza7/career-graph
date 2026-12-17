"use client";

import { FormEvent, useMemo, useState } from "react";
import { useI18n } from "@/lib/i18n";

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
  const { locale, t } = useI18n();
  const numberLocale = locale === "pt-BR" ? "pt-BR" : "en-US";
  const safePayload = useMemo(() => payload ?? {}, [payload]);

  // Mode 1: manual_paste
  const [rawText, setRawText] = useState("");
  const [title, setTitle] = useState(() => readString(safePayload, "title"));
  const [company, setCompany] = useState(() => readString(safePayload, "company"));
  const [location, setLocation] = useState(() => readString(safePayload, "location"));
  const [localError, setLocalError] = useState<string | null>(null);

  // Mode 2: novel_question
  const questions = useMemo<NovelQuestionItem[]>(() => {
    if (!Array.isArray(safePayload.questions)) {
      return [];
    }
    return safePayload.questions
      .filter((entry): entry is Record<string, unknown> =>
        Boolean(entry && typeof entry === "object"),
      )
      .map((entry, index) => ({
        id: readString(entry, "id", "question_id") || `q${index + 1}`,
        skill: readString(entry, "skill") || t("hitl.requiredSkillFallback"),
        question: readString(entry, "question") || t("hitl.questionFallback"),
        rationale: readString(entry, "rationale"),
      }));
  }, [safePayload, t]);
  const [answersById, setAnswersById] = useState<Record<string, string>>({});
  const [skippedById, setSkippedById] = useState<Record<string, boolean>>({});

  // Mode 3: rag_conflict
  const conflicts = useMemo<RagConflictItem[]>(() => {
    if (!Array.isArray(safePayload.conflicts)) {
      return [];
    }
    return safePayload.conflicts
      .filter((entry): entry is Record<string, unknown> =>
        Boolean(entry && typeof entry === "object"),
      )
      .map((entry, index) => {
        const existingObj =
          entry.existing_fact && typeof entry.existing_fact === "object"
            ? (entry.existing_fact as Record<string, unknown>)
            : null;
        const existingFact =
          (existingObj ? readString(existingObj, "content") : "") ||
          readString(entry, "existing_fact_text", "existing_fact", "old_fact_text", "old_fact") ||
          t("hitl.existingFactFallback");
        const newFact =
          readString(
            entry,
            "candidate_content",
            "new_fact_text",
            "new_fact",
            "candidate_fact_text",
            "candidate_fact",
          ) || t("hitl.newFactFallback");

        return {
          conflictId: readString(entry, "conflict_id", "id") || `conflict-${index + 1}`,
          existingFact,
          newFact,
          reason:
            readString(entry, "reason", "explanation") || t("hitl.conflictReasonFallback"),
          similarity: readNumber(entry, "similarity_score", "similarity"),
        };
      });
  }, [safePayload, t]);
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
      setLocalError(t("hitl.minCharsError", { min: MIN_MANUAL_PASTE_CHARS }));
      return;
    }
    if (trimmed.length > MAX_MANUAL_PASTE_CHARS) {
      setLocalError(
        t("hitl.maxCharsError", {
          max: MAX_MANUAL_PASTE_CHARS.toLocaleString(numberLocale),
        }),
      );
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
        setLocalError(t("hitl.answerRequiredError"));
        return;
      }
      if (entry.answer.length > MAX_ANSWER_CHARS) {
        setLocalError(
          t("hitl.maxAnswerError", {
            max: MAX_ANSWER_CHARS.toLocaleString(numberLocale),
          }),
        );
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
      t("hitl.manualPasteDefaultReason");

    return (
      <section
        aria-label={t("hitl.manualPasteAria")}
        className="mt-4 rounded-xl border border-amber-500/40 bg-amber-950/20 p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-200">
              {t("hitl.manualPasteBadge")}
            </span>
            <p className="mt-2 text-sm text-amber-100">{blockReason}</p>
          </div>
        </div>

        <form onSubmit={handleManualPasteSubmit} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-xs text-slate-300">
              <span>{t("jobs.jobTitleOptional")}</span>
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                disabled={busy}
                placeholder={t("jobs.placeholderTitle")}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </label>
            <label className="block text-xs text-slate-300">
              <span>{t("jobs.companyOptional")}</span>
              <input
                type="text"
                value={company}
                onChange={(event) => setCompany(event.target.value)}
                disabled={busy}
                placeholder={t("jobs.placeholderCompany")}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </label>
            <label className="block text-xs text-slate-300">
              <span>{t("jobs.locationOptional")}</span>
              <input
                type="text"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                disabled={busy}
                placeholder={t("jobs.placeholderLocation")}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </label>
          </div>

          <label className="block text-xs text-slate-300">
            <div className="flex items-center justify-between">
              <span>{t("hitl.jobDescMinLabel", { min: MIN_MANUAL_PASTE_CHARS })}</span>
              <span className="text-slate-400">
                {t("hitl.charsShort", {
                  count: rawText.trim().length.toLocaleString(numberLocale),
                })}
              </span>
            </div>
            <textarea
              rows={6}
              value={rawText}
              onChange={(event) => setRawText(event.target.value)}
              disabled={busy}
              placeholder={t("hitl.pastePlaceholder")}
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
              {submitting ? t("hitl.submitting") : t("hitl.submitResume")}
            </button>
            <button
              type="button"
              onClick={() => void onSkip()}
              disabled={busy}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {skipping ? t("batches.skipping") : t("batches.skipJob")}
            </button>
          </div>
        </form>
      </section>
    );
  }

  if (hitlType === "novel_question") {
    return (
      <section
        aria-label={t("hitl.questionsAria")}
        className="mt-4 rounded-xl border border-sky-500/40 bg-sky-950/20 p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center rounded-full border border-sky-500/40 bg-sky-500/10 px-2.5 py-0.5 text-xs font-medium text-sky-200">
              {t("hitl.gapCheckBadge")}
            </span>
            <p className="mt-2 text-sm text-slate-200">{t("hitl.gapCheckDesc")}</p>
          </div>
        </div>

        <form onSubmit={handleAnswersSubmit} className="mt-4 space-y-4">
          {questions.length === 0 ? (
            <p className="text-sm text-slate-300">{t("hitl.noPendingQuestions")}</p>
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
                      {t("hitl.questionSkillBadge", {
                        num: index + 1,
                        skill: item.skill,
                      })}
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
                      <span>{t("hitl.skipCheckbox")}</span>
                    </label>
                  </div>

                  <p className="mt-2 text-sm font-medium text-white">{item.question}</p>
                  {item.rationale ? (
                    <p className="mt-1 text-xs text-slate-400">
                      {t("hitl.whyMatters", { rationale: item.rationale })}
                    </p>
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
                        ? t("hitl.skippedPlaceholder")
                        : t("hitl.answerPlaceholder")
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
              {submitting ? t("hitl.savingToRag") : t("hitl.saveResume")}
            </button>
            <button
              type="button"
              onClick={() => void onSkip()}
              disabled={busy}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {skipping ? t("batches.skipping") : t("batches.skipJob")}
            </button>
          </div>
        </form>
      </section>
    );
  }

  // Mode 3: rag_conflict
  return (
    <section
      aria-label={t("hitl.conflictAria")}
      className="mt-4 rounded-xl border border-violet-500/40 bg-violet-950/20 p-4"
    >
      <div>
        <span className="inline-flex items-center rounded-full border border-violet-500/40 bg-violet-500/10 px-2.5 py-0.5 text-xs font-medium text-violet-200">
          {t("hitl.conflictBadge")}
        </span>
        <p className="mt-2 text-sm text-slate-200">{t("hitl.conflictDesc")}</p>
      </div>

      <form onSubmit={handleConflictsSubmit} className="mt-4 space-y-4">
        {conflicts.length === 0 ? (
          <p className="text-sm text-slate-300">{t("hitl.noPendingConflicts")}</p>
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
                    {t("hitl.conflictTitle", { num: index + 1 })}
                  </span>
                  {conflict.similarity !== null ? (
                    <span className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 text-xs text-slate-300">
                      {t("hitl.similarityPct", {
                        pct: (conflict.similarity * 100).toFixed(0),
                      })}
                    </span>
                  ) : null}
                </div>

                <p className="mt-1.5 text-xs text-slate-400">{conflict.reason}</p>

                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-slate-800 bg-slate-900/80 p-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                      {t("hitl.existingRagFact")}
                    </p>
                    <p className="mt-1.5 text-sm text-slate-200">{conflict.existingFact}</p>
                  </div>
                  <div className="rounded-lg border border-violet-500/30 bg-violet-950/30 p-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-violet-200">
                      {t("hitl.newCandidateFact")}
                    </p>
                    <p className="mt-1.5 text-sm text-white">{conflict.newFact}</p>
                  </div>
                </div>

                <fieldset className="mt-3">
                  <legend className="sr-only">
                    {t("hitl.resolutionLegend", { num: index + 1 })}
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { value: "keep_old", label: t("hitl.keepOld") },
                        { value: "replace", label: t("hitl.replace") },
                        { value: "keep_both", label: t("hitl.keepBoth") },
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
                    <span>{t("hitl.contextNoteOptional")}</span>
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
                      placeholder={t("hitl.contextNotePlaceholder")}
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
            {submitting ? t("hitl.applying") : t("hitl.applyResume")}
          </button>
          <button
            type="button"
            onClick={() => void onSkip()}
            disabled={busy}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {skipping ? t("batches.skipping") : t("batches.skipJob")}
          </button>
        </div>
      </form>
    </section>
  );
}
