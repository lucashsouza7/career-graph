"use client";

import Link from "next/link";
import {
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Briefcase,
  Check,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Info,
  KeyRound,
  Layers,
  Lock,
  MessageSquare,
  Puzzle,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { ExtensionInstallGuide } from "@/components/extension-install-guide";
import { formatFileSize, formatLocalTimestamp } from "@/lib/format";
import { type TranslationKey, useI18n } from "@/lib/i18n";
import { useToast } from "@/lib/toast";
import { fetchSystemHealth, type HealthPayload } from "@/lib/version-status";

type SetupStep = 1 | 2 | 3 | 4 | 5 | 6;

type ProviderId =
  | "gemini"
  | "openai"
  | "anthropic"
  | "github_models"
  | "azure_openai"
  | "ollama";

type CloudProviderId = Exclude<ProviderId, "ollama">;

type AgentId = "agent_0" | "agent_1" | "agent_2" | "agent_3" | "agent_4";

interface VaultStatus {
  mode: "auto_key" | "passphrase";
  unlocked: boolean;
}

interface AgentOverride {
  provider: ProviderId;
  model: string;
}

interface RoutingConfig {
  default_provider: ProviderId;
  default_model: string;
  ollama_base_url: string;
  azure_endpoint: string | null;
  azure_api_version: string;
  github_models_base_url: string;
  fallback_to_ollama_on_exhausted: boolean;
  ollama_fallback_model: string | null;
  agent_overrides: Record<AgentId, AgentOverride | null>;
}

type KeyHealthStatus =
  | "ACTIVE"
  | "COOLDOWN_RATE_LIMIT"
  | "EXHAUSTED_QUOTA"
  | "INVALID_KEY";

interface KeyModelHealth {
  model_name: string;
  status: KeyHealthStatus;
  cooldown_until: string | null;
  last_error_code: string | null;
  updated_at: string | null;
}

interface LlmApiKey {
  id: string;
  provider: ProviderId;
  masked_key: string;
  priority: number;
  enabled: boolean;
  is_invalid: boolean;
  model_health: KeyModelHealth[];
}

interface ProviderModelsResponse {
  provider: string;
  source: string;
  models: Array<string | { id?: string; name?: string }>;
  default_model?: string | null;
  cached?: boolean;
}

interface ProviderModelCatalog {
  source: string;
  models: string[];
  defaultModel: string | null;
}

interface OllamaInstalledModel {
  name: string;
  size_gb: number;
}

interface OllamaInspectRawResponse {
  installed: boolean;
  base_url: string;
  installed_models?: Array<OllamaInstalledModel | string>;
  models?: Array<OllamaInstalledModel | string>;
  ram_gb?: number;
  cpu_cores?: number;
  recommended_model?: string;
  lightweight_model?: string | null;
  hardware?: {
    ram_gb?: number;
    cpu_cores?: number;
  };
  recommendation?: {
    recommended_model?: string;
    lightweight_model?: string | null;
  };
}

interface OllamaInspectState {
  installed: boolean;
  base_url: string;
  models: OllamaInstalledModel[];
  ram_gb: number;
  cpu_cores: number;
  recommended_model: string;
  lightweight_model: string | null;
}

interface OllamaPullResponse {
  ok: boolean;
  model: string;
  message?: string;
}

type InstallerOs = "macos" | "windows" | "linux";

type PoolKeyStatus = "untested" | "testing" | "verified" | "error";

interface KeyTestResult {
  ok: boolean;
  provider: string;
  model_name: string;
  status: string;
  message: string;
}

interface OllamaTestResult {
  ok: boolean;
  base_url: string;
  models: string[];
  tested_model: string | null;
  message: string;
}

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
  question_pt?: string | null;
  rationale: string;
  rationale_pt?: string | null;
  answered: boolean;
  skipped: boolean;
  answer?: string | null;
  answer_en?: string | null;
  answer_pt?: string | null;
}

function getLocalizedAnswer(
  question: InterviewQuestion | undefined,
  currentLocale: string,
): string {
  if (!question) {
    return "";
  }
  if (currentLocale === "pt-BR") {
    return question.answer_pt || question.answer || question.answer_en || "";
  }
  return question.answer_en || question.answer || question.answer_pt || "";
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
  content_pt?: string | null;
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

interface BulkKeysResponse {
  keys?: LlmApiKey[];
  created?: LlmApiKey[];
  created_count?: number;
  count?: number;
  duplicates_skipped?: number;
}

interface ValidationModalState {
  open: boolean;
  provider: CloudProviderId;
  running: boolean;
  stopped: boolean;
  refreshingModels: boolean;
  current: number;
  total: number;
  verifiedCount: number;
  failedCount: number;
  failedKeys: LlmApiKey[];
  latestKey: {
    maskedKey: string;
    provider: ProviderId;
    status: "testing" | "verified" | "failed";
  } | null;
}

const MAX_CV_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".md", ".txt"];
const PROVIDER_ORDER_STORAGE_KEY = "careergraph.prefs.providerOrder";
const SETUP_EXTENSION_DONE_STORAGE_KEY = "careergraph.setup.extensionStepDone";
const SETUP_COMPLETED_STORAGE_KEY = "careergraph.setup.completed";

const CLOUD_PROVIDERS: ReadonlyArray<{
  id: CloudProviderId;
  label: string;
  freeTier: boolean;
}> = [
  {
    id: "gemini",
    label: "Google Gemini",
    freeTier: true,
  },
  {
    id: "openai",
    label: "OpenAI",
    freeTier: false,
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    freeTier: false,
  },
  {
    id: "github_models",
    label: "GitHub Models",
    freeTier: true,
  },
  {
    id: "azure_openai",
    label: "Azure OpenAI",
    freeTier: false,
  },
];

const DEFAULT_ROUTING: RoutingConfig = {
  default_provider: "gemini",
  default_model: "",
  ollama_base_url: "http://host.docker.internal:11434",
  azure_endpoint: null,
  azure_api_version: "2024-10-21",
  github_models_base_url: "https://models.inference.ai.azure.com",
  fallback_to_ollama_on_exhausted: false,
  ollama_fallback_model: null,
  agent_overrides: {
    agent_0: null,
    agent_1: null,
    agent_2: null,
    agent_3: null,
    agent_4: null,
  },
};

const STEPS: ReadonlyArray<{ id: SetupStep; labelKey: TranslationKey }> = [
  { id: 1, labelKey: "setup.step1Short" },
  { id: 2, labelKey: "setup.step2Short" },
  { id: 3, labelKey: "setup.step3Short" },
  { id: 4, labelKey: "setup.step4Short" },
  { id: 5, labelKey: "setup.step5Short" },
  { id: 6, labelKey: "setup.step6Short" },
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

function getProviderDisplayName(provider: string): string {
  if (provider === "ollama") {
    return "Ollama";
  }
  return (
    CLOUD_PROVIDERS.find((item) => item.id === provider)?.label ?? provider
  );
}

function pickSensibleModel(
  models: string[],
  preferred?: string | null,
): string {
  if (models.length === 0) {
    return "";
  }
  const trimmedPreferred = preferred?.trim();
  if (trimmedPreferred && models.includes(trimmedPreferred)) {
    return trimmedPreferred;
  }
  const exactGeminiFlash = models.find((m) => m === "gemini-2.5-flash");
  if (exactGeminiFlash) {
    return exactGeminiFlash;
  }
  const gemini25Flash = models.find((m) => m.includes("gemini-2.5-flash"));
  if (gemini25Flash) {
    return gemini25Flash;
  }
  const gemini3 = models.find((m) => m.includes("gemini-3"));
  if (gemini3) {
    return gemini3;
  }
  return models[0];
}

function getKeyPoolStatus(
  key: LlmApiKey,
  testingKeyId: string | null,
  localResults: Record<string, "verified" | "error">,
): PoolKeyStatus {
  if (testingKeyId === key.id) {
    return "testing";
  }
  const local = localResults[key.id];
  if (local) {
    return local;
  }
  if (key.is_invalid) {
    return "error";
  }
  if (key.model_health.some((entry) => entry.status === "ACTIVE")) {
    return "verified";
  }
  if (
    key.model_health.some(
      (entry) =>
        entry.status === "INVALID_KEY" ||
        entry.status === "EXHAUSTED_QUOTA" ||
        entry.status === "COOLDOWN_RATE_LIMIT",
    )
  ) {
    return "error";
  }
  return "untested";
}

function readStoredProviderOrder(): ProviderId[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(PROVIDER_ORDER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const validIds: ReadonlySet<string> = new Set([
      "gemini",
      "openai",
      "anthropic",
      "github_models",
      "azure_openai",
      "ollama",
    ]);
    return parsed.filter(
      (item): item is ProviderId =>
        typeof item === "string" && validIds.has(item),
    );
  } catch {
    return [];
  }
}

function writeStoredProviderOrder(order: ProviderId[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      PROVIDER_ORDER_STORAGE_KEY,
      JSON.stringify(order),
    );
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function readSetupFlag(key: string): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeSetupFlag(key: string, value: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (value) {
      window.localStorage.setItem(key, "1");
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function detectClientOs(): InstallerOs {
  if (typeof navigator === "undefined") {
    return "macos";
  }
  const ua = `${navigator.userAgent} ${navigator.platform}`.toLowerCase();
  if (ua.includes("win")) {
    return "windows";
  }
  if (ua.includes("linux") && !ua.includes("android")) {
    return "linux";
  }
  return "macos";
}

function sanitizeModelIdForScript(model: string): string {
  const cleaned = model.trim().replace(/[^a-zA-Z0-9._:/-]/g, "");
  return cleaned || "qwen3:8b";
}

function buildOllamaInstallerScript(
  os: InstallerOs,
  rawModel: string,
): { filename: string; content: string; mimeType: string } {
  const model = sanitizeModelIdForScript(rawModel);

  if (os === "macos") {
    return {
      filename: "install-ollama-careergraph.command",
      mimeType: "text/plain;charset=utf-8",
      content: [
        "#!/usr/bin/env bash",
        "set -e",
        "",
        'echo "=== CareerGraph Local Ollama Setup (macOS) ==="',
        "if ! command -v ollama >/dev/null 2>&1; then",
        '  echo "Installing Ollama..."',
        "  curl -fsSL https://ollama.com/install.sh | sh",
        "else",
        '  echo "Ollama is already installed."',
        "fi",
        "",
        'echo "Configuring OLLAMA_HOST=0.0.0.0:11434 for Docker access..."',
        'launchctl setenv OLLAMA_HOST "0.0.0.0:11434" || true',
        "export OLLAMA_HOST=0.0.0.0:11434",
        "",
        "if ! curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then",
        '  echo "Starting Ollama server on port 11434..."',
        "  nohup env OLLAMA_HOST=0.0.0.0:11434 ollama serve >/tmp/ollama-careergraph.log 2>&1 &",
        "  for i in 1 2 3 4 5 6 7 8 9 10; do",
        "    if curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then break; fi",
        "    sleep 1",
        "  done",
        "fi",
        "",
        `echo "Downloading recommended model: ${model}..."`,
        `ollama pull "${model}"`,
        "",
        'echo ""',
        'echo "Done! Return to CareerGraph and click Re-detect Ollama."',
        'read -p "Press Enter to close..."',
        "",
      ].join("\n"),
    };
  }

  if (os === "windows") {
    return {
      filename: "install-ollama-careergraph.ps1",
      mimeType: "text/plain;charset=utf-8",
      content: [
        '$ErrorActionPreference = "Stop"',
        'Write-Host "=== CareerGraph Local Ollama Setup (Windows) ==="',
        "",
        "if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {",
        '  Write-Host "Installing Ollama via winget..."',
        "  winget install -e --id Ollama.Ollama --accept-source-agreements --accept-package-agreements",
        "} else {",
        '  Write-Host "Ollama is already installed."',
        "}",
        "",
        'Write-Host "Configuring OLLAMA_HOST=0.0.0.0:11434 for Docker access..."',
        '[Environment]::SetEnvironmentVariable("OLLAMA_HOST", "0.0.0.0:11434", "User")',
        '$env:OLLAMA_HOST = "0.0.0.0:11434"',
        "",
        "try {",
        '  Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 2 | Out-Null',
        "} catch {",
        '  Write-Host "Starting Ollama server on port 11434..."',
        '  Start-Process -FilePath "ollama" -ArgumentList "serve" -WindowStyle Hidden',
        "  Start-Sleep -Seconds 3",
        "}",
        "",
        `Write-Host "Downloading recommended model: ${model}..."`,
        `ollama pull "${model}"`,
        "",
        'Write-Host ""',
        'Write-Host "Done! Return to CareerGraph and click Re-detect Ollama."',
        'Read-Host "Press Enter to close"',
        "",
      ].join("\r\n"),
    };
  }

  return {
    filename: "install-ollama-careergraph.sh",
    mimeType: "text/plain;charset=utf-8",
    content: [
      "#!/usr/bin/env bash",
      "set -e",
      "",
      'echo "=== CareerGraph Local Ollama Setup (Linux) ==="',
      "if ! command -v ollama >/dev/null 2>&1; then",
      '  echo "Installing Ollama..."',
      "  curl -fsSL https://ollama.com/install.sh | sh",
      "else",
      '  echo "Ollama is already installed."',
      "fi",
      "",
      'echo "Configuring OLLAMA_HOST=0.0.0.0:11434 for Docker access..."',
      "export OLLAMA_HOST=0.0.0.0:11434",
      "if ! curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then",
      "  nohup env OLLAMA_HOST=0.0.0.0:11434 ollama serve >/tmp/ollama-careergraph.log 2>&1 &",
      "  for i in 1 2 3 4 5 6 7 8 9 10; do",
      "    if curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then break; fi",
      "    sleep 1",
      "  done",
      "fi",
      "",
      `echo "Downloading recommended model: ${model}..."`,
      `ollama pull "${model}"`,
      "",
      'echo ""',
      'echo "Done! Return to CareerGraph and click Re-detect Ollama."',
      "",
    ].join("\n"),
  };
}

function isOllamaModelInstalled(
  installedModels: OllamaInstalledModel[],
  targetModel: string,
): boolean {
  const normalizedTarget = targetModel.trim().toLowerCase();
  if (!normalizedTarget) return false;
  return installedModels.some((item) => {
    const candidate = item.name.trim().toLowerCase();
    return (
      candidate === normalizedTarget ||
      (!normalizedTarget.includes(":") &&
        candidate.startsWith(`${normalizedTarget}:`))
    );
  });
}

function OllamaInstallModal({
  open,
  recommendedModel,
  onClose,
  onRedetect,
}: {
  open: boolean;
  recommendedModel: string;
  onClose: () => void;
  onRedetect: () => void;
}) {
  const { t } = useI18n();
  const [selectedOs, setSelectedOs] = useState<InstallerOs>(() =>
    detectClientOs(),
  );
  const [downloadedFilename, setDownloadedFilename] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  const script = buildOllamaInstallerScript(selectedOs, recommendedModel);

  function handleDownloadScript() {
    const blob = new Blob([script.content], { type: script.mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = script.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setDownloadedFilename(script.filename);
  }

  const runHint =
    selectedOs === "macos"
      ? t("setup.ollamaModalRunHintMac")
      : selectedOs === "windows"
        ? t("setup.ollamaModalRunHintWin")
        : t("setup.ollamaModalRunHintLinux", { filename: script.filename });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ollama-install-modal-title"
        className="w-full max-w-lg rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3
              id="ollama-install-modal-title"
              className="font-display text-lg font-semibold text-[var(--text-primary)]"
            >
              {t("setup.ollamaModalTitle")}
            </h3>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {t("setup.ollamaModalSubtitle", { model: recommendedModel })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="rounded-[var(--radius-sm)] p-1 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div
            className="flex items-start gap-2.5 rounded-[var(--radius-sm)] border px-3.5 py-3 text-xs leading-relaxed"
            style={{
              backgroundColor: "var(--status-info-soft)",
              borderColor: "var(--status-info)",
              color: "var(--status-info)",
            }}
          >
            <Info
              className="mt-0.5 h-4 w-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{t("setup.ollamaModalDockerNote")}</span>
          </div>

          <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 text-xs text-[var(--text-primary)]">
            <p className="font-semibold">{t("setup.ollamaModalStepsTitle")}</p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[var(--text-muted)]">
              <li>{t("setup.ollamaModalStep1")}</li>
              <li>{t("setup.ollamaModalStep2")}</li>
              <li>
                {t("setup.ollamaModalStep3", { model: recommendedModel })}
              </li>
            </ol>
          </div>

          <div>
            <span className="block text-xs font-semibold text-[var(--text-primary)]">
              {t("setup.ollamaModalOsLabel")}
            </span>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(
                [
                  { id: "macos", label: "macOS" },
                  { id: "windows", label: "Windows" },
                  { id: "linux", label: "Linux" },
                ] as const
              ).map((item) => {
                const active = selectedOs === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedOs(item.id);
                      setDownloadedFilename(null);
                    }}
                    className={`rounded-[var(--radius-sm)] border px-3 py-2 text-xs font-semibold transition-colors duration-150 ${
                      active
                        ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={handleDownloadScript}
              className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)]"
            >
              <Download
                className="h-4 w-4"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                {t("setup.ollamaModalDownloadBtn", {
                  filename: script.filename,
                })}
              </span>
            </button>

            {downloadedFilename && (
              <p
                className="flex items-center gap-1.5 text-xs font-medium"
                style={{ color: "var(--status-success)" }}
              >
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  {t("setup.ollamaModalDownloaded", {
                    filename: downloadedFilename,
                  })}
                </span>
              </p>
            )}

            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              {runHint}
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
          >
            {t("common.close")}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onRedetect();
            }}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)]"
          >
            <RefreshCw
              className="h-3.5 w-3.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{t("setup.ollamaModalAfterInstallBtn")}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function KeyValidationModal({
  state,
  deleteFailedBusy,
  onStop,
  onDeleteFailed,
  onClose,
}: {
  state: ValidationModalState | null;
  deleteFailedBusy: boolean;
  onStop: () => void;
  onDeleteFailed: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();

  useEffect(() => {
    if (!state?.open || state.running) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [state?.open, state?.running, onClose]);

  if (!state?.open) {
    return null;
  }

  const ratio =
    state.total > 0 ? Math.min(1, Math.max(0, state.current / state.total)) : 0;

  const titleKey: TranslationKey = state.running
    ? "setup.validationModal.titleRunning"
    : state.stopped
      ? "setup.validationModal.titleStopped"
      : "setup.validationModal.titleDone";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="presentation"
      onClick={(event) => {
        if (!state.running && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="key-validation-modal-title"
        className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
        style={{ boxShadow: "var(--shadow-md)" }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3
              id="key-validation-modal-title"
              className="font-display text-base font-semibold text-[var(--text-primary)]"
            >
              {t(titleKey)}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {getProviderDisplayName(state.provider)}
            </p>
          </div>
          {!state.running && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t("common.close")}
              className="rounded-[var(--radius-sm)] p-1 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="mt-4 space-y-4">
          {/* Progress Counter & GPU-Accelerated Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                {t("setup.validationModal.progressCounter", {
                  current: state.current,
                  total: state.total,
                })}
              </span>
              <span className="font-mono tabular-nums text-[var(--text-muted)]">
                {Math.round(ratio * 100)}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-subtle)]">
              <div
                className="h-full w-full origin-left rounded-full bg-[var(--accent-primary)] transition-transform duration-150 ease-out"
                style={{ transform: `scaleX(${ratio})` }}
              />
            </div>
          </div>

          {/* Live Current / Latest Key Tested Card */}
          {state.latestKey && (
            <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                {t("setup.validationModal.currentKeyLabel")}
              </p>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <code className="truncate font-mono text-xs font-semibold text-[var(--text-primary)]">
                  {state.latestKey.maskedKey}
                </code>
                <span
                  className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                  style={
                    state.latestKey.status === "verified"
                      ? {
                          backgroundColor: "var(--status-success-soft)",
                          color: "var(--status-success)",
                        }
                      : state.latestKey.status === "failed"
                        ? {
                            backgroundColor: "var(--status-danger-soft)",
                            color: "var(--status-danger)",
                          }
                        : {
                            backgroundColor: "var(--status-info-soft)",
                            color: "var(--status-info)",
                          }
                  }
                >
                  {state.latestKey.status === "testing" && (
                    <RefreshCw
                      className="h-3 w-3 animate-spin"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {state.latestKey.status === "verified"
                      ? t("setup.validationModal.statusVerified")
                      : state.latestKey.status === "failed"
                        ? t("setup.validationModal.statusFailed")
                        : t("setup.validationModal.statusTesting")}
                  </span>
                </span>
              </div>
            </div>
          )}

          {/* Running Summary Badges */}
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-xs font-semibold tabular-nums"
              style={{
                backgroundColor: "var(--status-success-soft)",
                color: "var(--status-success)",
              }}
            >
              <CheckCircle2
                className="h-3.5 w-3.5"
                strokeWidth={2}
                aria-hidden="true"
              />
              <span>
                {t("setup.validationModal.verifiedCount", {
                  count: state.verifiedCount,
                })}
              </span>
            </span>
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-xs font-semibold tabular-nums"
              style={{
                backgroundColor: "var(--status-danger-soft)",
                color: "var(--status-danger)",
              }}
            >
              <AlertTriangle
                className="h-3.5 w-3.5"
                strokeWidth={2}
                aria-hidden="true"
              />
              <span>
                {t("setup.validationModal.failedCount", {
                  count: state.failedCount,
                })}
              </span>
            </span>
          </div>

          {state.refreshingModels && (
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <RefreshCw
                className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                {t("setup.validationModal.refreshingModels", {
                  provider: getProviderDisplayName(state.provider),
                })}
              </span>
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          {state.running ? (
            <button
              type="button"
              onClick={onStop}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
            >
              <Square className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
              <span>{t("setup.stopTestingBtn")}</span>
            </button>
          ) : (
            <>
              {state.failedKeys.length > 0 && (
                <button
                  type="button"
                  disabled={deleteFailedBusy}
                  onClick={onDeleteFailed}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-3.5 py-2 text-xs font-semibold transition-colors duration-150 disabled:opacity-60"
                  style={{
                    backgroundColor: "var(--status-danger-soft)",
                    borderColor: "var(--status-danger)",
                    color: "var(--status-danger)",
                  }}
                >
                  <Trash2
                    className="h-3.5 w-3.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>
                    {deleteFailedBusy
                      ? t("setup.deletingFailed")
                      : t("setup.deleteAllFailedBtn", {
                          count: state.failedKeys.length,
                        })}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)]"
              >
                <span>{t("setup.validationModal.doneBtn")}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function SetupWizard() {
  const { t, locale } = useI18n();
  const { notify } = useToast();
  const [step, setStep] = useState<SetupStep>(1);

  // Step 1: System Health
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);

  // Core onboarding, vault, and routing status
  const [statusLoading, setStatusLoading] = useState(true);
  const [status, setStatus] = useState<OnboardingStatus | null>(null);
  const [vault, setVault] = useState<VaultStatus>({
    mode: "auto_key",
    unlocked: true,
  });
  const [routing, setRouting] = useState<RoutingConfig>(DEFAULT_ROUTING);

  // Step 2: Inline Vault Unlock + AI Provider Setup
  const [unlockPassphrase, setUnlockPassphrase] = useState("");
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [aiTab, setAiTab] = useState<"cloud" | "ollama">("cloud");

  // Saved key pool & live validation state
  const [savedKeys, setSavedKeys] = useState<LlmApiKey[]>([]);
  const [keyTestResults, setKeyTestResults] = useState<
    Record<string, "verified" | "error">
  >({});
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [validationModal, setValidationModal] =
    useState<ValidationModalState | null>(null);
  const cancelValidationRef = useRef(false);
  const [deletingKeyId, setDeletingKeyId] = useState<string | null>(null);
  const [deleteFailedBusy, setDeleteFailedBusy] = useState(false);

  // Cloud form (Single Key + Bulk Paste)
  const [cloudProvider, setCloudProvider] = useState<CloudProviderId>("gemini");
  const [cloudInputMode, setCloudInputMode] = useState<"single" | "bulk">(
    "single",
  );
  const [cloudModel, setCloudModel] = useState("");
  const [cloudApiKey, setCloudApiKey] = useState("");
  const [showApiKey, setShowApiKey] = useState(false);
  const [bulkKeysText, setBulkKeysText] = useState("");
  const [azureEndpoint, setAzureEndpoint] = useState("");
  const [azureApiVersion, setAzureApiVersion] = useState("2024-10-21");
  const [cloudBusy, setCloudBusy] = useState(false);
  const [liveModelsByProvider, setLiveModelsByProvider] = useState<
    Partial<Record<CloudProviderId, ProviderModelCatalog>>
  >({});
  const [modelsLoading, setModelsLoading] = useState(false);

  // Ollama form & smart auto-detection
  const [ollamaBaseUrl, setOllamaBaseUrl] = useState(
    "http://host.docker.internal:11434",
  );
  const [ollamaModel, setOllamaModel] = useState("qwen3:14b");
  const [ollamaDetectBusy, setOllamaDetectBusy] = useState(false);
  const [ollamaSaveBusy, setOllamaSaveBusy] = useState(false);
  const [ollamaResult, setOllamaResult] = useState<OllamaTestResult | null>(
    null,
  );
  const [ollamaInspect, setOllamaInspect] = useState<OllamaInspectState | null>(
    null,
  );
  const [ollamaInspectBusy, setOllamaInspectBusy] = useState(false);
  const [ollamaPullingModel, setOllamaPullingModel] = useState<string | null>(
    null,
  );
  const [ollamaInstallModalOpen, setOllamaInstallModalOpen] = useState(false);

  // Provider priority flow state
  const [providerOrder, setProviderOrder] = useState<ProviderId[]>([]);
  const [priorityBusy, setPriorityBusy] = useState(false);

  // Step 3: Base CV upload
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [facts, setFacts] = useState<ExtractedFact[]>([]);

  // Step 4: Profile Deep-Dive & Conflicts
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const [answerText, setAnswerText] = useState("");
  const [interviewBusy, setInterviewBusy] = useState(false);
  const [lastAddedFacts, setLastAddedFacts] = useState<ExtractedFact[]>([]);
  const [conflicts, setConflicts] = useState<FactConflict[]>([]);
  const [conflictsLoading, setConflictsLoading] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [contextNotes, setContextNotes] = useState<Record<string, string>>({});
  const [completeBusy, setCompleteBusy] = useState(false);
  const [step4ExplicitlyDone, setStep4ExplicitlyDone] = useState(false);

  // Step 5 & 6: Browser Extension & Completion Persistence
  const [step5Handled, setStep5Handled] = useState(false);
  const [setupCompleted, setSetupCompleted] = useState(false);

  const loadHealth = useCallback(async () => {
    setHealthLoading(true);
    const payload = await fetchSystemHealth();
    setHealth(payload);
    setHealthLoading(false);
  }, []);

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
    const res = await apiJson<{ facts: ExtractedFact[]; total: number }>(
      "api/v1/rag/facts",
    );
    if (res.ok && res.data) {
      setFacts(res.data.facts);
    }
  }, []);

  const loadKeys = useCallback(async () => {
    const res = await apiJson<{ keys: LlmApiKey[] }>("api/v1/llm/keys");
    if (res.ok && res.data) {
      setSavedKeys(res.data.keys);
    }
  }, []);

  const loadProviderModels = useCallback(
    async (
      provider: CloudProviderId,
      refresh = false,
      notifyOnResult = false,
    ): Promise<string[]> => {
      setModelsLoading(true);
      const res = await apiJson<ProviderModelsResponse>(
        `api/v1/llm/models?provider=${encodeURIComponent(provider)}&refresh=${refresh ? "true" : "false"}`,
      );
      setModelsLoading(false);

      if (!res.ok || !res.data) {
        if (notifyOnResult) {
          notify({
            variant: "error",
            titleKey:
              res.status === 0
                ? "common.backendUnreachable"
                : "setup.modelsRefreshFailed",
            params: { provider: getProviderDisplayName(provider) },
          });
        }
        return [];
      }

      const normalizedModels = Array.from(
        new Set(
          (res.data.models ?? [])
            .map((item) =>
              typeof item === "string"
                ? item.trim()
                : (item?.id ?? item?.name ?? "").trim(),
            )
            .filter((item) => item.length > 0),
        ),
      ).sort((a, b) => a.localeCompare(b));

      const defaultModel = res.data.default_model?.trim() || null;
      const catalog: ProviderModelCatalog = {
        source: res.data.source,
        models: normalizedModels,
        defaultModel,
      };

      setLiveModelsByProvider((prev) => ({
        ...prev,
        [provider]: catalog,
      }));

      if (normalizedModels.length > 0) {
        setCloudModel((current) =>
          pickSensibleModel(normalizedModels, current || defaultModel),
        );
        if (notifyOnResult) {
          notify({
            variant: "success",
            titleKey: "setup.modelsRefreshedSuccess",
            params: {
              count: normalizedModels.length,
              provider: getProviderDisplayName(provider),
            },
          });
        }
      } else if (notifyOnResult) {
        notify({
          variant: "error",
          titleKey: "setup.modelsRefreshFailed",
          params: { provider: getProviderDisplayName(provider) },
        });
      }

      return normalizedModels;
    },
    [notify],
  );

  const inspectOllama = useCallback(
    async (overrideUrl?: string) => {
      const targetUrl =
        (overrideUrl ?? ollamaBaseUrl).trim() ||
        "http://host.docker.internal:11434";
      setOllamaInspectBusy(true);
      const res = await apiJson<OllamaInspectRawResponse>(
        `api/v1/llm/ollama/inspect?base_url=${encodeURIComponent(targetUrl)}`,
      );
      setOllamaInspectBusy(false);

      if (!res.ok || !res.data) {
        return;
      }

      const raw = res.data;
      const rawModels = raw.installed_models ?? raw.models ?? [];
      const normalizedModels: OllamaInstalledModel[] = rawModels
        .map((item) =>
          typeof item === "string"
            ? { name: item, size_gb: 0 }
            : {
                name: item.name,
                size_gb:
                  typeof item.size_gb === "number" &&
                  Number.isFinite(item.size_gb)
                    ? item.size_gb
                    : 0,
              },
        )
        .filter((item) => item.name.trim().length > 0);

      const ramGb = raw.ram_gb ?? raw.hardware?.ram_gb ?? 0;
      const cpuCores = raw.cpu_cores ?? raw.hardware?.cpu_cores ?? 0;
      const recommendedModel =
        raw.recommended_model ??
        raw.recommendation?.recommended_model ??
        "qwen3:8b";
      const lightweightModel =
        raw.lightweight_model ??
        raw.recommendation?.lightweight_model ??
        null;

      const parsed: OllamaInspectState = {
        installed: Boolean(raw.installed),
        base_url: raw.base_url || targetUrl,
        models: normalizedModels,
        ram_gb: ramGb,
        cpu_cores: cpuCores,
        recommended_model: recommendedModel,
        lightweight_model: lightweightModel,
      };
      setOllamaInspect(parsed);

      if (parsed.installed && parsed.models.length > 0) {
        setOllamaModel((current) => {
          if (current && isOllamaModelInstalled(parsed.models, current)) {
            return current;
          }
          if (isOllamaModelInstalled(parsed.models, parsed.recommended_model)) {
            return parsed.recommended_model;
          }
          return parsed.models[0].name;
        });
      } else if (parsed.recommended_model) {
        setOllamaModel((current) => current.trim() || parsed.recommended_model);
      }
    },
    [ollamaBaseUrl],
  );

  const loadSetupState = useCallback(async () => {
    setStatusLoading(true);
    const [statusRes, vaultRes, routingRes, keysRes] = await Promise.all([
      apiJson<OnboardingStatus>("api/v1/onboarding/status"),
      apiJson<VaultStatus>("api/v1/vault/status"),
      apiJson<RoutingConfig>("api/v1/llm/routing"),
      apiJson<{ keys: LlmApiKey[] }>("api/v1/llm/keys"),
    ]);

    if (statusRes.ok && statusRes.data) {
      setStatus(statusRes.data);
      if (!statusRes.data.has_base_cv || !statusRes.data.llm_ready) {
        writeSetupFlag(SETUP_EXTENSION_DONE_STORAGE_KEY, false);
        writeSetupFlag(SETUP_COMPLETED_STORAGE_KEY, false);
        setStep5Handled(false);
        setSetupCompleted(false);
      }
      const questions = statusRes.data.session?.questions ?? [];
      const firstOpenIndex = questions.findIndex(
        (q) => !q.answered && !q.skipped,
      );
      const initialIdx = firstOpenIndex >= 0 ? firstOpenIndex : 0;
      setActiveQuestionIndex(initialIdx);
      setAnswerText(questions[initialIdx]?.answer ?? "");

      await Promise.all([
        statusRes.data.active_facts_count > 0 ? loadFacts() : Promise.resolve(),
        loadConflicts(),
      ]);
    }

    if (vaultRes.ok && vaultRes.data) {
      setVault(vaultRes.data);
    }

    if (keysRes.ok && keysRes.data) {
      setSavedKeys(keysRes.data.keys);
    }

    if (routingRes.ok && routingRes.data) {
      const mergedRouting: RoutingConfig = {
        ...DEFAULT_ROUTING,
        ...routingRes.data,
        agent_overrides: {
          ...DEFAULT_ROUTING.agent_overrides,
          ...(routingRes.data.agent_overrides ?? {}),
        },
      };
      setRouting(mergedRouting);
      setOllamaBaseUrl(
        mergedRouting.ollama_base_url || "http://host.docker.internal:11434",
      );
      setAzureEndpoint(mergedRouting.azure_endpoint ?? "");
      setAzureApiVersion(mergedRouting.azure_api_version || "2024-10-21");
      if (mergedRouting.default_provider === "ollama") {
        setOllamaModel(mergedRouting.default_model || "qwen3:14b");
      } else if (mergedRouting.ollama_fallback_model) {
        setOllamaModel(mergedRouting.ollama_fallback_model);
      }
    }

    setStatusLoading(false);
  }, [loadConflicts, loadFacts]);

  useEffect(() => {
    setProviderOrder(readStoredProviderOrder());
    setStep5Handled(readSetupFlag(SETUP_EXTENSION_DONE_STORAGE_KEY));
    setSetupCompleted(readSetupFlag(SETUP_COMPLETED_STORAGE_KEY));
    void Promise.all([loadHealth(), loadSetupState()]);
  }, [loadHealth, loadSetupState]);

  useEffect(() => {
    const currentQ = status?.session?.questions?.[activeQuestionIndex];
    if (!currentQ) {
      return;
    }
    setAnswerText((prev) => {
      const savedVariants = [
        "",
        currentQ.answer ?? "",
        currentQ.answer_en ?? "",
        currentQ.answer_pt ?? "",
      ];
      if (savedVariants.includes(prev)) {
        return getLocalizedAnswer(currentQ, locale);
      }
      return prev;
    });
  }, [locale, activeQuestionIndex, status?.session?.questions]);

  // Derived readiness gates
  const backendOk = Boolean(health && health.status !== "unavailable");
  const postgresOk = health?.checks.database.status === "ok";
  const pgvectorOk = health?.checks.pgvector.status === "ok";
  const phoenixOk = health?.checks.phoenix?.status === "ok";
  const requiredServicesOk = backendOk && postgresOk && pgvectorOk;

  const vaultLocked = Boolean(status?.vault_locked || !vault.unlocked);
  const aiReady = Boolean(status?.llm_ready && !vaultLocked);
  const cvReady = Boolean(status?.has_base_cv);
  const activeFactsCount = status?.active_facts_count ?? facts.length;
  const pendingConflictsCount = conflicts.length;

  // Derived Step 2 key pool & provider priority state
  const providerKeyCounts = useMemo(() => {
    const counts: Record<CloudProviderId, number> = {
      gemini: 0,
      openai: 0,
      anthropic: 0,
      github_models: 0,
      azure_openai: 0,
    };
    for (const key of savedKeys) {
      if (key.provider !== "ollama" && key.provider in counts) {
        counts[key.provider] += 1;
      }
    }
    return counts;
  }, [savedKeys]);

  const failedKeys = useMemo(
    () =>
      savedKeys.filter(
        (key) =>
          getKeyPoolStatus(key, testingKeyId, keyTestResults) === "error",
      ),
    [savedKeys, testingKeyId, keyTestResults],
  );

  const ollamaVerified = Boolean(
    ollamaResult?.ok ||
      ollamaInspect?.installed ||
      routing.default_provider === "ollama" ||
      routing.fallback_to_ollama_on_exhausted,
  );

  const ollamaTabBadge: { label: string; kind: "success" | "info" } | null =
    routing.default_provider === "ollama"
      ? { label: t("setup.ollamaBadgeDefault"), kind: "success" }
      : routing.fallback_to_ollama_on_exhausted
        ? { label: t("setup.ollamaBadgeFallback"), kind: "info" }
        : ollamaResult?.ok || ollamaInspect?.installed
          ? { label: t("setup.ollamaBadgeReady"), kind: "success" }
          : null;

  // Auto-inspect local Ollama when entering Step 2 or switching to Local Ollama tab
  useEffect(() => {
    if (step === 2 && !statusLoading) {
      void inspectOllama();
    }
  }, [step, statusLoading, aiTab, inspectOllama]);

  // Auto-fetch live provider models when Step 2 is active and selected provider has saved keys
  const activeCloudKeyCount = providerKeyCounts[cloudProvider] ?? 0;
  useEffect(() => {
    if (
      step === 2 &&
      !vaultLocked &&
      activeCloudKeyCount > 0 &&
      !liveModelsByProvider[cloudProvider]
    ) {
      void loadProviderModels(cloudProvider, false);
    }
  }, [
    step,
    vaultLocked,
    cloudProvider,
    activeCloudKeyCount,
    liveModelsByProvider,
    loadProviderModels,
  ]);

  const validatedProviders = useMemo<ProviderId[]>(() => {
    const active: ProviderId[] = [];
    for (const prov of CLOUD_PROVIDERS) {
      const hasVerified = savedKeys.some(
        (key) =>
          key.provider === prov.id &&
          getKeyPoolStatus(key, null, keyTestResults) === "verified",
      );
      if (hasVerified) {
        active.push(prov.id);
      }
    }
    if (ollamaVerified) {
      active.push("ollama");
    }
    return active;
  }, [savedKeys, keyTestResults, ollamaVerified]);

  const orderedValidatedProviders = useMemo<ProviderId[]>(() => {
    const activeSet = new Set(validatedProviders);
    const preserved = providerOrder.filter((id) => activeSet.has(id));
    const missingCloud = validatedProviders.filter(
      (id) => id !== "ollama" && !preserved.includes(id),
    );
    const hasOllamaMissing =
      activeSet.has("ollama") && !preserved.includes("ollama");

    // Insert any newly validated cloud providers before Ollama if Ollama is last
    const result = [...preserved];
    if (missingCloud.length > 0) {
      const ollamaIdx = result.indexOf("ollama");
      if (ollamaIdx >= 0) {
        result.splice(ollamaIdx, 0, ...missingCloud);
      } else {
        result.push(...missingCloud);
      }
    }
    if (hasOllamaMissing) {
      result.push("ollama");
    }
    return result;
  }, [providerOrder, validatedProviders]);

  const questions = status?.session?.questions ?? [];
  const currentQuestion = questions[activeQuestionIndex] ?? null;
  const answeredOrSkippedCount = questions.filter(
    (q) => q.answered || q.skipped,
  ).length;
  const allQuestionsHandled =
    questions.length === 0 || answeredOrSkippedCount === questions.length;
  const step4Completed = Boolean(
    cvReady &&
      ((allQuestionsHandled && pendingConflictsCount === 0) ||
        step4ExplicitlyDone ||
        status?.session?.status === "completed"),
  );
  const step5Completed = Boolean(step4Completed && step5Handled);

  function isStepUnlocked(targetStep: SetupStep): boolean {
    if (targetStep === 1) return true;
    if (targetStep === 2) return requiredServicesOk;
    if (targetStep === 3) return requiredServicesOk && aiReady;
    if (targetStep === 4) return requiredServicesOk && aiReady && cvReady;
    if (targetStep === 5)
      return requiredServicesOk && aiReady && cvReady && step4Completed;
    if (targetStep === 6)
      return (
        requiredServicesOk &&
        aiReady &&
        cvReady &&
        step4Completed &&
        step5Handled
      );
    return false;
  }

  function isStepCompleted(targetStep: SetupStep): boolean {
    if (targetStep === 1) return requiredServicesOk;
    if (targetStep === 2) return aiReady;
    if (targetStep === 3) return cvReady;
    if (targetStep === 4) return step4Completed;
    if (targetStep === 5) return step5Completed;
    if (targetStep === 6) {
      return (
        (step === 6 || setupCompleted) &&
        requiredServicesOk &&
        aiReady &&
        cvReady &&
        step4Completed &&
        step5Handled
      );
    }
    return false;
  }

  // Step 2 handlers
  async function handleUnlockVault(event: FormEvent) {
    event.preventDefault();
    if (!unlockPassphrase) {
      notify({
        variant: "error",
        titleKey: "settings.errEnterPassphrase",
      });
      return;
    }

    setUnlockBusy(true);
    const res = await apiJson<VaultStatus>("api/v1/vault/unlock", {
      method: "POST",
      body: JSON.stringify({ passphrase: unlockPassphrase }),
    });
    setUnlockBusy(false);
    setUnlockPassphrase("");

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errWrongPassphrase",
      });
      return;
    }

    setVault(res.data);
    notify({
      variant: "success",
      titleKey: "settings.vaultUnlockedSuccess",
    });
    await loadSetupState();
  }

  function handleSelectCloudProvider(nextProvider: CloudProviderId) {
    setCloudProvider(nextProvider);
    const cached = liveModelsByProvider[nextProvider];
    if (cached && cached.models.length > 0) {
      setCloudModel(pickSensibleModel(cached.models, cached.defaultModel));
    } else {
      setCloudModel("");
    }
    if ((providerKeyCounts[nextProvider] ?? 0) > 0) {
      void loadProviderModels(nextProvider, false, false);
    }
  }

  async function handleCloudModelChange(nextModel: string) {
    const trimmed = nextModel.trim();
    setCloudModel(trimmed);
    if (!trimmed) {
      return;
    }

    const wasOllamaDefault = routing.default_provider === "ollama";
    const routingPayload: RoutingConfig = {
      ...routing,
      default_provider: cloudProvider,
      default_model: trimmed,
      ollama_base_url:
        routing.ollama_base_url.trim() || "http://host.docker.internal:11434",
      fallback_to_ollama_on_exhausted:
        wasOllamaDefault || routing.fallback_to_ollama_on_exhausted,
      ollama_fallback_model: wasOllamaDefault
        ? routing.default_model || ollamaModel.trim() || "qwen3:14b"
        : routing.ollama_fallback_model,
      azure_endpoint:
        cloudProvider === "azure_openai"
          ? azureEndpoint.trim() || null
          : routing.azure_endpoint,
      azure_api_version:
        cloudProvider === "azure_openai"
          ? azureApiVersion.trim() || "2024-10-21"
          : routing.azure_api_version,
      github_models_base_url:
        routing.github_models_base_url.trim() ||
        "https://models.inference.ai.azure.com",
    };

    const routeRes = await apiJson<RoutingConfig>("api/v1/llm/routing", {
      method: "PUT",
      body: JSON.stringify(routingPayload),
    });

    if (!routeRes.ok || !routeRes.data) {
      notify({
        variant: "error",
        titleKey:
          routeRes.status === 0
            ? "common.backendUnreachable"
            : "settings.errSaveRouting",
      });
      return;
    }

    setRouting(routeRes.data);
    await loadSetupState();
    notify({
      variant: "success",
      titleKey: "setup.modelUpdatedSuccess",
      params: { model: trimmed },
    });
  }

  async function runAutoValidationModal(
    keysToValidate: LlmApiKey[],
    provider: CloudProviderId,
  ) {
    if (keysToValidate.length === 0) {
      return;
    }

    cancelValidationRef.current = false;
    setValidationModal({
      open: true,
      provider,
      running: true,
      stopped: false,
      refreshingModels: false,
      current: 0,
      total: keysToValidate.length,
      verifiedCount: 0,
      failedCount: 0,
      failedKeys: [],
      latestKey: null,
    });

    let verifiedCount = 0;
    let failedCount = 0;
    const failedKeysInRun: LlmApiKey[] = [];
    const activeModelHint =
      provider === cloudProvider && cloudModel.trim()
        ? cloudModel.trim()
        : routing.default_provider === provider && routing.default_model.trim()
          ? routing.default_model.trim()
          : "";

    for (let idx = 0; idx < keysToValidate.length; idx += 1) {
      if (cancelValidationRef.current) {
        break;
      }

      const key = keysToValidate[idx];
      setTestingKeyId(key.id);
      setValidationModal((prev) =>
        prev
          ? {
              ...prev,
              current: idx + 1,
              latestKey: {
                maskedKey: key.masked_key,
                provider: key.provider,
                status: "testing",
              },
            }
          : prev,
      );

      const testRes = await apiJson<KeyTestResult>(
        `api/v1/llm/keys/${key.id}/test`,
        {
          method: "POST",
          body: JSON.stringify(
            activeModelHint ? { model_name: activeModelHint } : {},
          ),
        },
      );

      const passed = Boolean(testRes.ok && testRes.data?.ok);
      if (passed) {
        verifiedCount += 1;
      } else {
        failedCount += 1;
        failedKeysInRun.push(key);
      }

      setKeyTestResults((prev) => ({
        ...prev,
        [key.id]: passed ? "verified" : "error",
      }));

      setValidationModal((prev) =>
        prev
          ? {
              ...prev,
              verifiedCount,
              failedCount,
              failedKeys: [...failedKeysInRun],
              latestKey: {
                maskedKey: key.masked_key,
                provider: key.provider,
                status: passed ? "verified" : "failed",
              },
            }
          : prev,
      );
    }

    setTestingKeyId(null);
    const wasStopped = cancelValidationRef.current;

    setValidationModal((prev) =>
      prev
        ? {
            ...prev,
            refreshingModels: true,
          }
        : prev,
    );

    const refreshedModels = await loadProviderModels(provider, true, false);
    if (verifiedCount > 0 && refreshedModels.length > 0) {
      const chosenModel = pickSensibleModel(
        refreshedModels,
        cloudModel.trim() ||
          (routing.default_provider === provider ? routing.default_model : ""),
      );
      if (chosenModel) {
        setCloudModel(chosenModel);
        const shouldPromoteDefault =
          !aiReady ||
          routing.default_provider === provider ||
          routing.default_provider === "ollama" ||
          !routing.default_model.trim();
        if (shouldPromoteDefault) {
          const wasOllamaDefault = routing.default_provider === "ollama";
          await apiJson<RoutingConfig>("api/v1/llm/routing", {
            method: "PUT",
            body: JSON.stringify({
              ...routing,
              default_provider: provider,
              default_model: chosenModel,
              ollama_base_url:
                routing.ollama_base_url.trim() ||
                "http://host.docker.internal:11434",
              fallback_to_ollama_on_exhausted:
                wasOllamaDefault || routing.fallback_to_ollama_on_exhausted,
              ollama_fallback_model: wasOllamaDefault
                ? routing.default_model || ollamaModel.trim() || "qwen3:14b"
                : routing.ollama_fallback_model,
              azure_endpoint:
                provider === "azure_openai"
                  ? azureEndpoint.trim() || null
                  : routing.azure_endpoint,
              azure_api_version:
                provider === "azure_openai"
                  ? azureApiVersion.trim() || "2024-10-21"
                  : routing.azure_api_version,
              github_models_base_url:
                routing.github_models_base_url.trim() ||
                "https://models.inference.ai.azure.com",
            }),
          });
        }
      }
    }

    await loadSetupState();

    setValidationModal((prev) =>
      prev
        ? {
            ...prev,
            running: false,
            stopped: wasStopped,
            refreshingModels: false,
          }
        : prev,
    );
  }

  async function handleSaveAndTestCloudKey(event: FormEvent) {
    event.preventDefault();

    const trimmedKey = cloudApiKey.trim();
    if (!trimmedKey) {
      notify({ variant: "error", titleKey: "setup.errApiKeyRequired" });
      return;
    }

    setCloudBusy(true);

    // 1. Save API key to local AES-256-GCM vault
    const keyRes = await apiJson<LlmApiKey>("api/v1/llm/keys", {
      method: "POST",
      body: JSON.stringify({
        provider: cloudProvider,
        api_key: trimmedKey,
      }),
    });

    // Always clear the raw key input as soon as the save request completes
    setCloudApiKey("");
    setShowApiKey(false);

    if (keyRes.status === 409) {
      setCloudBusy(false);
      notify({
        variant: "warning",
        titleKey: "setup.keys.duplicateSingleSkipped",
        params: { provider: getProviderDisplayName(cloudProvider) },
      });
      return;
    }

    if (!keyRes.ok || !keyRes.data) {
      setCloudBusy(false);
      notify({
        variant: "error",
        titleKey:
          keyRes.status === 0
            ? "common.backendUnreachable"
            : "settings.errSaveKey",
      });
      return;
    }

    // 2. Persist Azure endpoint if needed before testing
    if (cloudProvider === "azure_openai" && azureEndpoint.trim()) {
      await apiJson<RoutingConfig>("api/v1/llm/routing", {
        method: "PUT",
        body: JSON.stringify({
          ...routing,
          azure_endpoint: azureEndpoint.trim() || null,
          azure_api_version: azureApiVersion.trim() || "2024-10-21",
        }),
      });
    }

    setCloudBusy(false);
    await loadKeys();

    // 3. Immediately open auto-validation progress modal for the newly added key
    await runAutoValidationModal([keyRes.data], cloudProvider);
  }

  async function handleBulkAddCloudKeys(event: FormEvent) {
    event.preventDefault();

    const parsedKeys = bulkKeysText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (parsedKeys.length === 0) {
      notify({ variant: "error", titleKey: "settings.errBulkEmpty" });
      return;
    }

    setCloudBusy(true);
    const res = await apiJson<BulkKeysResponse>("api/v1/llm/keys/bulk", {
      method: "POST",
      body: JSON.stringify({
        provider: cloudProvider,
        api_keys: parsedKeys,
      }),
    });

    if (!res.ok || !res.data) {
      setCloudBusy(false);
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errBulkSave",
      });
      return;
    }

    setBulkKeysText("");

    const createdKeys = res.data.keys ?? res.data.created ?? [];
    const duplicatesSkipped = res.data.duplicates_skipped ?? 0;

    if (duplicatesSkipped > 0) {
      notify({
        variant: "warning",
        titleKey: "setup.keys.duplicatesBulkSkipped",
        params: {
          count: duplicatesSkipped,
          provider: getProviderDisplayName(cloudProvider),
        },
      });
    }

    if (cloudProvider === "azure_openai" && azureEndpoint.trim()) {
      await apiJson<RoutingConfig>("api/v1/llm/routing", {
        method: "PUT",
        body: JSON.stringify({
          ...routing,
          azure_endpoint: azureEndpoint.trim() || null,
          azure_api_version: azureApiVersion.trim() || "2024-10-21",
        }),
      });
    }

    setCloudBusy(false);
    await loadKeys();

    if (createdKeys.length === 0) {
      await loadSetupState();
      return;
    }

    // Immediately auto-validate ONLY the newly added unique keys in the live progress modal
    await runAutoValidationModal(createdKeys, cloudProvider);
  }

  async function handleDeleteSingleKey(key: LlmApiKey) {
    setDeletingKeyId(key.id);
    const res = await apiJson<null>(`api/v1/llm/keys/${key.id}`, {
      method: "DELETE",
    });
    setDeletingKeyId(null);

    if (!res.ok) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errDeleteKey",
        params: { key: key.masked_key },
      });
      return;
    }

    setKeyTestResults((prev) => {
      const next = { ...prev };
      delete next[key.id];
      return next;
    });
    await loadSetupState();
    notify({
      variant: "success",
      titleKey: "settings.keyDeleted",
      params: { key: key.masked_key },
    });
  }

  async function deleteKeysList(keysToDelete: LlmApiKey[]): Promise<number> {
    if (keysToDelete.length === 0) {
      return 0;
    }

    setDeleteFailedBusy(true);
    let deletedCount = 0;
    let hadError = false;

    for (const key of keysToDelete) {
      const res = await apiJson<null>(`api/v1/llm/keys/${key.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        deletedCount += 1;
        setKeyTestResults((prev) => {
          const next = { ...prev };
          delete next[key.id];
          return next;
        });
      } else {
        hadError = true;
      }
    }

    setDeleteFailedBusy(false);
    await loadSetupState();

    if (hadError && deletedCount === 0) {
      notify({
        variant: "error",
        titleKey: "setup.poolDeleteFailedError",
      });
      return 0;
    }

    notify({
      variant: "success",
      titleKey: "setup.poolDeletedFailedSuccess",
      params: { count: deletedCount },
    });
    return deletedCount;
  }

  async function handleDeleteAllFailedKeys() {
    await deleteKeysList(failedKeys);
  }

  async function handleDeleteFailedFromModal() {
    if (!validationModal || validationModal.failedKeys.length === 0) {
      return;
    }
    const deletedCount = await deleteKeysList(validationModal.failedKeys);
    if (deletedCount > 0) {
      setValidationModal((prev) =>
        prev
          ? {
              ...prev,
              failedKeys: [],
              failedCount: 0,
            }
          : prev,
      );
    }
  }

  async function handlePullOllamaModel(modelName: string) {
    const trimmed = modelName.trim();
    if (!trimmed) return;
    setOllamaPullingModel(trimmed);

    const res = await apiJson<OllamaPullResponse>("api/v1/llm/ollama/pull", {
      method: "POST",
      body: JSON.stringify({
        base_url:
          ollamaBaseUrl.trim() || "http://host.docker.internal:11434",
        model: trimmed,
      }),
    });

    setOllamaPullingModel(null);

    if (!res.ok || (res.data && res.data.ok === false)) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "setup.ollamaPullError",
        params: { model: trimmed },
      });
      return;
    }

    await inspectOllama();
    setOllamaModel(trimmed);
    notify({
      variant: "success",
      titleKey: "setup.ollamaPullSuccess",
      params: { model: trimmed },
    });
  }

  async function handleDetectOllama(event: FormEvent) {
    event.preventDefault();
    setOllamaResult(null);
    setOllamaDetectBusy(true);

    const res = await apiJson<OllamaTestResult>("api/v1/llm/ollama/test", {
      method: "POST",
      body: JSON.stringify({
        base_url: ollamaBaseUrl.trim(),
        model_name: ollamaModel.trim() || undefined,
        run_completion: true,
      }),
    });

    setOllamaDetectBusy(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "setup.ollamaUnreachable",
      });
      return;
    }

    setOllamaResult(res.data);
    if (res.data.tested_model) {
      setOllamaModel(res.data.tested_model);
    } else if (res.data.models.length > 0 && !ollamaModel.trim()) {
      setOllamaModel(res.data.models[0]);
    }

    if (res.data.ok) {
      const verifiedModel = res.data.tested_model;
      if (verifiedModel) {
        notify({
          variant: "success",
          titleKey: "setup.ollama.connectedSuccess",
          params: { model: verifiedModel },
        });
      } else if (res.data.models.length > 0) {
        notify({
          variant: "success",
          titleKey: "setup.ollamaConnectedModelsFound",
          params: { count: res.data.models.length },
        });
      } else {
        notify({
          variant: "info",
          titleKey: "setup.ollamaConnectedNoModels",
        });
      }
      return;
    }

    if (res.data.models.length === 0) {
      notify({
        variant: "error",
        titleKey: "setup.ollamaUnreachable",
      });
      return;
    }

    notify({
      variant: "error",
      titleKey: "setup.ollamaModelVerifyFailed",
      params: { model: ollamaModel.trim() || res.data.models[0] },
    });
  }

  async function handleActivateOllama() {
    const trimmedModel = ollamaModel.trim();
    if (!trimmedModel) {
      notify({ variant: "error", titleKey: "setup.errModelRequired" });
      return;
    }

    const hasCloudKeys = savedKeys.some(
      (key) =>
        key.provider !== "ollama" &&
        getKeyPoolStatus(key, null, keyTestResults) !== "error",
    );

    const useAsFallback = hasCloudKeys && routing.default_provider !== "ollama";

    setOllamaSaveBusy(true);
    const payload: RoutingConfig = useAsFallback
      ? {
          ...routing,
          ollama_base_url:
            ollamaBaseUrl.trim() || "http://host.docker.internal:11434",
          fallback_to_ollama_on_exhausted: true,
          ollama_fallback_model: trimmedModel,
        }
      : {
          ...routing,
          default_provider: "ollama",
          default_model: trimmedModel,
          ollama_base_url:
            ollamaBaseUrl.trim() || "http://host.docker.internal:11434",
          fallback_to_ollama_on_exhausted: false,
          ollama_fallback_model: null,
        };

    const res = await apiJson<RoutingConfig>("api/v1/llm/routing", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    setOllamaSaveBusy(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errSaveRouting",
      });
      return;
    }

    await loadSetupState();
    notify({
      variant: "success",
      titleKey: useAsFallback
        ? "setup.ollamaFallbackSuccess"
        : "setup.ollamaConnectedSuccess",
      params: { model: trimmedModel },
    });
  }

  function handleMoveProvider(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (
      targetIndex < 0 ||
      targetIndex >= orderedValidatedProviders.length
    ) {
      return;
    }
    const nextOrder = [...orderedValidatedProviders];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIndex, 0, moved);
    setProviderOrder(nextOrder);
    writeStoredProviderOrder(nextOrder);
  }

  async function handleApplyPriorityFlow() {
    if (orderedValidatedProviders.length < 2) {
      return;
    }

    const primaryProvider = orderedValidatedProviders[0];
    const hasOllamaFallback =
      primaryProvider !== "ollama" &&
      orderedValidatedProviders.includes("ollama");

    const primaryCatalog =
      primaryProvider !== "ollama"
        ? liveModelsByProvider[primaryProvider]
        : undefined;
    const nextModel =
      primaryProvider === "ollama"
        ? ollamaModel.trim() ||
          routing.ollama_fallback_model ||
          "qwen3:14b"
        : routing.default_provider === primaryProvider &&
            routing.default_model.trim()
          ? routing.default_model
          : primaryCatalog && primaryCatalog.models.length > 0
            ? pickSensibleModel(primaryCatalog.models, primaryCatalog.defaultModel)
            : cloudModel.trim() || routing.default_model.trim();

    const payload: RoutingConfig = {
      ...routing,
      default_provider: primaryProvider,
      default_model: nextModel,
      ollama_base_url:
        ollamaBaseUrl.trim() ||
        routing.ollama_base_url ||
        "http://host.docker.internal:11434",
      fallback_to_ollama_on_exhausted: hasOllamaFallback,
      ollama_fallback_model: hasOllamaFallback
        ? ollamaModel.trim() || routing.ollama_fallback_model || "qwen3:14b"
        : null,
    };

    setPriorityBusy(true);
    const res = await apiJson<RoutingConfig>("api/v1/llm/routing", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    setPriorityBusy(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errSaveRouting",
      });
      return;
    }

    writeStoredProviderOrder(orderedValidatedProviders);
    setProviderOrder(orderedValidatedProviders);
    await loadSetupState();
    notify({
      variant: "success",
      titleKey: "setup.prioritySavedSuccess",
      params: { provider: getProviderDisplayName(primaryProvider) },
    });
  }

  // Step 3 handlers: Base CV file validation & upload
  function validateAndSetFile(file: File | null) {
    if (!file) {
      setSelectedFile(null);
      return;
    }

    const lowerName = file.name.toLowerCase();
    const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) =>
      lowerName.endsWith(ext),
    );
    if (!hasAllowedExt) {
      setSelectedFile(null);
      notify({ variant: "error", titleKey: "onboarding.unsupportedFormat" });
      return;
    }

    if (file.size === 0) {
      setSelectedFile(null);
      notify({ variant: "error", titleKey: "onboarding.emptyFile" });
      return;
    }

    if (file.size > MAX_CV_BYTES) {
      setSelectedFile(null);
      notify({ variant: "error", titleKey: "onboarding.fileTooLarge" });
      return;
    }

    setSelectedFile(file);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    validateAndSetFile(event.target.files?.[0] ?? null);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    validateAndSetFile(event.dataTransfer.files?.[0] ?? null);
  }

  async function handleUploadCv(event: FormEvent) {
    event.preventDefault();

    if (!selectedFile) {
      notify({ variant: "error", titleKey: "onboarding.selectFileFirst" });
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
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "onboarding.uploadFailed",
      });
      return;
    }

    const data = res.data;
    setFacts(data.extracted_facts);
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
            pending_conflicts_count:
              prev.pending_conflicts_count + data.new_conflicts.length,
            session: data.session,
          }
        : prev,
    );

    const firstOpenIndex = data.session.questions.findIndex(
      (q) => !q.answered && !q.skipped,
    );
    setActiveQuestionIndex(firstOpenIndex >= 0 ? firstOpenIndex : 0);
    setAnswerText(
      getLocalizedAnswer(
        data.session.questions[firstOpenIndex >= 0 ? firstOpenIndex : 0],
        locale,
      ),
    );
    setStep4ExplicitlyDone(false);
    setStep5Handled(false);

    await Promise.all([loadFacts(), loadConflicts()]);

    notify({
      variant: "success",
      titleKey: "onboarding.uploadSuccess",
      params: {
        factsCount: data.extracted_facts.length,
        filename: data.cv.filename,
        questionsCount: data.session.questions.length,
      },
    });
  }

  // Step 4 handlers: Agent 0 Interview & Conflict Resolution
  async function submitInterviewAnswer(skip: boolean) {
    const session = status?.session;
    const questions = session?.questions ?? [];
    const currentQuestion = questions[activeQuestionIndex];

    if (!session || !currentQuestion) {
      return;
    }

    const trimmed = answerText.trim();
    if (!skip && !trimmed) {
      notify({ variant: "error", titleKey: "onboarding.enterAnswerOrSkip" });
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
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "onboarding.saveAnswerFailed",
      });
      return;
    }

    const data = res.data;
    setLastAddedFacts(data.added_facts);

    setStatus((prev) =>
      prev
        ? {
            ...prev,
            session: data.session,
            active_facts_count:
              prev.active_facts_count + data.added_facts.length,
            pending_conflicts_count:
              prev.pending_conflicts_count + data.new_conflicts.length,
          }
        : prev,
    );

    if (skip) {
      notify({ variant: "info", titleKey: "onboarding.questionSkipped" });
    } else if (data.new_conflicts.length > 0) {
      notify({
        variant: "warning",
        titleKey: "onboarding.answerSavedWithConflicts",
        params: {
          count: data.added_facts.length,
          conflicts: data.new_conflicts.length,
        },
      });
    } else {
      notify({
        variant: "success",
        titleKey: "onboarding.answerSaved",
        params: { count: data.added_facts.length },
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
    setAnswerText(
      getLocalizedAnswer(data.session.questions[targetIndex], locale),
    );

    await Promise.all([loadFacts(), loadConflicts()]);
  }

  async function handleResolveConflict(
    conflictId: string,
    resolution: "keep_old" | "replace" | "keep_both",
  ) {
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
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "onboarding.resolveFailed",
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

    const actionKeys: Record<typeof resolution, TranslationKey> = {
      keep_old: "onboarding.resolvedKeepOld",
      replace: "onboarding.resolvedReplace",
      keep_both: "onboarding.resolvedKeepBoth",
    };
    notify({ variant: "success", titleKey: actionKeys[resolution] });
    await loadFacts();
  }

  async function handleCompleteStep4() {
    const sessionId = status?.session?.id;

    if (
      sessionId &&
      status?.session?.status !== "completed" &&
      pendingConflictsCount === 0
    ) {
      setCompleteBusy(true);
      const res = await apiJson<CompleteOnboardingResponse>(
        `api/v1/onboarding/complete/${sessionId}`,
        { method: "POST" },
      );
      setCompleteBusy(false);

      if (res.ok && res.data) {
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                session: res.data!.session,
                active_facts_count: res.data!.active_facts_count,
              }
            : prev,
        );
      } else if (!res.ok) {
        notify({
          variant: "error",
          titleKey:
            res.status === 0
              ? "common.backendUnreachable"
              : "setup.errCompleteSetup",
        });
        return;
      }
    }

    setStep4ExplicitlyDone(true);
    setStep(5);
  }

  function handleCompleteStep5() {
    writeSetupFlag(SETUP_EXTENSION_DONE_STORAGE_KEY, true);
    writeSetupFlag(SETUP_COMPLETED_STORAGE_KEY, true);
    setStep5Handled(true);
    setSetupCompleted(true);
    setStep(6);
  }

  const serviceRows = [
    {
      id: "backend",
      label: t("status.backendApi"),
      detail: health?.version
        ? t("status.version", { version: health.version })
        : t("status.waitingApi"),
      ok: backendOk,
      required: true,
    },
    {
      id: "postgres",
      label: t("status.postgres"),
      detail: t("status.postgresDesc"),
      ok: postgresOk,
      required: true,
    },
    {
      id: "pgvector",
      label: t("status.pgvector"),
      detail: health?.checks.pgvector.version
        ? t("status.pgvectorInstalled", {
            version: health.checks.pgvector.version,
          })
        : t("status.pgvectorDesc"),
      ok: pgvectorOk,
      required: true,
    },
    {
      id: "phoenix",
      label: t("status.phoenix"),
      detail: t("status.phoenixDesc"),
      ok: phoenixOk,
      required: false,
    },
  ];

  const activeModelCatalog = liveModelsByProvider[cloudProvider];
  const liveModelOptions = activeModelCatalog?.models ?? [];
  const isLiveModelList = liveModelOptions.length > 0;

  function renderDefaultModelField(inputId: string) {
    const selectValue = liveModelOptions.includes(cloudModel)
      ? cloudModel
      : pickSensibleModel(liveModelOptions, activeModelCatalog?.defaultModel);

    return (
      <div className="relative">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor={inputId}
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              {t("setup.modelLabel")}
            </label>
            {isLiveModelList && (
              <span
                className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                style={{
                  backgroundColor: "var(--status-success-soft)",
                  color: "var(--status-success)",
                }}
              >
                {t("setup.modelsLiveBadge")}
              </span>
            )}
          </div>

          {activeCloudKeyCount > 0 && (
            <button
              type="button"
              disabled={modelsLoading}
              onClick={() => void loadProviderModels(cloudProvider, true, true)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${modelsLoading ? "animate-spin" : ""}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                {modelsLoading
                  ? t("setup.modelsRefreshing")
                  : t("setup.modelsRefreshBtn")}
              </span>
            </button>
          )}
        </div>

        {isLiveModelList ? (
          <select
            id={inputId}
            value={selectValue}
            onChange={(e) => void handleCloudModelChange(e.target.value)}
            className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--text-primary)]"
          >
            {liveModelOptions.map((modelId) => (
              <option key={modelId} value={modelId}>
                {modelId}
              </option>
            ))}
          </select>
        ) : (
          <input
            id={inputId}
            type="text"
            disabled
            readOnly
            value=""
            placeholder={
              modelsLoading
                ? t("setup.modelsLoading")
                : t("setup.modelsEmptyPlaceholder")
            }
            className="mt-1.5 w-full cursor-not-allowed rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-muted)] opacity-80"
          />
        )}
      </div>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:py-8">
      {/* Page Title & 5-Step Progress Stepper */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
            {t("setup.title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("setup.subtitle")}
          </p>
        </div>
        <span className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-xs font-medium tabular-nums text-[var(--text-muted)]">
          {t("setup.stepOf", { step })}
        </span>
      </div>

      {/* 6-Step Progress Stepper */}
      <nav
        aria-label={t("setup.progressAria")}
        className="mb-6 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
      >
        <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
          {STEPS.map((item) => {
            const isActive = step === item.id;
            const unlocked = isStepUnlocked(item.id);
            const completed = isStepCompleted(item.id);
            const canClick = unlocked || item.id < step;

            return (
              <li key={item.id} className="min-w-0">
                <button
                  type="button"
                  disabled={!canClick}
                  aria-current={isActive ? "step" : undefined}
                  onClick={() => {
                    if (canClick) {
                      setStep(item.id);
                      if (item.id === 4) {
                        void loadConflicts();
                      }
                    }
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] border px-3 py-2.5 text-left text-xs font-medium transition-colors duration-150 ${
                    isActive
                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)] font-semibold"
                      : canClick
                        ? "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                        : "cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--text-muted)] opacity-60"
                  }`}
                >
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums"
                    style={
                      completed
                        ? {
                            backgroundColor: "var(--status-success-soft)",
                            color: "var(--status-success)",
                          }
                        : isActive
                          ? {
                              backgroundColor: "var(--accent-primary)",
                              color: "var(--text-on-accent)",
                            }
                          : {
                              backgroundColor: "var(--bg-surface-subtle)",
                              color: "var(--text-muted)",
                            }
                    }
                  >
                    {completed ? (
                      <Check
                        className="h-3.5 w-3.5"
                        strokeWidth={2.25}
                        aria-hidden="true"
                      />
                    ) : (
                      item.id
                    )}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {t(item.labelKey)}
                  </span>
                  {item.id === 4 && pendingConflictsCount > 0 && (
                    <span
                      className="rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
                      style={{
                        backgroundColor: "var(--status-warning-soft)",
                        color: "var(--status-warning)",
                      }}
                    >
                      {pendingConflictsCount}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* v5 Split Workbench Layout (8 cols main + 4 cols persistent checklist) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Active Step Surface */}
        <div className="min-w-0 lg:col-span-8">
          {/* STEP 1: WELCOME & SYSTEM HEALTH */}
          {step === 1 && (
            <section
              aria-label={t("setup.step1Title")}
              className="space-y-6 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
            >
              <div>
                <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                  {t("setup.step1Title")}
                </h2>
                <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                  {t("setup.step1Lead")}
                </p>
              </div>

              {/* 3 Concise Value Pillars */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                  <Sparkles
                    className="h-5 w-5 text-[var(--accent-primary)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <h3 className="mt-2.5 text-sm font-semibold text-[var(--text-primary)]">
                    {t("setup.pillar1Title")}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                    {t("setup.pillar1Desc")}
                  </p>
                </div>

                <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                  <Database
                    className="h-5 w-5 text-[var(--accent-primary)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <h3 className="mt-2.5 text-sm font-semibold text-[var(--text-primary)]">
                    {t("setup.pillar2Title")}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                    {t("setup.pillar2Desc")}
                  </p>
                </div>

                <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                  <ShieldCheck
                    className="h-5 w-5 text-[var(--accent-primary)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <h3 className="mt-2.5 text-sm font-semibold text-[var(--text-primary)]">
                    {t("setup.pillar3Title")}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                    {t("setup.pillar3Desc")}
                  </p>
                </div>
              </div>

              {/* Local System Check */}
              <div className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Server
                      className="h-4 w-4 text-[var(--text-muted)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {t("setup.healthTitle")}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadHealth()}
                    disabled={healthLoading}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${healthLoading ? "animate-spin" : ""}`}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>
                      {healthLoading
                        ? t("common.checking")
                        : t("setup.healthRecheck")}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {serviceRows.map((svc) => (
                    <div
                      key={svc.id}
                      className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                          {svc.label}
                        </p>
                        <p className="truncate text-xs text-[var(--text-muted)]">
                          {svc.detail}
                        </p>
                      </div>
                      {healthLoading ? (
                        <span className="h-5 w-14 shrink-0 animate-pulse rounded-full bg-[var(--border-subtle)]" />
                      ) : (
                        <span
                          className="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                          style={
                            svc.ok
                              ? {
                                  backgroundColor: "var(--status-success-soft)",
                                  color: "var(--status-success)",
                                }
                              : svc.required
                                ? {
                                    backgroundColor:
                                      "var(--status-danger-soft)",
                                    color: "var(--status-danger)",
                                  }
                                : {
                                    backgroundColor:
                                      "var(--status-warning-soft)",
                                    color: "var(--status-warning)",
                                  }
                          }
                        >
                          {svc.ok
                            ? t("status.badge.ok")
                            : t("status.badge.offline")}
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {/* Required Service Offline Error Gate */}
                {!healthLoading && !requiredServicesOk && (
                  <div
                    role="alert"
                    className="rounded-[var(--radius-sm)] border p-4 text-sm"
                    style={{
                      backgroundColor: "var(--status-danger-soft)",
                      borderColor: "var(--status-danger)",
                      color: "var(--status-danger)",
                    }}
                  >
                    <p className="font-semibold">
                      {t("setup.healthRequiredErrorTitle")}
                    </p>
                    <p className="mt-1 text-xs opacity-90">
                      {t("setup.healthRequiredErrorDesc")}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-3">
                      <code className="rounded bg-black/15 px-2.5 py-1 font-mono text-xs font-medium">
                        docker compose up -d
                      </code>
                      <Link
                        href="/status"
                        className="text-xs font-semibold underline underline-offset-2"
                      >
                        {t("setup.healthOpenStatus")}
                      </Link>
                    </div>
                  </div>
                )}

                {/* Informational Phoenix Warning (Non-Blocking) */}
                {!healthLoading && requiredServicesOk && !phoenixOk && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-[var(--radius-sm)] border p-3.5 text-xs"
                    style={{
                      backgroundColor: "var(--status-warning-soft)",
                      borderColor: "var(--status-warning)",
                      color: "var(--status-warning)",
                    }}
                  >
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{t("setup.healthPhoenixWarn")}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border-subtle)] pt-4">
                <button
                  type="button"
                  disabled={!requiredServicesOk || healthLoading}
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>{t("setup.continueToAi")}</span>
                  <ArrowRight
                    className="h-4 w-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </section>
          )}

          {/* STEP 2: INLINE AI PROVIDER & LOCAL VAULT */}
          {step === 2 && (
            <section
              aria-label={t("setup.step2Title")}
              className="space-y-5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
            >
              <div>
                <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                  {t("setup.step2Title")}
                </h2>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  {t("setup.step2Desc")}
                </p>
              </div>

              {statusLoading ? (
                <div className="space-y-3">
                  <div className="h-12 w-full animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)]" />
                  <div className="h-36 w-full animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-surface-subtle)]" />
                </div>
              ) : vaultLocked ? (
                /* Inline Vault Unlock Form */
                <form
                  onSubmit={handleUnlockVault}
                  className="space-y-4 rounded-[var(--radius-sm)] border p-4"
                  style={{
                    backgroundColor: "var(--status-warning-soft)",
                    borderColor: "var(--status-warning)",
                  }}
                >
                  <div className="flex items-start gap-2.5">
                    <Lock
                      className="mt-0.5 h-5 w-5 shrink-0"
                      style={{ color: "var(--status-warning)" }}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <div>
                      <h3
                        className="text-sm font-semibold"
                        style={{ color: "var(--status-warning)" }}
                      >
                        {t("setup.vaultLockedTitle")}
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        {t("setup.vaultLockedDesc")}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor="setup-vault-passphrase"
                        className="block text-xs font-semibold text-[var(--text-primary)]"
                      >
                        {t("setup.vaultPassphraseLabel")}
                      </label>
                      <input
                        id="setup-vault-passphrase"
                        type="password"
                        autoComplete="current-password"
                        value={unlockPassphrase}
                        onChange={(e) => setUnlockPassphrase(e.target.value)}
                        placeholder={t("setup.vaultPassphrasePlaceholder")}
                        className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={unlockBusy}
                      className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                    >
                      <KeyRound
                        className="h-4 w-4"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>
                        {unlockBusy
                          ? t("setup.vaultUnlocking")
                          : t("setup.vaultUnlockBtn")}
                      </span>
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  {/* Inline 2-Tab Provider Selector */}
                  <div className="space-y-4">
                    <div
                      role="tablist"
                      aria-label={t("setup.providerLabel")}
                      className="grid grid-cols-1 gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1 sm:grid-cols-2"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={aiTab === "cloud"}
                        onClick={() => setAiTab("cloud")}
                        className={`flex items-center justify-center gap-2 rounded-[var(--radius-sm)] px-3 py-2 text-xs font-semibold transition-colors duration-150 ${
                          aiTab === "cloud"
                            ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <KeyRound
                          className="h-4 w-4 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>{t("setup.tabCloud")}</span>
                        {savedKeys.length > 0 && (
                          <span
                            className="rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
                            style={{
                              backgroundColor: "var(--accent-soft)",
                              color: "var(--accent-soft-text)",
                            }}
                          >
                            {savedKeys.length}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={aiTab === "ollama"}
                        onClick={() => setAiTab("ollama")}
                        className={`flex items-center justify-center gap-2 rounded-[var(--radius-sm)] px-3 py-2 text-xs font-semibold transition-colors duration-150 ${
                          aiTab === "ollama"
                            ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <Cpu
                          className="h-4 w-4 shrink-0"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>{t("setup.tabOllama")}</span>
                        {ollamaTabBadge && (
                          <span
                            className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                            style={
                              ollamaTabBadge.kind === "success"
                                ? {
                                    backgroundColor:
                                      "var(--status-success-soft)",
                                    color: "var(--status-success)",
                                  }
                                : {
                                    backgroundColor: "var(--status-info-soft)",
                                    color: "var(--status-info)",
                                  }
                            }
                          >
                            {ollamaTabBadge.label}
                          </span>
                        )}
                      </button>
                    </div>

                    {aiTab === "cloud" ? (
                      <div className="space-y-4 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                        {/* Provider Radio Chips with Live Key Counter Badges */}
                        <div>
                          <span className="block text-xs font-semibold text-[var(--text-primary)]">
                            {t("setup.providerLabel")}
                          </span>
                          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                            {CLOUD_PROVIDERS.map((prov) => {
                              const selected = cloudProvider === prov.id;
                              const keyCount = providerKeyCounts[prov.id] ?? 0;
                              return (
                                <button
                                  key={prov.id}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() =>
                                    handleSelectCloudProvider(prov.id)
                                  }
                                  className={`flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 py-2 text-left text-xs font-medium transition-colors duration-150 ${
                                    selected
                                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)] font-semibold"
                                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                                  }`}
                                >
                                  <span className="min-w-0 truncate">
                                    {prov.label}
                                  </span>
                                  <span className="flex shrink-0 items-center gap-1.5">
                                    {prov.freeTier && (
                                      <span
                                        className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                                        style={{
                                          backgroundColor:
                                            "var(--status-success-soft)",
                                          color: "var(--status-success)",
                                        }}
                                      >
                                        {t("setup.freeTierTag")}
                                      </span>
                                    )}
                                    <span
                                      className="rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
                                      style={
                                        keyCount > 0
                                          ? {
                                              backgroundColor:
                                                "var(--accent-primary)",
                                              color: "var(--text-on-accent)",
                                            }
                                          : {
                                              backgroundColor:
                                                "var(--bg-surface-subtle)",
                                              color: "var(--text-muted)",
                                            }
                                      }
                                    >
                                      {keyCount}
                                    </span>
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Single Key vs Bulk Paste Segmented Toggle */}
                        <div className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                          <button
                            type="button"
                            onClick={() => setCloudInputMode("single")}
                            className={`rounded-[calc(var(--radius-sm)-2px)] px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                              cloudInputMode === "single"
                                ? "bg-[var(--accent-primary)] text-[var(--text-on-accent)]"
                                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            {t("settings.singleKey")}
                          </button>
                          <button
                            type="button"
                            onClick={() => setCloudInputMode("bulk")}
                            className={`rounded-[calc(var(--radius-sm)-2px)] px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                              cloudInputMode === "bulk"
                                ? "bg-[var(--accent-primary)] text-[var(--text-on-accent)]"
                                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            {t("setup.bulkPasteToggle")}
                          </button>
                        </div>

                        {cloudInputMode === "single" ? (
                          <form
                            onSubmit={handleSaveAndTestCloudKey}
                            className="space-y-4"
                          >
                            {renderDefaultModelField("setup-cloud-model")}

                            <div>
                              <label
                                htmlFor="setup-cloud-apikey"
                                className="block text-xs font-semibold text-[var(--text-primary)]"
                              >
                                {t("setup.apiKeyLabel")}
                              </label>
                              <div className="relative mt-1.5">
                                <input
                                  id="setup-cloud-apikey"
                                  type={showApiKey ? "text" : "password"}
                                  autoComplete="off"
                                  value={cloudApiKey}
                                  onChange={(e) =>
                                    setCloudApiKey(e.target.value)
                                  }
                                  placeholder={t("setup.apiKeyPlaceholder")}
                                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pl-3 pr-10 font-mono text-sm text-[var(--text-primary)]"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowApiKey((prev) => !prev)
                                  }
                                  aria-label={
                                    showApiKey
                                      ? t("setup.hideApiKey")
                                      : t("setup.showApiKey")
                                  }
                                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                                >
                                  {showApiKey ? (
                                    <EyeOff
                                      className="h-4 w-4"
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <Eye
                                      className="h-4 w-4"
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                  )}
                                </button>
                              </div>
                            </div>

                            {/* Azure-specific fields */}
                            {cloudProvider === "azure_openai" && (
                              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                  <label
                                    htmlFor="setup-azure-endpoint"
                                    className="block text-xs font-semibold text-[var(--text-primary)]"
                                  >
                                    {t("setup.azureEndpointLabel")}
                                  </label>
                                  <input
                                    id="setup-azure-endpoint"
                                    type="url"
                                    value={azureEndpoint}
                                    onChange={(e) =>
                                      setAzureEndpoint(e.target.value)
                                    }
                                    placeholder="https://my-resource.openai.azure.com"
                                    className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--text-primary)]"
                                  />
                                </div>
                                <div>
                                  <label
                                    htmlFor="setup-azure-version"
                                    className="block text-xs font-semibold text-[var(--text-primary)]"
                                  >
                                    {t("setup.azureApiVersionLabel")}
                                  </label>
                                  <input
                                    id="setup-azure-version"
                                    type="text"
                                    value={azureApiVersion}
                                    onChange={(e) =>
                                      setAzureApiVersion(e.target.value)
                                    }
                                    className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--text-primary)]"
                                  />
                                </div>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                              <button
                                type="submit"
                                disabled={cloudBusy}
                                className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                              >
                                {cloudBusy ? (
                                  <RefreshCw
                                    className="h-4 w-4 animate-spin"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Check
                                    className="h-4 w-4"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                )}
                                <span>
                                  {cloudBusy
                                    ? t("setup.savingTesting")
                                    : t("setup.saveTestBtn")}
                                </span>
                              </button>
                            </div>
                          </form>
                        ) : (
                          <form
                            onSubmit={handleBulkAddCloudKeys}
                            className="space-y-4"
                          >
                            {renderDefaultModelField("setup-bulk-model")}

                            {cloudProvider === "azure_openai" && (
                              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                  <label
                                    htmlFor="setup-bulk-azure-endpoint"
                                    className="block text-xs font-semibold text-[var(--text-primary)]"
                                  >
                                    {t("setup.azureEndpointLabel")}
                                  </label>
                                  <input
                                    id="setup-bulk-azure-endpoint"
                                    type="url"
                                    value={azureEndpoint}
                                    onChange={(e) =>
                                      setAzureEndpoint(e.target.value)
                                    }
                                    placeholder="https://my-resource.openai.azure.com"
                                    className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--text-primary)]"
                                  />
                                </div>
                                <div>
                                  <label
                                    htmlFor="setup-bulk-azure-version"
                                    className="block text-xs font-semibold text-[var(--text-primary)]"
                                  >
                                    {t("setup.azureApiVersionLabel")}
                                  </label>
                                  <input
                                    id="setup-bulk-azure-version"
                                    type="text"
                                    value={azureApiVersion}
                                    onChange={(e) =>
                                      setAzureApiVersion(e.target.value)
                                    }
                                    className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--text-primary)]"
                                  />
                                </div>
                              </div>
                            )}

                            <div>
                              <label
                                htmlFor="setup-bulk-keys"
                                className="block text-xs font-semibold text-[var(--text-primary)]"
                              >
                                {t("settings.bulkKeysLabel")}
                              </label>
                              <textarea
                                id="setup-bulk-keys"
                                rows={4}
                                value={bulkKeysText}
                                onChange={(e) =>
                                  setBulkKeysText(e.target.value)
                                }
                                placeholder={t("setup.bulkKeysPlaceholder")}
                                className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
                              />
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                              <button
                                type="submit"
                                disabled={cloudBusy}
                                className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                              >
                                {cloudBusy ? (
                                  <RefreshCw
                                    className="h-4 w-4 animate-spin"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <KeyRound
                                    className="h-4 w-4"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                )}
                                <span>
                                  {cloudBusy
                                    ? t("setup.addingKeys")
                                    : t("setup.addKeysToPoolBtn")}
                                </span>
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    ) : (
                      /* Local Ollama Tab */
                      <div className="space-y-4 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                        {/* Clear Ollama Automatic Rules Banner */}
                        <div
                          className="flex items-start gap-2.5 rounded-[var(--radius-sm)] border px-3.5 py-3 text-xs"
                          style={{
                            backgroundColor: "var(--status-info-soft)",
                            borderColor: "var(--status-info)",
                            color: "var(--status-info)",
                          }}
                        >
                          <Info
                            className="mt-0.5 h-4 w-4 shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <div className="min-w-0 space-y-1">
                            <p className="font-semibold">
                              {t("setup.ollamaRuleTitle")}
                            </p>
                            <ul className="list-disc space-y-0.5 pl-4 leading-relaxed">
                              <li>{t("setup.ollamaRuleWithCloud")}</li>
                              <li>{t("setup.ollamaRuleOnly")}</li>
                            </ul>
                          </div>
                        </div>

                        {/* Smart Auto-Detection & Hardware Advisor Card */}
                        {ollamaInspectBusy && !ollamaInspect ? (
                          <div className="flex items-center gap-2.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-muted)]">
                            <RefreshCw
                              className="h-4 w-4 animate-spin text-[var(--accent-primary)]"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>{t("setup.ollamaInspecting")}</span>
                          </div>
                        ) : ollamaInspect?.installed ? (
                          <div className="space-y-3">
                            {/* Green Detected Status Card + Installed Model Chips */}
                            <div
                              className="space-y-3 rounded-[var(--radius-sm)] border p-3.5"
                              style={{
                                backgroundColor: "var(--status-success-soft)",
                                borderColor: "var(--status-success)",
                              }}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <CheckCircle2
                                    className="h-4 w-4 shrink-0"
                                    style={{ color: "var(--status-success)" }}
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                  <span
                                    className="text-xs font-semibold"
                                    style={{ color: "var(--status-success)" }}
                                  >
                                    {t("setup.ollamaDetectedTitle")}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  disabled={ollamaInspectBusy}
                                  onClick={() => void inspectOllama()}
                                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] disabled:opacity-60"
                                >
                                  <RefreshCw
                                    className={`h-3 w-3 ${ollamaInspectBusy ? "animate-spin" : ""}`}
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                  <span>{t("setup.ollamaRedetectBtn")}</span>
                                </button>
                              </div>

                              <div>
                                <span className="block text-[11px] font-semibold text-[var(--text-primary)]">
                                  {t("setup.ollamaInstalledModelsLabel")}
                                </span>
                                {ollamaInspect.models.length > 0 ? (
                                  <div className="mt-2 flex flex-wrap gap-1.5">
                                    {ollamaInspect.models.map((item) => {
                                      const selected =
                                        ollamaModel === item.name;
                                      return (
                                        <button
                                          key={item.name}
                                          type="button"
                                          onClick={() =>
                                            setOllamaModel(item.name)
                                          }
                                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs font-medium transition-colors duration-150 ${
                                            selected
                                              ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-semibold"
                                              : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                                          }`}
                                        >
                                          <span>{item.name}</span>
                                          {item.size_gb > 0 && (
                                            <span className="opacity-75">
                                              · {Number(item.size_gb.toFixed(2))} GB
                                            </span>
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                                    {t("setup.ollamaNoModelsInstalled")}
                                  </p>
                                )}
                              </div>
                            </div>

                            {/* Compact Hardware Recommendation Card */}
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 text-xs">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <Cpu
                                    className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                  <span className="font-semibold text-[var(--text-primary)]">
                                    {t("setup.ollamaHardwareTitle")}
                                  </span>
                                  {ollamaInspect.ram_gb > 0 && (
                                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
                                      {t("setup.ollamaHardwareSpecs", {
                                        ram: ollamaInspect.ram_gb,
                                        cores: ollamaInspect.cpu_cores,
                                      })}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--text-muted)]">
                                  <span>
                                    {t("setup.ollamaRecommendedLabel")}{" "}
                                    <code className="font-mono font-semibold text-[var(--text-primary)]">
                                      {ollamaInspect.recommended_model}
                                    </code>
                                  </span>
                                  {ollamaInspect.lightweight_model &&
                                    ollamaInspect.lightweight_model !==
                                      ollamaInspect.recommended_model && (
                                      <span>
                                        {t("setup.ollamaLighterLabel")}{" "}
                                        <code className="font-mono font-medium text-[var(--text-primary)]">
                                          {ollamaInspect.lightweight_model}
                                        </code>
                                      </span>
                                    )}
                                </div>
                              </div>

                              {!isOllamaModelInstalled(
                                ollamaInspect.models,
                                ollamaInspect.recommended_model,
                              ) && (
                                <button
                                  type="button"
                                  disabled={ollamaPullingModel !== null}
                                  onClick={() =>
                                    void handlePullOllamaModel(
                                      ollamaInspect.recommended_model,
                                    )
                                  }
                                  className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                                >
                                  {ollamaPullingModel ===
                                  ollamaInspect.recommended_model ? (
                                    <RefreshCw
                                      className="h-3.5 w-3.5 animate-spin"
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                  ) : (
                                    <Download
                                      className="h-3.5 w-3.5"
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span>
                                    {ollamaPullingModel ===
                                    ollamaInspect.recommended_model
                                      ? t("setup.ollamaDownloadingModel", {
                                          model:
                                            ollamaInspect.recommended_model,
                                        })
                                      : t("setup.ollamaDownloadModelBtn", {
                                          model:
                                            ollamaInspect.recommended_model,
                                        })}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        ) : ollamaInspect && !ollamaInspect.installed ? (
                          <div className="space-y-3 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4">
                            <div className="flex flex-wrap items-start justify-between gap-2.5">
                              <div className="flex min-w-0 items-start gap-2.5">
                                <AlertTriangle
                                  className="mt-0.5 h-4 w-4 shrink-0"
                                  style={{ color: "var(--status-warning)" }}
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <div className="min-w-0 space-y-1">
                                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                                    {t("setup.ollamaNotDetectedTitle")}
                                  </p>
                                  <p className="text-xs text-[var(--text-muted)]">
                                    {t("setup.ollamaNotDetectedDesc")}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={ollamaInspectBusy}
                                onClick={() => void inspectOllama()}
                                className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)] disabled:opacity-60"
                              >
                                <RefreshCw
                                  className={`h-3.5 w-3.5 ${ollamaInspectBusy ? "animate-spin" : ""}`}
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span>{t("setup.ollamaRedetectBtn")}</span>
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-2 text-xs">
                              <Cpu
                                className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              {ollamaInspect.ram_gb > 0 && (
                                <span className="font-mono font-medium tabular-nums text-[var(--text-primary)]">
                                  {t("setup.ollamaHardwareSpecs", {
                                    ram: ollamaInspect.ram_gb,
                                    cores: ollamaInspect.cpu_cores,
                                  })}
                                </span>
                              )}
                              <span className="text-[var(--text-muted)]">
                                {t("setup.ollamaRecommendedLabel")}{" "}
                                <code className="font-mono font-semibold text-[var(--text-primary)]">
                                  {ollamaInspect.recommended_model}
                                </code>
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => setOllamaInstallModalOpen(true)}
                                className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)]"
                              >
                                <Download
                                  className="h-4 w-4"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span>
                                  {t("setup.ollamaInstallCta", {
                                    model: ollamaInspect.recommended_model,
                                  })}
                                </span>
                              </button>
                            </div>
                          </div>
                        ) : null}

                        <form
                          onSubmit={handleDetectOllama}
                          className="flex flex-col gap-3 sm:flex-row sm:items-end"
                        >
                          <div className="min-w-0 flex-1">
                            <label
                              htmlFor="setup-ollama-url"
                              className="block text-xs font-semibold text-[var(--text-primary)]"
                            >
                              {t("setup.ollamaUrlLabel")}
                            </label>
                            <input
                              id="setup-ollama-url"
                              type="url"
                              value={ollamaBaseUrl}
                              onChange={(e) =>
                                setOllamaBaseUrl(e.target.value)
                              }
                              className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--text-primary)]"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={ollamaDetectBusy}
                            className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] disabled:opacity-60"
                          >
                            <RefreshCw
                              className={`h-4 w-4 ${ollamaDetectBusy ? "animate-spin" : ""}`}
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>
                              {ollamaDetectBusy
                                ? t("setup.ollamaDetecting")
                                : t("setup.ollamaTestConnectionBtn")}
                            </span>
                          </button>
                        </form>

                        {ollamaResult &&
                          ollamaResult.models.length > 0 &&
                          !ollamaInspect?.installed && (
                            <div>
                              <span className="block text-xs font-semibold text-[var(--text-primary)]">
                                {t("setup.ollamaDiscoveredModels")}
                              </span>
                              <div className="mt-2 flex flex-wrap gap-2">
                                {ollamaResult.models.map((modelName) => {
                                  const selected = ollamaModel === modelName;
                                  return (
                                    <button
                                      key={modelName}
                                      type="button"
                                      onClick={() => setOllamaModel(modelName)}
                                      className={`rounded-full border px-3 py-1 font-mono text-xs font-medium transition-colors duration-150 ${
                                        selected
                                          ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)] font-semibold"
                                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                                      }`}
                                    >
                                      {modelName}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                          <div className="min-w-0 flex-1">
                            <label
                              htmlFor="setup-ollama-model"
                              className="block text-xs font-semibold text-[var(--text-primary)]"
                            >
                              {t("setup.ollamaModelInputLabel")}
                            </label>
                            <input
                              id="setup-ollama-model"
                              type="text"
                              value={ollamaModel}
                              onChange={(e) => setOllamaModel(e.target.value)}
                              placeholder="qwen3:14b"
                              className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-sm text-[var(--text-primary)]"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={ollamaSaveBusy}
                            onClick={() => void handleActivateOllama()}
                            className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                          >
                            <span>
                              {ollamaSaveBusy
                                ? t("setup.ollamaActivating")
                                : t("setup.ollamaActivateBtn")}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Unified Configured Keys Pool (Across ALL Providers) */}
                  {savedKeys.length > 0 && (
                    <div className="space-y-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                            {t("setup.poolTitle")}
                          </h3>
                          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--text-muted)]">
                            {t("setup.poolCountBadge", {
                              count: savedKeys.length,
                            })}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {failedKeys.length > 0 && !validationModal?.running && (
                            <button
                              type="button"
                              disabled={deleteFailedBusy}
                              onClick={() => void handleDeleteAllFailedKeys()}
                              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-semibold transition-colors duration-150 disabled:opacity-60"
                              style={{
                                backgroundColor: "var(--status-danger-soft)",
                                borderColor: "var(--status-danger)",
                                color: "var(--status-danger)",
                              }}
                            >
                              <Trash2
                                className="h-3.5 w-3.5"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>
                                {deleteFailedBusy
                                  ? t("setup.deletingFailed")
                                  : t("setup.deleteAllFailedBtn", {
                                      count: failedKeys.length,
                                    })}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      <ul className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                        {savedKeys.map((key) => {
                          const keyStatus = getKeyPoolStatus(
                            key,
                            testingKeyId,
                            keyTestResults,
                          );
                          const isDeleting = deletingKeyId === key.id;
                          return (
                            <li
                              key={key.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                            >
                              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                                <span
                                  className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                                  style={{
                                    backgroundColor: "var(--accent-soft)",
                                    color: "var(--accent-soft-text)",
                                  }}
                                >
                                  {getProviderDisplayName(key.provider)}
                                </span>
                                <code className="truncate font-mono text-xs font-medium text-[var(--text-primary)]">
                                  {key.masked_key}
                                </code>
                              </div>

                              <div className="flex shrink-0 items-center gap-2">
                                <span
                                  className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                                  style={
                                    keyStatus === "verified"
                                      ? {
                                          backgroundColor:
                                            "var(--status-success-soft)",
                                          color: "var(--status-success)",
                                        }
                                      : keyStatus === "error"
                                        ? {
                                            backgroundColor:
                                              "var(--status-danger-soft)",
                                            color: "var(--status-danger)",
                                          }
                                        : keyStatus === "testing"
                                          ? {
                                              backgroundColor:
                                                "var(--status-info-soft)",
                                              color: "var(--status-info)",
                                            }
                                          : {
                                              backgroundColor:
                                                "var(--bg-surface-subtle)",
                                              color: "var(--text-muted)",
                                            }
                                  }
                                >
                                  {keyStatus === "verified"
                                    ? t("setup.poolStatusVerified")
                                    : keyStatus === "error"
                                      ? t("setup.poolStatusError")
                                      : keyStatus === "testing"
                                        ? t("setup.poolStatusTesting")
                                        : t("setup.poolStatusUntested")}
                                </span>

                                <button
                                  type="button"
                                  disabled={
                                    isDeleting ||
                                    deleteFailedBusy ||
                                    Boolean(validationModal?.running)
                                  }
                                  aria-label={t("setup.poolDeleteKeyAria", {
                                    key: key.masked_key,
                                  })}
                                  onClick={() =>
                                    void handleDeleteSingleKey(key)
                                  }
                                  className="rounded p-1 text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)] disabled:opacity-50"
                                >
                                  <Trash2
                                    className="h-3.5 w-3.5"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {/* Consultation Priority Flow (Revealed ONLY when 2+ validated providers exist) */}
                  {orderedValidatedProviders.length >= 2 && (
                    <div className="space-y-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2.5">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                            {t("setup.priorityTitle")}
                          </h3>
                          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                            {t("setup.priorityDesc")}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={priorityBusy}
                          onClick={() => void handleApplyPriorityFlow()}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                        >
                          {priorityBusy ? (
                            <RefreshCw
                              className="h-3.5 w-3.5 animate-spin"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          ) : (
                            <Check
                              className="h-3.5 w-3.5"
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                          )}
                          <span>
                            {priorityBusy
                              ? t("setup.priorityApplying")
                              : t("setup.priorityApplyBtn")}
                          </span>
                        </button>
                      </div>

                      <ol className="space-y-1.5">
                        {orderedValidatedProviders.map((provId, index) => {
                          const isPrimary = index === 0;
                          const isOllamaFallback =
                            provId === "ollama" && !isPrimary;
                          const roleLabel = isPrimary
                            ? t("setup.priorityPrimary")
                            : isOllamaFallback
                              ? t("setup.priorityFallback")
                              : t("setup.priorityNext");

                          return (
                            <li
                              key={provId}
                              className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span
                                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums"
                                  style={
                                    isPrimary
                                      ? {
                                          backgroundColor:
                                            "var(--accent-primary)",
                                          color: "var(--text-on-accent)",
                                        }
                                      : {
                                          backgroundColor:
                                            "var(--bg-surface-subtle)",
                                          color: "var(--text-muted)",
                                        }
                                  }
                                >
                                  {index + 1}
                                </span>
                                <span className="truncate font-semibold text-[var(--text-primary)]">
                                  {getProviderDisplayName(provId)}
                                </span>
                                <span
                                  className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                                  style={
                                    isPrimary
                                      ? {
                                          backgroundColor:
                                            "var(--status-success-soft)",
                                          color: "var(--status-success)",
                                        }
                                      : isOllamaFallback
                                        ? {
                                            backgroundColor:
                                              "var(--status-info-soft)",
                                            color: "var(--status-info)",
                                          }
                                        : {
                                            backgroundColor:
                                              "var(--bg-surface-subtle)",
                                            color: "var(--text-muted)",
                                          }
                                  }
                                >
                                  {roleLabel}
                                </span>
                              </div>

                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  disabled={index === 0 || priorityBusy}
                                  aria-label={t("setup.priorityMoveUpAria", {
                                    provider: getProviderDisplayName(provId),
                                  })}
                                  onClick={() => handleMoveProvider(index, -1)}
                                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1 text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)] disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <ArrowUp
                                    className="h-3.5 w-3.5"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                </button>
                                <button
                                  type="button"
                                  disabled={
                                    index ===
                                      orderedValidatedProviders.length - 1 ||
                                    priorityBusy
                                  }
                                  aria-label={t("setup.priorityMoveDownAria", {
                                    provider: getProviderDisplayName(provId),
                                  })}
                                  onClick={() => handleMoveProvider(index, 1)}
                                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1 text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)] disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                  <ArrowDown
                                    className="h-3.5 w-3.5"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}
                </>
              )}

              {/* Step 2 Navigation Footer (No Advanced Settings escape hatch) */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                >
                  <ArrowLeft
                    className="h-4 w-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{t("setup.back")}</span>
                </button>
                <button
                  type="button"
                  disabled={!aiReady}
                  onClick={() => setStep(3)}
                  className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>{t("setup.continueToCv")}</span>
                  <ArrowRight
                    className="h-4 w-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </section>
          )}

          {/* STEP 3: UPLOAD BASE CV & INDEX LOCAL RAG */}
          {step === 3 && (
            <section
              aria-label={t("setup.step3Title")}
              className="space-y-5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
            >
              <div>
                <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                  {t("setup.step3Title")}
                </h2>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  {t("setup.step3Desc")}
                </p>
              </div>

              {/* Active Base CV Metadata Card */}
              {status?.has_base_cv && status.active_cv && (
                <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileText
                        className="h-4 w-4 text-[var(--accent-primary)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        {t("onboarding.activeBaseCv")}
                      </h3>
                    </div>
                    <span
                      className="rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums"
                      style={{
                        backgroundColor: "var(--status-success-soft)",
                        color: "var(--status-success)",
                      }}
                    >
                      {t("setup.checkFactsCount", { count: activeFactsCount })}
                    </span>
                  </div>

                  <dl className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="text-[var(--text-muted)]">
                        {t("onboarding.filename")}
                      </dt>
                      <dd className="mt-0.5 truncate font-mono font-medium text-[var(--text-primary)]">
                        {status.active_cv.filename}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">
                        {t("onboarding.detectedLanguage")}
                      </dt>
                      <dd className="mt-0.5 font-medium uppercase text-[var(--text-primary)]">
                        {status.active_cv.detected_language}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">
                        {t("onboarding.fileSize")}
                      </dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-[var(--text-primary)]">
                        {formatFileSize(status.active_cv.file_size_bytes)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">
                        {t("onboarding.uploadedAt")}
                      </dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-[var(--text-primary)]">
                        {formatLocalTimestamp(status.active_cv.created_at)}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}

              {/* Upload Dropzone Form */}
              <form onSubmit={handleUploadCv} className="space-y-4">
                {status?.has_base_cv && (
                  <p className="text-xs font-semibold text-[var(--text-muted)]">
                    {t("setup.replaceCvHeading")}
                  </p>
                )}

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-[var(--radius-md)] border-2 border-dashed px-6 py-8 text-center transition-colors duration-150 ${
                    isDragging
                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                      : "border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] hover:border-[var(--accent-primary)]"
                  }`}
                >
                  <Upload
                    className="h-7 w-7 text-[var(--accent-primary)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                    {t("setup.dropzoneTitle")}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    {t("setup.dropzoneHint")}
                  </p>
                  <input
                    ref={fileInputRef}
                    id="setup-cv-file"
                    type="file"
                    accept=".pdf,.docx,.md,.txt"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </div>

                {selectedFile && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-2.5 text-xs">
                    <span className="truncate font-medium text-[var(--text-primary)]">
                      {t("onboarding.selectedFile")}{" "}
                      <code className="font-mono">{selectedFile.name}</code> (
                      {formatFileSize(selectedFile.size)})
                    </span>
                    <button
                      type="submit"
                      disabled={uploadBusy}
                      className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                    >
                      {uploadBusy ? (
                        <RefreshCw
                          className="h-3.5 w-3.5 animate-spin"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : (
                        <Upload
                          className="h-3.5 w-3.5"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        {uploadBusy
                          ? t("setup.extractingFacts")
                          : t("onboarding.uploadAndIndex")}
                      </span>
                    </button>
                  </div>
                )}

                {uploadBusy && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-2.5 rounded-[var(--radius-sm)] border px-3.5 py-3 text-xs font-medium"
                    style={{
                      backgroundColor: "var(--status-info-soft)",
                      borderColor: "var(--status-info)",
                      color: "var(--status-info)",
                    }}
                  >
                    <RefreshCw
                      className="h-4 w-4 shrink-0 animate-spin"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{t("setup.indexingBanner")}</span>
                  </div>
                )}
              </form>

              {/* Extracted Facts Preview */}
              {facts.length > 0 && (
                <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {t("onboarding.extractedFactsTitle", {
                      count: facts.length,
                    })}
                  </h3>
                  <ul className="max-h-52 space-y-2 overflow-y-auto pr-1">
                    {facts.slice(0, 8).map((fact) => (
                      <li
                        key={fact.id}
                        className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-2 text-xs"
                      >
                        <span className="font-semibold text-[var(--accent-primary)]">
                          {formatCategory(fact.category)}:
                        </span>{" "}
                        <span className="text-[var(--text-primary)]">
                          {locale === "pt-BR"
                            ? fact.content_pt || fact.content
                            : fact.content}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                >
                  <ArrowLeft
                    className="h-4 w-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{t("setup.back")}</span>
                </button>
                <button
                  type="button"
                  disabled={!cvReady || uploadBusy}
                  onClick={() => {
                    setStep(4);
                    void loadConflicts();
                  }}
                  className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span>{t("setup.continueToAgent0")}</span>
                  <ArrowRight
                    className="h-4 w-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </section>
          )}

          {/* STEP 4: PROFILE DEEP-DIVE & CONFLICT RESOLUTION */}
          {step === 4 && (
            <section
              aria-label={t("setup.step4Title")}
              className="space-y-6 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
            >
              <div>
                <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                  {t("setup.step4Title")}
                </h2>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  {t("setup.step4Desc")}
                </p>
              </div>

              {/* Gap Interview Section */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {t("setup.interviewSectionTitle")}
                  </h3>
                  {questions.length > 0 && (
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-0.5 font-mono text-xs tabular-nums text-[var(--text-muted)]">
                      {t("onboarding.completedProgress", {
                        done: answeredOrSkippedCount,
                        total: questions.length,
                      })}
                    </span>
                  )}
                </div>

                {questions.length === 0 ? (
                  <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 text-sm text-[var(--text-muted)]">
                    {t("setup.noQuestionsYet")}
                  </div>
                ) : (
                  <>
                    {/* Question Selector Pills */}
                    <div className="flex flex-wrap gap-2">
                      {questions.map((q, idx) => {
                        const isCurrent = idx === activeQuestionIndex;
                        return (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => {
                              setActiveQuestionIndex(idx);
                              setAnswerText(getLocalizedAnswer(q, locale));
                            }}
                            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                              isCurrent
                                ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)] font-semibold"
                                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            {t("onboarding.qShort", { num: idx + 1 })}{" "}
                            {q.answered
                              ? t("onboarding.answeredTag")
                              : q.skipped
                                ? t("onboarding.skippedTag")
                                : ""}
                          </button>
                        );
                      })}
                    </div>

                    {currentQuestion && (
                      <div className="space-y-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                          <span className="font-semibold text-[var(--accent-primary)]">
                            {formatCategory(currentQuestion.category)}
                          </span>
                          <span className="font-mono tabular-nums">
                            {t("onboarding.questionOf", {
                              current: activeQuestionIndex + 1,
                              total: questions.length,
                            })}
                          </span>
                        </div>

                        <p className="text-sm font-semibold text-[var(--text-primary)]">
                          {locale === "pt-BR"
                            ? currentQuestion.question_pt ||
                              currentQuestion.question
                            : currentQuestion.question}
                        </p>

                        <p className="text-xs text-[var(--text-muted)]">
                          <span className="font-semibold">
                            {t("setup.whyQuestionHelps")}
                          </span>{" "}
                          {locale === "pt-BR"
                            ? currentQuestion.rationale_pt ||
                              currentQuestion.rationale
                            : currentQuestion.rationale}
                        </p>

                        <div>
                          <label
                            htmlFor="setup-agent0-answer"
                            className="block text-xs font-semibold text-[var(--text-primary)]"
                          >
                            {t("onboarding.yourAnswer")}
                          </label>
                          <textarea
                            id="setup-agent0-answer"
                            rows={3}
                            value={answerText}
                            onChange={(e) => setAnswerText(e.target.value)}
                            placeholder={t("onboarding.answerPlaceholder")}
                            className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            disabled={interviewBusy}
                            onClick={() => void submitInterviewAnswer(false)}
                            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                          >
                            <span>
                              {interviewBusy
                                ? t("common.saving")
                                : currentQuestion.answered
                                  ? t("onboarding.updateAnswer")
                                  : t("onboarding.saveAnswer")}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={interviewBusy}
                            onClick={() => void submitInterviewAnswer(true)}
                            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] disabled:opacity-60"
                          >
                            {t("onboarding.skipQuestion")}
                          </button>
                        </div>

                        {lastAddedFacts.length > 0 && (
                          <div className="border-t border-[var(--border-subtle)] pt-3 text-xs">
                            <p className="font-semibold text-[var(--text-primary)]">
                              {t("onboarding.newlyExtractedFacts", {
                                count: lastAddedFacts.length,
                              })}
                            </p>
                            <ul className="mt-1.5 space-y-1 text-[var(--text-muted)]">
                              {lastAddedFacts.map((fact) => (
                                <li key={fact.id}>
                                  <span className="font-medium text-[var(--accent-primary)]">
                                    {formatCategory(fact.category)}:
                                  </span>{" "}
                                  {locale === "pt-BR"
                                    ? fact.content_pt || fact.content
                                    : fact.content}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Pending RAG Conflicts Section */}
              <div className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {t("setup.conflictsSectionTitle", {
                      count: pendingConflictsCount,
                    })}
                  </h3>
                  <button
                    type="button"
                    onClick={() => void loadConflicts()}
                    disabled={conflictsLoading}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${conflictsLoading ? "animate-spin" : ""}`}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{t("onboarding.refreshConflicts")}</span>
                  </button>
                </div>

                {pendingConflictsCount === 0 ? (
                  <div className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-3 text-xs text-[var(--text-muted)]">
                    <CheckCircle2
                      className="h-4 w-4 shrink-0"
                      style={{ color: "var(--status-success)" }}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{t("setup.noConflictsBadge")}</span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {conflicts.map((conflict) => {
                      const busy = resolvingId === conflict.id;
                      return (
                        <div
                          key={conflict.id}
                          className="space-y-3 rounded-[var(--radius-sm)] border p-4"
                          style={{
                            borderColor: "var(--status-warning)",
                            backgroundColor: "var(--bg-surface-subtle)",
                          }}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span
                              className="font-semibold"
                              style={{ color: "var(--status-warning)" }}
                            >
                              {formatCategory(conflict.candidate_category)}
                            </span>
                            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono tabular-nums text-[var(--text-muted)]">
                              {formatSimilarity(conflict.similarity_score)}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs">
                              <p className="font-semibold text-[var(--text-muted)]">
                                {t("onboarding.existingFact")}
                              </p>
                              <p className="mt-1 text-[var(--text-primary)]">
                                {conflict.existing_fact.content}
                              </p>
                            </div>
                            <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs">
                              <p className="font-semibold text-[var(--text-muted)]">
                                {t("onboarding.newCandidateFact")}
                              </p>
                              <p className="mt-1 text-[var(--text-primary)]">
                                {conflict.candidate_content}
                              </p>
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor={`setup-conflict-note-${conflict.id}`}
                              className="block text-xs font-medium text-[var(--text-muted)]"
                            >
                              {t("onboarding.contextNoteLabel")}
                            </label>
                            <input
                              id={`setup-conflict-note-${conflict.id}`}
                              type="text"
                              value={contextNotes[conflict.id] ?? ""}
                              onChange={(e) =>
                                setContextNotes((prev) => ({
                                  ...prev,
                                  [conflict.id]: e.target.value,
                                }))
                              }
                              placeholder={t(
                                "onboarding.contextNotePlaceholder",
                              )}
                              className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                            />
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleResolveConflict(
                                  conflict.id,
                                  "keep_old",
                                )
                              }
                              className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] disabled:opacity-60"
                            >
                              {t("onboarding.keepExisting")}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleResolveConflict(
                                  conflict.id,
                                  "replace",
                                )
                              }
                              className="rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                            >
                              {t("onboarding.replaceWithNew")}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleResolveConflict(
                                  conflict.id,
                                  "keep_both",
                                )
                              }
                              className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] disabled:opacity-60"
                            >
                              {t("onboarding.keepBoth")}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                <p className="text-xs text-[var(--text-muted)]">
                  {t("setup.skipRemainingHint")}
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                  >
                    <ArrowLeft
                      className="h-4 w-4"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{t("setup.back")}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!cvReady || completeBusy}
                    onClick={() => void handleCompleteStep4()}
                    className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>
                      {completeBusy
                        ? t("setup.finishingSetup")
                        : t("setup.finishSetupBtn")}
                    </span>
                    <ArrowRight
                      className="h-4 w-4"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* STEP 5: BROWSER EXTENSION */}
          {step === 5 && (
            <section
              aria-label={t("setup.step5Title")}
              className="space-y-6 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]">
                    <Puzzle
                      className="h-5 w-5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                      {t("setup.step5Title")}
                    </h2>
                    <span
                      className="mt-1.5 inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold"
                      style={{
                        backgroundColor: "var(--status-info-soft)",
                        color: "var(--status-info)",
                      }}
                    >
                      {t("setup.step5RecommendedBadge")}
                    </span>
                  </div>
                </div>
              </div>

              <p className="text-sm leading-relaxed text-[var(--text-muted)]">
                {t("setup.step5Desc")}
              </p>

              {/* Multi-Browser Installation Guide */}
              <ExtensionInstallGuide />

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                >
                  <ArrowLeft
                    className="h-4 w-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{t("setup.back")}</span>
                </button>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleCompleteStep5}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                  >
                    <span>{t("setup.step5SkipBtn")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCompleteStep5}
                    className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)]"
                  >
                    <span>{t("setup.step5InstalledBtn")}</span>
                    <ArrowRight
                      className="h-4 w-4"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* STEP 6: ALL SET! */}
          {step === 6 && (
            <section
              aria-label={t("setup.step6Title")}
              className="space-y-6 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
            >
              <div className="flex items-start gap-3">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: "var(--status-success-soft)",
                    color: "var(--status-success)",
                  }}
                >
                  <CheckCircle2
                    className="h-6 w-6"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                    {t("setup.step6Title")}
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-[var(--text-muted)]">
                    {t("setup.step6Desc")}
                  </p>
                  <p
                    className="mt-2 text-sm font-semibold"
                    style={{ color: "var(--status-success)" }}
                  >
                    {t("setup.step6GoodLuck")}
                  </p>
                </div>
              </div>

              {/* Completion Summary Cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {t("setup.summaryServices")}
                  </p>
                  <p
                    className="mt-1 text-sm font-semibold"
                    style={{ color: "var(--status-success)" }}
                  >
                    {t("setup.summaryServicesVal")}
                  </p>
                </div>

                <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {t("setup.summaryAi")}
                  </p>
                  <p className="mt-1 truncate font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {status
                      ? `${getProviderDisplayName(status.active_provider)} / ${status.active_model}`
                      : t("common.unknown")}
                  </p>
                </div>

                <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                  <p className="text-xs font-medium text-[var(--text-muted)]">
                    {t("setup.summaryMemory")}
                  </p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                    {t("setup.summaryMemoryVal", { count: activeFactsCount })}
                  </p>
                </div>
              </div>

              {/* Maintainer Feedback & Bug Report Card */}
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <MessageSquare
                    className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-primary)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {t("setup.feedbackTitle")}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                      {t("setup.feedbackBody")}
                    </p>
                  </div>
                </div>
                <a
                  href="https://github.com/lucashsouza7/career-graph/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                >
                  <span>{t("setup.feedbackCta")}</span>
                  <ExternalLink
                    className="h-3.5 w-3.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </a>
              </div>

              {/* Primary CTA */}
              <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] pt-4">
                <Link
                  href="/jobs"
                  className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)]"
                >
                  <Briefcase
                    className="h-4 w-4"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{t("setup.openJobsCta")}</span>
                </Link>
              </div>
            </section>
          )}
        </div>

        {/* Right: Persistent Setup Checklist & Local Privacy Card */}
        <aside className="min-w-0 space-y-4 lg:col-span-4">
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
              {t("setup.checklistTitle")}
            </h2>

            <ul className="mt-4 space-y-3.5">
              {/* Tick 1: Services OK */}
              <li className="flex items-start gap-3">
                <span
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                  style={
                    requiredServicesOk
                      ? {
                          backgroundColor: "var(--status-success-soft)",
                          color: "var(--status-success)",
                        }
                      : {
                          backgroundColor: "var(--bg-surface-subtle)",
                          color: "var(--text-muted)",
                        }
                  }
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    {t("setup.checkServices")}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {requiredServicesOk
                      ? t("setup.checkServicesOk")
                      : t("setup.checkServicesPending")}
                  </p>
                </div>
              </li>

              {/* Tick 2: Vault & AI Ready */}
              <li className="flex items-start gap-3">
                <span
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                  style={
                    aiReady
                      ? {
                          backgroundColor: "var(--status-success-soft)",
                          color: "var(--status-success)",
                        }
                      : vaultLocked
                        ? {
                            backgroundColor: "var(--status-warning-soft)",
                            color: "var(--status-warning)",
                          }
                        : {
                            backgroundColor: "var(--bg-surface-subtle)",
                            color: "var(--text-muted)",
                          }
                  }
                >
                  {vaultLocked ? (
                    <Lock className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Check className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    {t("setup.checkAi")}
                  </p>
                  <p className="truncate font-mono text-xs text-[var(--text-muted)]">
                    {vaultLocked
                      ? t("setup.checkAiLocked")
                      : aiReady && status
                        ? `${getProviderDisplayName(status.active_provider)} / ${status.active_model}`
                        : t("setup.checkAiPending")}
                  </p>
                </div>
              </li>

              {/* Tick 3: Base CV Indexed */}
              <li className="flex items-start gap-3">
                <span
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                  style={
                    cvReady
                      ? {
                          backgroundColor: "var(--status-success-soft)",
                          color: "var(--status-success)",
                        }
                      : {
                          backgroundColor: "var(--bg-surface-subtle)",
                          color: "var(--text-muted)",
                        }
                  }
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    {t("setup.checkCv")}
                  </p>
                  <p className="truncate font-mono text-xs text-[var(--text-muted)]">
                    {cvReady && status?.active_cv
                      ? status.active_cv.filename
                      : t("setup.checkCvPending")}
                  </p>
                </div>
              </li>

              {/* Tick 4: RAG Facts Count */}
              <li className="flex items-start gap-3">
                <span
                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                  style={
                    activeFactsCount > 0
                      ? {
                          backgroundColor: "var(--status-success-soft)",
                          color: "var(--status-success)",
                        }
                      : {
                          backgroundColor: "var(--bg-surface-subtle)",
                          color: "var(--text-muted)",
                        }
                  }
                >
                  <Layers className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--text-primary)]">
                    {t("setup.checkFacts")}
                  </p>
                  <p className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                    {t("setup.checkFactsCount", { count: activeFactsCount })}
                  </p>
                  {pendingConflictsCount > 0 && (
                    <span
                      className="mt-1 inline-block rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums"
                      style={{
                        backgroundColor: "var(--status-warning-soft)",
                        color: "var(--status-warning)",
                      }}
                    >
                      {t("setup.checkConflictsBadge", {
                        count: pendingConflictsCount,
                      })}
                    </span>
                  )}
                </div>
              </li>
            </ul>
          </div>

          {/* Local-First Privacy & LGPD/GDPR Card */}
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <div className="flex items-center gap-2">
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                {t("setup.privacyTitle")}
              </h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
              {t("setup.privacyBody")}
            </p>
          </div>
        </aside>
      </div>

      <OllamaInstallModal
        open={ollamaInstallModalOpen}
        recommendedModel={
          ollamaInspect?.recommended_model || ollamaModel || "qwen3:8b"
        }
        onClose={() => setOllamaInstallModalOpen(false)}
        onRedetect={() => void inspectOllama()}
      />

      <KeyValidationModal
        state={validationModal}
        deleteFailedBusy={deleteFailedBusy}
        onStop={() => {
          cancelValidationRef.current = true;
        }}
        onDeleteFailed={() => void handleDeleteFailedFromModal()}
        onClose={() => setValidationModal(null)}
      />
    </main>
  );
}
