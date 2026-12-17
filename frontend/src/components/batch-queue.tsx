"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ConflictResolutionSubmission,
  HitlCard,
  HitlType,
  ManualPasteSubmission,
  NovelAnswerSubmission,
} from "@/components/hitl-card";
import { TopNav } from "@/components/top-nav";
import { formatLocalTimestamp } from "@/lib/format";
import { type TranslationKey, useI18n } from "@/lib/i18n";

interface CapturedJobSummary {
  id: string;
  source_url: string | null;
  ats_platform: string;
  title: string | null;
  company: string | null;
  location: string | null;
  target_cv_language: string;
  status: string;
  created_at: string;
}

interface BatchJobSummary {
  id: string;
  title: string | null;
  company: string | null;
  location?: string | null;
  source_url?: string | null;
  ats_platform: string;
  target_cv_language: string;
  status?: string;
}

interface BatchTailorRunSummary {
  id: string;
  status?: string;
  target_language?: string;
  tailoring_level?: string;
  recruiter_score?: number | null;
  overall_score?: number | null;
  anti_hallucination_passed?: boolean;
  parser_audit_passed?: boolean;
  available_formats?: string[];
  export_formats?: string[];
  export_filename_stem?: string | null;
}

interface BatchItemDetail {
  id: string;
  batch_id?: string;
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
  created_at?: string;
  started_at?: string | null;
  completed_at?: string | null;
  updated_at?: string;
  job?: BatchJobSummary | null;
  job_posting?: BatchJobSummary | null;
  tailor_run?: BatchTailorRunSummary | null;
}

interface BatchSummary {
  id: string;
  status: string;
  tailoring_level: string;
  target_language_override: string | null;
  candidate_name: string | null;
  total_items: number;
  completed_items: number;
  failed_items: number;
  skipped_items: number;
  key_pool_reset_count: number;
  progress_pct?: number;
  correlation_id?: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  updated_at?: string;
}

interface BatchDetail extends BatchSummary {
  items: BatchItemDetail[];
}

interface ActionBanner {
  kind: "info" | "success" | "error";
  text: string;
  linkHref?: string;
  linkLabel?: string;
}

type SseState = "idle" | "connecting" | "connected" | "reconnecting" | "closed";

interface ItemActionResponse {
  item?: BatchItemDetail;
  batch?: Partial<BatchSummary>;
}

const MAX_BATCH_ITEMS = 25;
const TERMINAL_ITEM_STATUSES = new Set(["completed", "skipped", "failed", "cancelled"]);
const EXPORT_FORMATS = new Set(["pdf", "docx", "md"]);
const TERMINAL_BATCH_STATUSES = new Set([
  "completed",
  "completed_with_errors",
  "cancelled",
  "failed",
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

const STATUS_LABEL_KEYS: Record<string, TranslationKey> = {
  queued: "batches.status.queued",
  running: "batches.status.running",
  ingesting: "batches.status.ingesting",
  analyzing: "batches.status.analyzing",
  waiting_hitl: "batches.status.waiting_hitl",
  writing: "batches.status.writing",
  evaluating: "batches.status.evaluating",
  auditing: "batches.status.auditing",
  completed: "batches.status.completed",
  completed_with_errors: "batches.status.completed_with_errors",
  skipped: "batches.status.skipped",
  failed: "batches.status.failed",
  cancelled: "batches.status.cancelled",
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

function getStatusBadgeClass(status: string): string {
  switch (status) {
    case "completed":
      return "border-emerald-500/40 bg-emerald-500/15 text-emerald-200";
    case "completed_with_errors":
      return "border-amber-500/40 bg-amber-500/15 text-amber-200";
    case "waiting_hitl":
      return "border-amber-400/50 bg-amber-500/20 text-amber-100";
    case "running":
    case "ingesting":
    case "analyzing":
    case "writing":
    case "evaluating":
    case "auditing":
      return "border-sky-500/40 bg-sky-500/15 text-sky-200";
    case "failed":
      return "border-rose-500/40 bg-rose-500/15 text-rose-200";
    case "skipped":
    case "cancelled":
      return "border-slate-600 bg-slate-800 text-slate-300";
    default:
      return "border-slate-700 bg-slate-900 text-slate-300";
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
        error: extractErrorMessage(payload, `Request failed (${response.status}).`),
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

function parseUrlLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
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

function mergeBatchItem(prev: BatchDetail | null, incoming: BatchItemDetail): BatchDetail | null {
  if (!prev) {
    return prev;
  }
  const existingIndex = prev.items.findIndex((item) => item.id === incoming.id);
  const nextItems =
    existingIndex >= 0
      ? prev.items.map((item, idx) => (idx === existingIndex ? { ...item, ...incoming } : item))
      : [...prev.items, incoming].sort((a, b) => a.position - b.position);

  const completedCount = nextItems.filter((item) => item.status === "completed").length;
  const failedCount = nextItems.filter((item) => item.status === "failed").length;
  const skippedCount = nextItems.filter((item) => item.status === "skipped").length;

  return {
    ...prev,
    completed_items: completedCount,
    failed_items: failedCount,
    skipped_items: skippedCount,
    items: nextItems,
  };
}

export function BatchQueue() {
  const { t } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryBatchId = searchParams.get("batchId");

  // New batch form state
  const [urlInput, setUrlInput] = useState("");
  const [capturedJobs, setCapturedJobs] = useState<CapturedJobSummary[]>([]);
  const [selectedJobIds, setSelectedJobIds] = useState<string[]>([]);
  const [tailoringLevel, setTailoringLevel] = useState<"conservative" | "balanced" | "aggressive">(
    "balanced",
  );
  const [targetLanguageOverride, setTargetLanguageOverride] = useState<string>("");
  const [candidateName, setCandidateName] = useState("");
  const [creatingBatch, setCreatingBatch] = useState(false);
  const [formBanner, setFormBanner] = useState<ActionBanner | null>(null);

  // Recent batches + active batch state
  const [recentBatches, setRecentBatches] = useState<BatchSummary[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(queryBatchId);
  const [activeBatch, setActiveBatch] = useState<BatchDetail | null>(null);
  const [loadingBatch, setLoadingBatch] = useState(false);
  const [sseState, setSseState] = useState<SseState>("idle");
  const [liveNotice, setLiveNotice] = useState<string | null>(null);
  const [cancellingBatch, setCancellingBatch] = useState(false);

  // Per-item action state
  const [submittingItemId, setSubmittingItemId] = useState<string | null>(null);
  const [skippingItemId, setSkippingItemId] = useState<string | null>(null);
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});

  const fallbackPollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const parsedUrls = useMemo(() => parseUrlLines(urlInput), [urlInput]);
  const totalSelectedCount = parsedUrls.length + selectedJobIds.length;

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

  function formatStatusLabel(status: string): string {
    const key = STATUS_LABEL_KEYS[status];
    return key ? t(key) : status;
  }

  const loadCapturedJobs = useCallback(async () => {
    const result = await apiJson<{ jobs?: CapturedJobSummary[]; items?: CapturedJobSummary[] }>(
      "api/v1/jobs",
    );
    if (!result.ok || !result.data) {
      return;
    }
    const list = Array.isArray(result.data.jobs)
      ? result.data.jobs
      : Array.isArray(result.data.items)
        ? result.data.items
        : [];
    setCapturedJobs(list.filter((job) => job.status === "ingested"));
  }, []);

  const loadRecentBatches = useCallback(async () => {
    const result = await apiJson<{ batches?: BatchSummary[] }>("api/v1/batches");
    if (!result.ok || !result.data) {
      return;
    }
    const list = Array.isArray(result.data.batches) ? result.data.batches : [];
    setRecentBatches(list);
    setActiveBatchId((current) => {
      if (current) {
        return current;
      }
      return list[0]?.id ?? null;
    });
  }, []);

  const loadBatchDetail = useCallback(async (batchId: string, silent = false) => {
    if (!silent) {
      setLoadingBatch(true);
    }
    const result = await apiJson<BatchDetail>(`api/v1/batches/${batchId}`);
    if (!silent) {
      setLoadingBatch(false);
    }
    if (result.ok && result.data) {
      setActiveBatch(result.data);
    }
  }, []);

  const selectBatch = useCallback(
    (batchId: string) => {
      setActiveBatchId(batchId);
      setLiveNotice(null);
      setItemErrors({});
      router.replace(`/batches?batchId=${encodeURIComponent(batchId)}`, { scroll: false });
    },
    [router],
  );

  // Initial data load
  useEffect(() => {
    void loadCapturedJobs();
    void loadRecentBatches();
  }, [loadCapturedJobs, loadRecentBatches]);

  // Keep state synced when query parameter changes
  useEffect(() => {
    if (queryBatchId && queryBatchId !== activeBatchId) {
      setActiveBatchId(queryBatchId);
    }
  }, [queryBatchId, activeBatchId]);

  // Load initial snapshot & attach SSE stream for activeBatchId
  useEffect(() => {
    if (!activeBatchId) {
      setActiveBatch(null);
      setSseState("idle");
      return;
    }

    let cancelled = false;
    void loadBatchDetail(activeBatchId);

    const stopPolling = () => {
      if (fallbackPollRef.current) {
        clearInterval(fallbackPollRef.current);
        fallbackPollRef.current = null;
      }
    };

    const startPolling = () => {
      if (fallbackPollRef.current) {
        return;
      }
      fallbackPollRef.current = setInterval(() => {
        void loadBatchDetail(activeBatchId, true);
      }, 4000);
    };

    setSseState("connecting");
    const eventSource = new EventSource(`/api/backend/api/v1/batches/${activeBatchId}/events`);

    eventSource.onopen = () => {
      if (cancelled) return;
      setSseState("connected");
      stopPolling();
    };

    const handleJsonEvent = (rawData: string, handler: (payload: unknown) => void) => {
      if (cancelled || !rawData) return;
      try {
        const parsed: unknown = JSON.parse(rawData);
        handler(parsed);
      } catch {
        void loadBatchDetail(activeBatchId, true);
      }
    };

    eventSource.addEventListener("batch.snapshot", (event) => {
      handleJsonEvent((event as MessageEvent).data, (parsed) => {
        const record = parsed as Record<string, unknown>;
        const detail = isBatchDetail(parsed)
          ? parsed
          : isBatchDetail(record?.batch)
            ? record.batch
            : null;
        if (detail) {
          setActiveBatch(detail);
          if (TERMINAL_BATCH_STATUSES.has(detail.status)) {
            setSseState("closed");
            stopPolling();
            eventSource.close();
          }
        }
      });
    });

    eventSource.addEventListener("batch.updated", (event) => {
      handleJsonEvent((event as MessageEvent).data, (parsed) => {
        const record = parsed as Record<string, unknown>;
        const batchObj = (
          record?.batch && typeof record.batch === "object" ? record.batch : record
        ) as Partial<BatchDetail>;
        if (isBatchDetail(batchObj)) {
          setActiveBatch(batchObj);
        } else if (batchObj && typeof batchObj === "object") {
          setActiveBatch((prev) => (prev ? { ...prev, ...batchObj } : prev));
        }
        void loadRecentBatches();
      });
    });

    eventSource.addEventListener("item.updated", (event) => {
      handleJsonEvent((event as MessageEvent).data, (parsed) => {
        const record = parsed as Record<string, unknown>;
        const item = isBatchItemDetail(parsed)
          ? parsed
          : isBatchItemDetail(record?.item)
            ? record.item
            : null;
        if (item) {
          setActiveBatch((prev) => mergeBatchItem(prev, item));
        } else {
          void loadBatchDetail(activeBatchId, true);
        }
      });
    });

    eventSource.addEventListener("hitl.required", (event) => {
      handleJsonEvent((event as MessageEvent).data, (parsed) => {
        const record = parsed as Record<string, unknown>;
        const item = isBatchItemDetail(parsed)
          ? parsed
          : isBatchItemDetail(record?.item)
            ? record.item
            : null;
        if (item) {
          setActiveBatch((prev) => {
            const merged = mergeBatchItem(prev, item);
            return merged ? { ...merged, status: "waiting_hitl" } : merged;
          });
        } else {
          void loadBatchDetail(activeBatchId, true);
        }
      });
    });

    eventSource.addEventListener("hitl.resolved", (event) => {
      handleJsonEvent((event as MessageEvent).data, (parsed) => {
        const record = parsed as Record<string, unknown>;
        const item = isBatchItemDetail(parsed)
          ? parsed
          : isBatchItemDetail(record?.item)
            ? record.item
            : null;
        if (item) {
          setActiveBatch((prev) => mergeBatchItem(prev, item));
        } else {
          void loadBatchDetail(activeBatchId, true);
        }
      });
    });

    eventSource.addEventListener("rag.fact_learned", (event) => {
      handleJsonEvent((event as MessageEvent).data, (parsed) => {
        const record = parsed as Record<string, unknown>;
        const count =
          typeof record?.facts_saved === "number"
            ? record.facts_saved
            : typeof record?.count === "number"
              ? record.count
              : 1;
        const message =
          typeof record?.message === "string" && record.message.trim()
            ? record.message
            : t("batches.ragFactLearned", { count });
        setLiveNotice(message);
      });
    });

    eventSource.addEventListener("batch.completed", (event) => {
      handleJsonEvent((event as MessageEvent).data, (parsed) => {
        const record = parsed as Record<string, unknown>;
        const detail = isBatchDetail(parsed)
          ? parsed
          : isBatchDetail(record?.batch)
            ? record.batch
            : null;
        if (detail) {
          setActiveBatch(detail);
        } else {
          void loadBatchDetail(activeBatchId, true);
        }
        setSseState("closed");
        stopPolling();
        eventSource.close();
        void loadRecentBatches();
      });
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
  }, [activeBatchId, loadBatchDetail, loadRecentBatches, t]);

  function toggleCapturedJob(jobId: string) {
    setSelectedJobIds((prev) =>
      prev.includes(jobId) ? prev.filter((id) => id !== jobId) : [...prev, jobId],
    );
  }

  async function handleStartBatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormBanner(null);

    if (totalSelectedCount === 0) {
      setFormBanner({ kind: "error", text: t("batches.errNoSelection") });
      return;
    }

    if (totalSelectedCount > MAX_BATCH_ITEMS) {
      setFormBanner({
        kind: "error",
        text: t("batches.errTooMany", {
          max: MAX_BATCH_ITEMS,
          excess: totalSelectedCount - MAX_BATCH_ITEMS,
        }),
      });
      return;
    }

    setCreatingBatch(true);
    const result = await apiJson<BatchDetail>("api/v1/batches", {
      method: "POST",
      body: JSON.stringify({
        urls: parsedUrls,
        job_ids: selectedJobIds,
        tailoring_level: tailoringLevel,
        target_language_override: targetLanguageOverride || null,
        candidate_name: candidateName.trim() || null,
      }),
    });
    setCreatingBatch(false);

    if (!result.ok || !result.data) {
      if (result.status === 423) {
        setFormBanner({
          kind: "error",
          text: result.error || t("batches.errVaultLocked"),
          linkHref: "/settings",
          linkLabel: t("common.openLlmVault"),
        });
        return;
      }
      if (result.status === 409) {
        setFormBanner({
          kind: "error",
          text: result.error || t("batches.errNoBaseCv"),
          linkHref: "/onboarding",
          linkLabel: t("batches.goToOnboarding"),
        });
        return;
      }
      setFormBanner({
        kind: "error",
        text:
          result.error ||
          (result.status === 0
            ? t("common.backendUnreachable")
            : t("batches.errCreateFailed")),
      });
      return;
    }

    const created = result.data;
    setUrlInput("");
    setSelectedJobIds([]);
    setActiveBatch(created);
    setLiveNotice(null);
    setFormBanner({
      kind: "success",
      text: t("batches.startedSuccess", { count: created.total_items }),
    });
    selectBatch(created.id);
    void loadRecentBatches();
  }

  async function handleCancelBatch() {
    if (!activeBatch) return;
    setCancellingBatch(true);
    const result = await apiJson<BatchDetail>(`api/v1/batches/${activeBatch.id}/cancel`, {
      method: "POST",
    });
    setCancellingBatch(false);
    if (result.ok && result.data) {
      setActiveBatch(result.data);
      void loadRecentBatches();
    } else if (result.error || result.status === 0) {
      setFormBanner({
        kind: "error",
        text: result.error || t("common.backendUnreachable"),
      });
    }
  }

  function applyItemActionResponse(
    batchId: string,
    payload: ItemActionResponse | BatchItemDetail | null,
  ) {
    if (isBatchItemDetail(payload)) {
      setActiveBatch((prev) => mergeBatchItem(prev, payload));
      return;
    }
    if (payload && typeof payload === "object") {
      const hasItem = isBatchItemDetail(payload.item);
      const hasBatch = Boolean(payload.batch && typeof payload.batch === "object");
      if (hasItem || hasBatch) {
        setActiveBatch((prev) => {
          let next = prev;
          if (hasItem && payload.item) {
            next = mergeBatchItem(next, payload.item);
          }
          if (hasBatch && payload.batch && next) {
            next = { ...next, ...payload.batch };
          }
          return next;
        });
        return;
      }
    }
    void loadBatchDetail(batchId, true);
  }

  async function handleSkipItem(itemId: string) {
    if (!activeBatch) return;
    setSkippingItemId(itemId);
    setItemErrors((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    const result = await apiJson<ItemActionResponse | BatchItemDetail>(
      `api/v1/batches/${activeBatch.id}/items/${itemId}/skip`,
      { method: "POST" },
    );
    setSkippingItemId(null);
    if (result.ok) {
      applyItemActionResponse(activeBatch.id, result.data);
    } else {
      const message = result.error || t("common.backendUnreachable");
      setItemErrors((prev) => ({ ...prev, [itemId]: message }));
    }
  }

  async function handleManualPaste(itemId: string, body: ManualPasteSubmission) {
    if (!activeBatch) return;
    setSubmittingItemId(itemId);
    setItemErrors((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    const result = await apiJson<ItemActionResponse | BatchItemDetail>(
      `api/v1/batches/${activeBatch.id}/items/${itemId}/hitl/manual-paste`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    );
    setSubmittingItemId(null);
    if (result.ok) {
      applyItemActionResponse(activeBatch.id, result.data);
    } else {
      const message = result.error || t("common.backendUnreachable");
      setItemErrors((prev) => ({ ...prev, [itemId]: message }));
    }
  }

  async function handleAnswers(itemId: string, body: NovelAnswerSubmission) {
    if (!activeBatch) return;
    setSubmittingItemId(itemId);
    setItemErrors((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    const result = await apiJson<ItemActionResponse | BatchItemDetail>(
      `api/v1/batches/${activeBatch.id}/items/${itemId}/hitl/answer`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    );
    setSubmittingItemId(null);
    if (result.ok) {
      applyItemActionResponse(activeBatch.id, result.data);
    } else {
      const message = result.error || t("common.backendUnreachable");
      setItemErrors((prev) => ({ ...prev, [itemId]: message }));
    }
  }

  async function handleConflictResolutions(
    itemId: string,
    body: ConflictResolutionSubmission,
  ) {
    if (!activeBatch) return;
    setSubmittingItemId(itemId);
    setItemErrors((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    const result = await apiJson<ItemActionResponse | BatchItemDetail>(
      `api/v1/batches/${activeBatch.id}/items/${itemId}/hitl/resolve-conflict`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    );
    setSubmittingItemId(null);
    if (result.ok) {
      applyItemActionResponse(activeBatch.id, result.data);
    } else {
      const message = result.error || t("common.backendUnreachable");
      setItemErrors((prev) => ({ ...prev, [itemId]: message }));
    }
  }

  const processedItems = activeBatch
    ? activeBatch.completed_items + activeBatch.failed_items + activeBatch.skipped_items
    : 0;
  const globalPct = (() => {
    if (!activeBatch || activeBatch.total_items <= 0) {
      return 0;
    }
    if (activeBatch.items.length > 0) {
      const sum = activeBatch.items.reduce((acc, item) => {
        const pct = TERMINAL_ITEM_STATUSES.has(item.status)
          ? 100
          : Math.max(0, Math.min(100, item.progress_pct ?? 0));
        return acc + pct;
      }, 0);
      return Math.min(100, Math.round(sum / activeBatch.items.length));
    }
    if (typeof activeBatch.progress_pct === "number") {
      return Math.max(0, Math.min(100, activeBatch.progress_pct));
    }
    return Math.min(100, Math.round((processedItems / activeBatch.total_items) * 100));
  })();
  const isTerminalBatch = activeBatch ? TERMINAL_BATCH_STATUSES.has(activeBatch.status) : true;

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-6xl px-6 py-8">
        <TopNav />

        <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-white">{t("batches.title")}</h2>
            <p className="mt-1 text-sm text-slate-400">{t("batches.subtitle")}</p>
          </div>

          {recentBatches.length > 0 ? (
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <span>{t("batches.recentBatches")}</span>
              <select
                value={activeBatchId ?? ""}
                onChange={(event) => {
                  if (event.target.value) {
                    selectBatch(event.target.value);
                  }
                }}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-400 focus:outline-none"
              >
                {recentBatches.map((batch) => {
                  const ts = formatLocalTimestamp(batch.created_at) ?? batch.created_at;
                  return (
                    <option key={batch.id} value={batch.id}>
                      {ts} · {formatStatusLabel(batch.status)} ({batch.completed_items}/
                      {batch.total_items})
                    </option>
                  );
                })}
              </select>
            </label>
          ) : null}
        </div>

        {/* New Batch Form */}
        <section
          aria-label={t("batches.createAria")}
          className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/60 p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-white">
              {t("batches.newBatchTitle")}
            </h3>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                totalSelectedCount > MAX_BATCH_ITEMS
                  ? "border-rose-500/50 bg-rose-500/15 text-rose-200"
                  : "border-slate-700 bg-slate-950 text-slate-300"
              }`}
            >
              {t("batches.jobsSelected", {
                count: totalSelectedCount,
                max: MAX_BATCH_ITEMS,
              })}
            </span>
          </div>

          <form onSubmit={handleStartBatch} className="mt-4 space-y-4">
            <label className="block text-xs text-slate-300">
              <div className="flex items-center justify-between">
                <span>{t("batches.jobUrlsLabel")}</span>
                <span className="text-slate-400">
                  {t("batches.urlCount", { count: parsedUrls.length })}
                </span>
              </div>
              <textarea
                rows={4}
                value={urlInput}
                onChange={(event) => setUrlInput(event.target.value)}
                disabled={creatingBatch}
                placeholder={
                  "https://boards.greenhouse.io/company/jobs/12345\nhttps://jobs.lever.co/company/abc-123"
                }
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </label>

            {capturedJobs.length > 0 ? (
              <div>
                <p className="text-xs font-medium text-slate-300">
                  {t("batches.attachCaptured", { count: capturedJobs.length })}
                </p>
                <div className="mt-2 flex max-h-40 flex-wrap gap-2 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                  {capturedJobs.slice(0, 20).map((job) => {
                    const checked = selectedJobIds.includes(job.id);
                    const label =
                      [job.company, job.title].filter(Boolean).join(" — ") ||
                      job.source_url ||
                      t("batches.capturedJobFallback");
                    return (
                      <label
                        key={job.id}
                        className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                          checked
                            ? "border-sky-400 bg-sky-500/15 text-white"
                            : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={creatingBatch}
                          onChange={() => toggleCapturedJob(job.id)}
                          className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-sky-400"
                        />
                        <span className="max-w-[260px] truncate">{label}</span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                          {getAtsLabel(job.ats_platform)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-xs text-slate-300">
                <span>{t("batches.tailoringLevel")}</span>
                <select
                  value={tailoringLevel}
                  onChange={(event) =>
                    setTailoringLevel(
                      event.target.value as "conservative" | "balanced" | "aggressive",
                    )
                  }
                  disabled={creatingBatch}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-400 focus:outline-none"
                >
                  <option value="conservative">{t("common.level.conservative")}</option>
                  <option value="balanced">{t("common.level.balanced")}</option>
                  <option value="aggressive">{t("common.level.aggressive")}</option>
                </select>
              </label>

              <label className="block text-xs text-slate-300">
                <span>{t("batches.targetLangOverride")}</span>
                <select
                  value={targetLanguageOverride}
                  onChange={(event) => setTargetLanguageOverride(event.target.value)}
                  disabled={creatingBatch}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-400 focus:outline-none"
                >
                  <option value="">{t("batches.autoMatchPosting")}</option>
                  <option value="en">{t("common.lang.en")} (en)</option>
                  <option value="pt">{t("common.lang.pt")} (pt)</option>
                  <option value="es">{t("common.lang.es")} (es)</option>
                </select>
              </label>

              <label className="block text-xs text-slate-300">
                <span>{t("batches.candidateNameOverride")}</span>
                <input
                  type="text"
                  value={candidateName}
                  onChange={(event) => setCandidateName(event.target.value)}
                  disabled={creatingBatch}
                  placeholder={t("batches.candidateNamePlaceholder")}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                />
              </label>
            </div>

            {formBanner ? (
              <div
                role={formBanner.kind === "error" ? "alert" : "status"}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm ${
                  formBanner.kind === "error"
                    ? "border-rose-500/40 bg-rose-950/40 text-rose-200"
                    : "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                }`}
              >
                <span>{formBanner.text}</span>
                {formBanner.linkHref && formBanner.linkLabel ? (
                  <Link
                    href={formBanner.linkHref}
                    className="rounded-lg border border-rose-400/50 bg-rose-500/20 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-500/30"
                  >
                    {formBanner.linkLabel} &rarr;
                  </Link>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={creatingBatch || totalSelectedCount === 0}
                className="rounded-lg bg-sky-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {creatingBatch
                  ? t("batches.startingBatch")
                  : totalSelectedCount > 0
                    ? t("batches.startBatchCount", { count: totalSelectedCount })
                    : t("batches.startBatch")}
              </button>
            </div>
          </form>
        </section>

        {/* Active Batch Timeline */}
        <section aria-label={t("batches.timelineAria")} className="mt-8">
          {loadingBatch && !activeBatch ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 text-sm text-slate-400">
              {t("batches.loadingTimeline")}
            </div>
          ) : !activeBatch ? (
            <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/30 p-8 text-center">
              <p className="text-sm font-medium text-slate-200">
                {t("batches.noBatchSelected")}
              </p>
              <p className="mt-1 text-xs text-slate-400">{t("batches.noBatchHint")}</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Batch Header & Global Progress */}
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getStatusBadgeClass(activeBatch.status)}`}
                      >
                        {formatStatusLabel(activeBatch.status)}
                      </span>
                      <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-xs text-slate-300">
                        {getLevelLabel(activeBatch.tailoring_level)}
                      </span>
                      {activeBatch.target_language_override ? (
                        <span className="rounded-full border border-slate-700 bg-slate-950 px-2.5 py-0.5 text-xs text-slate-300">
                          {t("batches.cvLangTag", {
                            lang: getLanguageLabel(activeBatch.target_language_override),
                          })}
                        </span>
                      ) : null}
                      {activeBatch.key_pool_reset_count > 0 ? (
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs text-emerald-200">
                          {t("batches.keyPoolResetTag", {
                            count: activeBatch.key_pool_reset_count,
                          })}
                        </span>
                      ) : null}
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs ${
                          sseState === "connected"
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                            : sseState === "reconnecting"
                              ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                              : "border-slate-700 bg-slate-950 text-slate-400"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            sseState === "connected"
                              ? "bg-emerald-400"
                              : sseState === "reconnecting"
                                ? "bg-amber-400"
                                : "bg-slate-500"
                          }`}
                        />
                        {sseState === "connected"
                          ? t("batches.sse.connected")
                          : sseState === "reconnecting"
                            ? t("batches.sse.reconnecting")
                            : sseState === "closed"
                              ? t("batches.sse.closed")
                              : t("batches.sse.connecting")}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                      <span>
                        {t("batches.startedAt", {
                          ts:
                            formatLocalTimestamp(
                              activeBatch.started_at ?? activeBatch.created_at,
                            ) ?? "—",
                        })}
                      </span>
                      {activeBatch.completed_at ? (
                        <span>
                          {t("batches.finishedAt", {
                            ts: formatLocalTimestamp(activeBatch.completed_at) ?? "—",
                          })}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeBatch.completed_items > 0 ? (
                      <a
                        href={`/api/backend/api/v1/batches/${encodeURIComponent(activeBatch.id)}/export.zip`}
                        download
                        className="inline-flex items-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-500/25"
                      >
                        {t("batches.downloadAllZip")}
                      </a>
                    ) : null}
                    {!isTerminalBatch ? (
                      <button
                        type="button"
                        onClick={() => void handleCancelBatch()}
                        disabled={cancellingBatch}
                        className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-900/50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {cancellingBatch
                          ? t("batches.cancelling")
                          : t("batches.cancelRemaining")}
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Global progress bar */}
                <div className="mt-4">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>
                      {t("batches.globalProgress", {
                        processed: processedItems,
                        total: activeBatch.total_items,
                        completed: activeBatch.completed_items,
                        skipped:
                          activeBatch.skipped_items > 0
                            ? t("batches.skippedPart", {
                                count: activeBatch.skipped_items,
                              })
                            : "",
                        failed:
                          activeBatch.failed_items > 0
                            ? t("batches.failedPart", { count: activeBatch.failed_items })
                            : "",
                      })}
                    </span>
                    <span className="font-semibold text-white">{globalPct}%</span>
                  </div>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-sky-400 transition-all duration-300"
                      style={{ width: `${globalPct}%` }}
                    />
                  </div>
                </div>

                {liveNotice ? (
                  <div
                    role="status"
                    className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-3.5 py-2 text-xs text-emerald-200"
                  >
                    {liveNotice}
                  </div>
                ) : null}
              </div>

              {/* Per-job sequential cards */}
              <ol className="space-y-3">
                {activeBatch.items.map((item) => {
                  const jobMeta = item.job ?? item.job_posting ?? null;
                  const heading =
                    [jobMeta?.company, jobMeta?.title].filter(Boolean).join(" · ") ||
                    item.input_url ||
                    t("batches.jobPosition", { pos: item.position });
                  const safeUrl = getSafeExternalUrl(item.input_url ?? jobMeta?.source_url);
                  const runId = item.tailor_run?.id ?? item.tailor_run_id;
                  const score =
                    item.tailor_run?.recruiter_score ?? item.tailor_run?.overall_score ?? null;
                  const canSkip = item.status === "queued" || item.status === "waiting_hitl";
                  const progress = Math.max(0, Math.min(100, item.progress_pct ?? 0));

                  return (
                    <li
                      key={item.id}
                      className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-200">
                              #{item.position}
                            </span>
                            <h4 className="truncate text-sm font-semibold text-white">
                              {heading}
                            </h4>
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                            {jobMeta?.ats_platform ? (
                              <span className="rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-300">
                                {getAtsLabel(jobMeta.ats_platform)}
                              </span>
                            ) : null}
                            {jobMeta?.target_cv_language ? (
                              <span className="rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-300">
                                {getLanguageLabel(jobMeta.target_cv_language)}
                              </span>
                            ) : null}
                            {safeUrl ? (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="max-w-md truncate text-sky-300 hover:underline"
                              >
                                {safeUrl}
                              </a>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${getStatusBadgeClass(item.status)}`}
                          >
                            {formatStatusLabel(item.status)}
                          </span>
                          {canSkip ? (
                            <button
                              type="button"
                              onClick={() => void handleSkipItem(item.id)}
                              disabled={skippingItemId === item.id}
                              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white disabled:opacity-50"
                            >
                              {skippingItemId === item.id
                                ? t("batches.skipping")
                                : t("batches.skipJob")}
                            </button>
                          ) : null}
                        </div>
                      </div>

                      {/* Item progress bar */}
                      <div className="mt-3">
                        <div className="flex items-center justify-between text-xs text-slate-400">
                          <span>{item.stage_label || formatStatusLabel(item.status)}</span>
                          <span>{progress}%</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              item.status === "completed"
                                ? "bg-emerald-400"
                                : item.status === "failed"
                                  ? "bg-rose-400"
                                  : item.status === "waiting_hitl"
                                    ? "bg-amber-400"
                                    : "bg-sky-400"
                            }`}
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>

                      {/* Completed exports + score */}
                      {item.status === "completed" && runId ? (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-3.5 py-2.5">
                          <div className="flex items-center gap-2">
                            {score !== null ? (
                              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                                {t("batches.recruiterScoreBadge", { score })}
                              </span>
                            ) : (
                              <span className="text-xs text-emerald-200">
                                {t("batches.tailoredCvReady")}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/delivery/${encodeURIComponent(runId)}`}
                              className="rounded-lg border border-sky-500/50 bg-sky-500/20 px-3 py-1 text-xs font-semibold text-sky-100 transition hover:bg-sky-500/30"
                            >
                              {t("common.openDeliveryPanel")}
                            </Link>
                            {(() => {
                              const rawFormats =
                                item.tailor_run?.available_formats ??
                                item.tailor_run?.export_formats ??
                                [];
                              const validFormats = rawFormats.filter((fmt) =>
                                EXPORT_FORMATS.has(fmt.toLowerCase()),
                              );
                              const formats =
                                validFormats.length > 0 ? validFormats : ["pdf", "docx", "md"];
                              return formats.map((fmt) => (
                                <a
                                  key={fmt}
                                  href={`/api/backend/api/v1/tailor/runs/${runId}/export/${fmt.toLowerCase()}`}
                                  download
                                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-semibold uppercase text-slate-100 transition hover:border-emerald-400 hover:text-emerald-200"
                                >
                                  {fmt}
                                </a>
                              ));
                            })()}
                          </div>
                        </div>
                      ) : null}

                      {/* Failed banner */}
                      {item.status === "failed" && item.error_message ? (
                        <div
                          role="alert"
                          className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200"
                        >
                          {item.error_message}
                        </div>
                      ) : null}

                      {/* Inline HITL Card */}
                      {item.status === "waiting_hitl" && item.hitl_type ? (
                        <HitlCard
                          key={`${item.id}-${item.hitl_type}`}
                          hitlType={item.hitl_type}
                          payload={item.hitl_payload}
                          submitting={submittingItemId === item.id}
                          skipping={skippingItemId === item.id}
                          error={itemErrors[item.id] ?? null}
                          onSubmitManualPaste={(body) => handleManualPaste(item.id, body)}
                          onSubmitAnswers={(body) => handleAnswers(item.id, body)}
                          onSubmitConflictResolutions={(body) =>
                            handleConflictResolutions(item.id, body)
                          }
                          onSkip={() => handleSkipItem(item.id)}
                        />
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
