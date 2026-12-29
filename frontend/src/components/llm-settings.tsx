"use client";

import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Sliders,
  Square,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { KeyHealthPanel } from "@/components/key-health-panel";
import { formatLocalTimestamp } from "@/lib/format";
import { type TranslationKey, useI18n } from "@/lib/i18n";
import { useToast } from "@/lib/toast";

type SettingsTab = "keys" | "routing" | "health" | "vault";

type ProviderId =
  | "gemini"
  | "openai"
  | "anthropic"
  | "github_models"
  | "azure_openai"
  | "ollama";

type CloudProviderId = Exclude<ProviderId, "ollama">;

type KeyHealthStatus =
  | "ACTIVE"
  | "COOLDOWN_RATE_LIMIT"
  | "EXHAUSTED_QUOTA"
  | "INVALID_KEY";

type AgentId = "agent_0" | "agent_1" | "agent_2" | "agent_3" | "agent_4";

type InstallerOs = "macos" | "windows" | "linux";

interface VaultStatus {
  mode: "auto_key" | "passphrase";
  unlocked: boolean;
}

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

interface BulkKeysResponse {
  keys?: LlmApiKey[];
  created?: LlmApiKey[];
  created_count?: number;
  count?: number;
  duplicates_skipped?: number;
}

interface KeyTestResult {
  ok: boolean;
  provider: string;
  model_name: string;
  status: KeyHealthStatus;
  message: string;
}

interface ProviderModelsResponse {
  provider: string;
  source: string;
  models: Array<string | { id?: string; name?: string }>;
  default_model?: string | null;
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

interface OllamaTestResult {
  ok: boolean;
  base_url: string;
  models: string[];
  tested_model: string | null;
  message: string;
}

interface OllamaPullResponse {
  ok: boolean;
  model: string;
  message?: string;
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

const PROVIDERS: ReadonlyArray<{
  id: ProviderId;
  label: string;
  freeTier?: boolean;
}> = [
  { id: "gemini", label: "Google Gemini", freeTier: true },
  { id: "openai", label: "OpenAI" },
  { id: "anthropic", label: "Anthropic Claude" },
  { id: "github_models", label: "GitHub Models", freeTier: true },
  { id: "azure_openai", label: "Azure OpenAI" },
  { id: "ollama", label: "Local Ollama", freeTier: true },
];

const AGENTS: ReadonlyArray<{
  id: AgentId;
  titleKey: TranslationKey;
  roleKey: TranslationKey;
}> = [
  {
    id: "agent_0",
    titleKey: "settings.agentTitle.agent_0",
    roleKey: "settings.agentRole.agent_0",
  },
  {
    id: "agent_1",
    titleKey: "settings.agentTitle.agent_1",
    roleKey: "settings.agentRole.agent_1",
  },
  {
    id: "agent_2",
    titleKey: "settings.agentTitle.agent_2",
    roleKey: "settings.agentRole.agent_2",
  },
  {
    id: "agent_3",
    titleKey: "settings.agentTitle.agent_3",
    roleKey: "settings.agentRole.agent_3",
  },
  {
    id: "agent_4",
    titleKey: "settings.agentTitle.agent_4",
    roleKey: "settings.agentRole.agent_4",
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

const PROVIDER_ORDER_STORAGE_KEY = "careergraph.prefs.providerOrder";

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

function getProviderLabel(provider: ProviderId): string {
  return PROVIDERS.find((item) => item.id === provider)?.label ?? provider;
}

function isKeyFailed(key: LlmApiKey): boolean {
  if (key.is_invalid) {
    return true;
  }
  return key.model_health.some(
    (entry) =>
      entry.status === "INVALID_KEY" ||
      entry.status === "EXHAUSTED_QUOTA" ||
      entry.status === "COOLDOWN_RATE_LIMIT",
  );
}

function isOllamaModelInstalled(
  installedModels: OllamaInstalledModel[],
  targetModel: string,
): boolean {
  const normalized = targetModel.trim().toLowerCase();
  if (!normalized) return false;
  return installedModels.some((item) => {
    const candidate = item.name.trim().toLowerCase();
    return (
      candidate === normalized ||
      (!normalized.includes(":") && candidate.startsWith(`${normalized}:`))
    );
  });
}

function pickSensibleModel(
  models: string[],
  preferred?: string | null,
): string {
  if (models.length === 0) return "";
  const trimmed = preferred?.trim();
  if (trimmed && models.includes(trimmed)) return trimmed;
  const gemini25 = models.find((m) => m === "gemini-2.5-flash");
  if (gemini25) return gemini25;
  const geminiFlash = models.find((m) => m.includes("gemini-2.5-flash"));
  if (geminiFlash) return geminiFlash;
  return models[0];
}

function detectClientOs(): InstallerOs {
  if (typeof navigator === "undefined") return "macos";
  const ua = `${navigator.userAgent} ${navigator.platform}`.toLowerCase();
  if (ua.includes("win")) return "windows";
  if (ua.includes("linux") && !ua.includes("android")) return "linux";
  return "macos";
}

function buildOllamaInstallerScript(
  os: InstallerOs,
  rawModel: string,
): { filename: string; content: string; mimeType: string } {
  const model = rawModel.trim().replace(/[^a-zA-Z0-9._:/-]/g, "") || "qwen3:8b";
  if (os === "macos") {
    return {
      filename: "install-ollama-careergraph.command",
      mimeType: "text/plain;charset=utf-8",
      content: [
        "#!/usr/bin/env bash",
        "set -e",
        'echo "=== CareerGraph Local Ollama Setup (macOS) ==="',
        "if ! command -v ollama >/dev/null 2>&1; then",
        "  curl -fsSL https://ollama.com/install.sh | sh",
        "fi",
        'launchctl setenv OLLAMA_HOST "0.0.0.0:11434" || true',
        "export OLLAMA_HOST=0.0.0.0:11434",
        "if ! curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then",
        "  nohup env OLLAMA_HOST=0.0.0.0:11434 ollama serve >/tmp/ollama-careergraph.log 2>&1 &",
        "  sleep 3",
        "fi",
        `ollama pull "${model}"`,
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
        "if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {",
        "  winget install -e --id Ollama.Ollama --accept-source-agreements --accept-package-agreements",
        "}",
        '[Environment]::SetEnvironmentVariable("OLLAMA_HOST", "0.0.0.0:11434", "User")',
        '$env:OLLAMA_HOST = "0.0.0.0:11434"',
        `ollama pull "${model}"`,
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
      "if ! command -v ollama >/dev/null 2>&1; then",
      "  curl -fsSL https://ollama.com/install.sh | sh",
      "fi",
      "export OLLAMA_HOST=0.0.0.0:11434",
      "if ! curl -fsS http://127.0.0.1:11434/api/tags >/dev/null 2>&1; then",
      "  nohup env OLLAMA_HOST=0.0.0.0:11434 ollama serve >/tmp/ollama-careergraph.log 2>&1 &",
      "  sleep 3",
      "fi",
      `ollama pull "${model}"`,
      'echo "Done! Return to CareerGraph and click Re-detect Ollama."',
      "",
    ].join("\n"),
  };
}

async function apiRequest<T>(
  path: string,
  options?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T | null }> {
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
      return { ok: true, status: 204, data: null };
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    if (!response.ok) {
      return { ok: false, status: response.status, data: null };
    }

    return { ok: true, status: response.status, data: payload as T };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

function HealthBadge({
  status,
  modelName,
}: {
  status: KeyHealthStatus;
  modelName?: string;
}) {
  const palette =
    status === "ACTIVE"
      ? {
          bg: "var(--status-success-soft)",
          fg: "var(--status-success)",
          border: "var(--status-success)",
        }
      : status === "INVALID_KEY"
        ? {
            bg: "var(--status-danger-soft)",
            fg: "var(--status-danger)",
            border: "var(--status-danger)",
          }
        : {
            bg: "var(--status-warning-soft)",
            fg: "var(--status-warning)",
            border: "var(--status-warning)",
          };

  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
      style={{
        backgroundColor: palette.bg,
        color: palette.fg,
        borderColor: palette.border,
      }}
    >
      {modelName ? <span className="font-mono">{modelName}:</span> : null}
      <span className="font-mono">{status}</span>
    </span>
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
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [state?.open, state?.running, onClose]);

  if (!state?.open) return null;

  const ratio =
    state.total > 0 ? Math.min(1, Math.max(0, state.current / state.total)) : 0;

  const titleKey: TranslationKey = state.running
    ? "setup.validationModal.titleRunning"
    : state.stopped
      ? "setup.validationModal.titleStopped"
      : "setup.validationModal.titleDone";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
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
        aria-labelledby="settings-validation-modal-title"
        className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
        style={{ boxShadow: "var(--shadow-md)" }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3
              id="settings-validation-modal-title"
              className="font-display text-base font-semibold text-[var(--text-primary)]"
            >
              {t(titleKey)}
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {getProviderLabel(state.provider)}
            </p>
          </div>
          {!state.running && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t("common.close")}
              className="rounded-[var(--radius-sm)] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="mt-4 space-y-4">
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
                  provider: getProviderLabel(state.provider),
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
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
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
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-3.5 py-2 text-xs font-semibold disabled:opacity-60"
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
                className="rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)]"
              >
                {t("setup.validationModal.doneBtn")}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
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
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-ollama-install-title"
        className="w-full max-w-lg rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
        style={{ boxShadow: "var(--shadow-md)" }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3
              id="settings-ollama-install-title"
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
            className="rounded-[var(--radius-sm)] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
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

          <div className="grid grid-cols-3 gap-2">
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

          <button
            type="button"
            onClick={handleDownloadScript}
            className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)]"
          >
            <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>
              {t("setup.ollamaModalDownloadBtn", { filename: script.filename })}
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

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
          >
            {t("common.close")}
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onRedetect();
            }}
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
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

export function LlmSettings() {
  const { t } = useI18n();
  const { notify } = useToast();

  const [activeTab, setActiveTab] = useState<SettingsTab>("keys");
  const [initialLoading, setInitialLoading] = useState(true);

  // Vault state
  const [vault, setVault] = useState<VaultStatus>({
    mode: "auto_key",
    unlocked: true,
  });
  const [vaultBusy, setVaultBusy] = useState(false);
  const [newPassphrase, setNewPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [unlockPassphrase, setUnlockPassphrase] = useState("");
  const [autoModePassphrase, setAutoModePassphrase] = useState("");
  const [showAutoModeForm, setShowAutoModeForm] = useState(false);

  // Keys & Pool state
  const [activeProvider, setActiveProvider] = useState<ProviderId>("gemini");
  const [keys, setKeys] = useState<LlmApiKey[]>([]);
  const [keyInputMode, setKeyInputMode] = useState<"single" | "bulk">("single");
  const [singleApiKey, setSingleApiKey] = useState("");
  const [showSingleKey, setShowSingleKey] = useState(false);
  const [singlePriority, setSinglePriority] = useState("1");
  const [bulkKeysText, setBulkKeysText] = useState("");
  const [keysBusy, setKeysBusy] = useState(false);
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [editingKeyId, setEditingKeyId] = useState<string | null>(null);
  const [editPriority, setEditPriority] = useState("1");
  const [editApiKey, setEditApiKey] = useState("");
  const [deleteFailedBusy, setDeleteFailedBusy] = useState(false);
  const [validationModal, setValidationModal] =
    useState<ValidationModalState | null>(null);
  const cancelValidationRef = useRef(false);
  const [healthRefreshKey, setHealthRefreshKey] = useState(0);

  // Live provider models catalog
  const [liveModelsByProvider, setLiveModelsByProvider] = useState<
    Partial<Record<ProviderId, ProviderModelCatalog>>
  >({});
  const [modelsLoadingProvider, setModelsLoadingProvider] =
    useState<ProviderId | null>(null);
  const [providerOrder, setProviderOrder] = useState<ProviderId[]>([]);
  const [selectedModelByProvider, setSelectedModelByProvider] = useState<
    Partial<Record<ProviderId, string>>
  >({});
  const [customModelProviders, setCustomModelProviders] = useState<
    Partial<Record<ProviderId, boolean>>
  >({});

  // Ollama state
  const [ollamaInspect, setOllamaInspect] = useState<OllamaInspectState | null>(
    null,
  );
  const [ollamaInspectBusy, setOllamaInspectBusy] = useState(false);
  const [ollamaModelName, setOllamaModelName] = useState("");
  const [ollamaBusy, setOllamaBusy] = useState(false);
  const [ollamaPullingModel, setOllamaPullingModel] = useState<string | null>(
    null,
  );
  const [ollamaInstallModalOpen, setOllamaInstallModalOpen] = useState(false);

  // Routing state
  const [routing, setRouting] = useState<RoutingConfig>(DEFAULT_ROUTING);
  const [routingBusy, setRoutingBusy] = useState(false);
  const [overridesExpanded, setOverridesExpanded] = useState(false);

  const fetchKeys = useCallback(async () => {
    const response = await apiRequest<{ keys: LlmApiKey[] }>("api/v1/llm/keys");
    if (response.ok && response.data) {
      setKeys(response.data.keys);
    }
  }, []);

  const refreshKeysAndHealth = useCallback(async () => {
    await fetchKeys();
    setHealthRefreshKey((prev) => prev + 1);
  }, [fetchKeys]);

  const loadProviderModels = useCallback(
    async (
      provider: ProviderId,
      forceRefresh = false,
      notifyOnResult = false,
    ): Promise<string[]> => {
      setModelsLoadingProvider(provider);
      const qs = `provider=${encodeURIComponent(provider)}${forceRefresh ? "&refresh=true" : ""}`;
      const res = await apiRequest<ProviderModelsResponse>(
        `api/v1/llm/models?${qs}`,
      );
      setModelsLoadingProvider(null);

      if (!res.ok || !res.data) {
        if (notifyOnResult) {
          notify({
            variant: "error",
            titleKey: "setup.modelsRefreshFailed",
            params: { provider: getProviderLabel(provider) },
          });
        }
        return [];
      }

      const normalized = Array.from(
        new Set(
          (res.data.models ?? [])
            .map((item) =>
              typeof item === "string"
                ? item.trim()
                : (item.id ?? item.name ?? "").trim(),
            )
            .filter((item) => item.length > 0),
        ),
      ).sort((a, b) => a.localeCompare(b));

      const catalog: ProviderModelCatalog = {
        source: res.data.source,
        models: normalized,
        defaultModel: res.data.default_model?.trim() || null,
      };
      setLiveModelsByProvider((prev) => ({ ...prev, [provider]: catalog }));

      if (notifyOnResult) {
        if (normalized.length > 0) {
          notify({
            variant: "success",
            titleKey: "setup.modelsRefreshedSuccess",
            params: {
              count: normalized.length,
              provider: getProviderLabel(provider),
            },
          });
        } else {
          notify({
            variant: "error",
            titleKey: "setup.modelsRefreshFailed",
            params: { provider: getProviderLabel(provider) },
          });
        }
      }
      return normalized;
    },
    [notify],
  );

  const inspectOllama = useCallback(
    async (overrideUrl?: string) => {
      const targetUrl =
        (overrideUrl ?? routing.ollama_base_url).trim() ||
        "http://host.docker.internal:11434";
      setOllamaInspectBusy(true);
      const res = await apiRequest<OllamaInspectRawResponse>(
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

      const parsed: OllamaInspectState = {
        installed: Boolean(raw.installed),
        base_url: raw.base_url || targetUrl,
        models: normalizedModels,
        ram_gb: raw.ram_gb ?? raw.hardware?.ram_gb ?? 0,
        cpu_cores: raw.cpu_cores ?? raw.hardware?.cpu_cores ?? 0,
        recommended_model:
          raw.recommended_model ??
          raw.recommendation?.recommended_model ??
          "qwen3:8b",
        lightweight_model:
          raw.lightweight_model ?? raw.recommendation?.lightweight_model ?? null,
      };
      setOllamaInspect(parsed);

      if (parsed.installed && parsed.models.length > 0) {
        setOllamaModelName((current) => {
          if (current && isOllamaModelInstalled(parsed.models, current)) {
            return current;
          }
          if (isOllamaModelInstalled(parsed.models, parsed.recommended_model)) {
            return parsed.recommended_model;
          }
          return parsed.models[0].name;
        });
      }
    },
    [routing.ollama_base_url],
  );

  const fetchAll = useCallback(async () => {
    setInitialLoading(true);

    const [vaultRes, keysRes, routingRes] = await Promise.all([
      apiRequest<VaultStatus>("api/v1/vault/status"),
      apiRequest<{ keys: LlmApiKey[] }>("api/v1/llm/keys"),
      apiRequest<RoutingConfig>("api/v1/llm/routing"),
    ]);

    if (!vaultRes.ok) {
      notify({
        variant: "error",
        titleKey:
          vaultRes.status === 0
            ? "common.backendUnreachable"
            : "settings.errLoadVault",
      });
    } else if (vaultRes.data) {
      setVault(vaultRes.data);
    }

    if (keysRes.ok && keysRes.data) {
      setKeys(keysRes.data.keys);
    }

    if (routingRes.ok && routingRes.data) {
      setRouting({
        ...DEFAULT_ROUTING,
        ...routingRes.data,
        agent_overrides: {
          ...DEFAULT_ROUTING.agent_overrides,
          ...(routingRes.data.agent_overrides ?? {}),
        },
      });
    }

    setInitialLoading(false);
  }, [notify]);

  useEffect(() => {
    setProviderOrder(readStoredProviderOrder());
    void fetchAll();
  }, [fetchAll]);

  // Auto-inspect Ollama once loaded
  useEffect(() => {
    if (!initialLoading) {
      void inspectOllama();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialLoading]);

  // Auto-fetch live models for the default routing provider
  useEffect(() => {
    if (
      !initialLoading &&
      vault.unlocked &&
      !liveModelsByProvider[routing.default_provider]
    ) {
      const hasKeysOrOllama =
        routing.default_provider === "ollama" ||
        keys.some((k) => k.provider === routing.default_provider);
      if (hasKeysOrOllama) {
        void loadProviderModels(routing.default_provider, false, false);
      }
    }
  }, [
    initialLoading,
    vault.unlocked,
    routing.default_provider,
    keys,
    liveModelsByProvider,
    loadProviderModels,
  ]);

  // Vault handlers
  async function handleEnablePassphrase(event: FormEvent) {
    event.preventDefault();
    if (newPassphrase.length < 8) {
      notify({ variant: "error", titleKey: "settings.errPassphraseShort" });
      return;
    }
    if (newPassphrase !== confirmPassphrase) {
      notify({ variant: "error", titleKey: "settings.errPassphraseMismatch" });
      return;
    }

    setVaultBusy(true);
    const res = await apiRequest<VaultStatus>("api/v1/vault/passphrase", {
      method: "POST",
      body: JSON.stringify({ passphrase: newPassphrase }),
    });
    setVaultBusy(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errEnablePassphrase",
      });
      return;
    }

    setVault(res.data);
    setNewPassphrase("");
    setConfirmPassphrase("");
    notify({ variant: "success", titleKey: "settings.passphraseEnabled" });
  }

  async function handleLockVault() {
    setVaultBusy(true);
    const res = await apiRequest<VaultStatus>("api/v1/vault/lock", {
      method: "POST",
    });
    setVaultBusy(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errLockVault",
      });
      return;
    }

    setVault(res.data);
    setShowAutoModeForm(false);
    notify({ variant: "success", titleKey: "settings.vaultLockedSuccess" });
  }

  async function handleUnlockVault(event: FormEvent) {
    event.preventDefault();
    if (!unlockPassphrase) {
      notify({ variant: "error", titleKey: "settings.errEnterPassphrase" });
      return;
    }

    setVaultBusy(true);
    const res = await apiRequest<VaultStatus>("api/v1/vault/unlock", {
      method: "POST",
      body: JSON.stringify({ passphrase: unlockPassphrase }),
    });
    setVaultBusy(false);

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
    setUnlockPassphrase("");
    notify({ variant: "success", titleKey: "settings.vaultUnlockedSuccess" });
    await refreshKeysAndHealth();
  }

  async function handleReturnToAutoMode(event: FormEvent) {
    event.preventDefault();
    if (!autoModePassphrase) {
      notify({ variant: "error", titleKey: "settings.errCurrentPassphrase" });
      return;
    }

    setVaultBusy(true);
    const res = await apiRequest<VaultStatus>("api/v1/vault/auto-mode", {
      method: "POST",
      body: JSON.stringify({ passphrase: autoModePassphrase }),
    });
    setVaultBusy(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errAutoMode",
      });
      return;
    }

    setVault(res.data);
    setAutoModePassphrase("");
    setShowAutoModeForm(false);
    notify({ variant: "success", titleKey: "settings.autoModeSuccess" });
  }

  // Auto-validation modal runner
  async function runValidationModal(
    targets: LlmApiKey[],
    provider: CloudProviderId,
  ) {
    if (targets.length === 0) return;

    cancelValidationRef.current = false;
    setValidationModal({
      open: true,
      provider,
      running: true,
      stopped: false,
      refreshingModels: false,
      current: 0,
      total: targets.length,
      verifiedCount: 0,
      failedCount: 0,
      failedKeys: [],
      latestKey: null,
    });

    let verifiedCount = 0;
    let failedCount = 0;
    const failedKeysInRun: LlmApiKey[] = [];
    const modelHint =
      routing.default_provider === provider && routing.default_model.trim()
        ? routing.default_model.trim()
        : undefined;

    for (let idx = 0; idx < targets.length; idx += 1) {
      if (cancelValidationRef.current) break;

      const key = targets[idx];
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

      const res = await apiRequest<KeyTestResult>(
        `api/v1/llm/keys/${key.id}/test`,
        {
          method: "POST",
          body: JSON.stringify(modelHint ? { model_name: modelHint } : {}),
        },
      );

      const passed = Boolean(res.ok && res.data?.ok);
      if (passed) {
        verifiedCount += 1;
      } else {
        failedCount += 1;
        failedKeysInRun.push(key);
      }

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
      prev ? { ...prev, refreshingModels: true } : prev,
    );

    if (verifiedCount > 0) {
      await loadProviderModels(provider, true, false);
    }
    await refreshKeysAndHealth();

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

  // Key Pool handlers
  async function handleResetPool() {
    setKeysBusy(true);
    const res = await apiRequest<{ reset_count: number }>(
      "api/v1/llm/pool/reset",
      {
        method: "POST",
        body: JSON.stringify({ include_invalid: false }),
      },
    );
    setKeysBusy(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errResetPool",
      });
      return;
    }

    await refreshKeysAndHealth();
    notify({
      variant: "success",
      titleKey: "keyHealth.resetPoolSuccess",
      params: { count: res.data.reset_count },
    });
  }

  async function handleAddSingleKey(event: FormEvent) {
    event.preventDefault();
    if (activeProvider === "ollama") return;

    const trimmedKey = singleApiKey.trim();
    if (!trimmedKey) {
      notify({ variant: "error", titleKey: "settings.errApiKeyRequired" });
      return;
    }

    const parsedPriority = Number.parseInt(singlePriority, 10);
    const priority = Number.isNaN(parsedPriority) ? 1 : parsedPriority;

    setKeysBusy(true);
    const res = await apiRequest<LlmApiKey>("api/v1/llm/keys", {
      method: "POST",
      body: JSON.stringify({
        provider: activeProvider,
        api_key: trimmedKey,
        priority,
      }),
    });
    setKeysBusy(false);

    if (res.status === 409) {
      notify({
        variant: "warning",
        titleKey: "setup.keys.duplicateSingleSkipped",
        params: { provider: getProviderLabel(activeProvider) },
      });
      setSingleApiKey("");
      return;
    }

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errSaveKey",
      });
      return;
    }

    setSingleApiKey("");
    await refreshKeysAndHealth();
    notify({
      variant: "success",
      titleKey: "settings.keySaved",
      params: {
        key: res.data.masked_key,
        provider: getProviderLabel(activeProvider),
      },
    });
    await runValidationModal([res.data], activeProvider);
  }

  async function handleBulkAddKeys(event: FormEvent) {
    event.preventDefault();
    if (activeProvider === "ollama") return;

    const parsedKeys = bulkKeysText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (parsedKeys.length === 0) {
      notify({ variant: "error", titleKey: "settings.errBulkEmpty" });
      return;
    }

    setKeysBusy(true);
    const res = await apiRequest<BulkKeysResponse>("api/v1/llm/keys/bulk", {
      method: "POST",
      body: JSON.stringify({
        provider: activeProvider,
        api_keys: parsedKeys,
      }),
    });
    setKeysBusy(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errBulkSave",
      });
      return;
    }

    const createdList = res.data.created ?? res.data.keys ?? [];
    const createdCount =
      res.data.created_count ?? res.data.count ?? createdList.length;
    const duplicatesSkipped = res.data.duplicates_skipped ?? 0;

    setBulkKeysText("");
    await refreshKeysAndHealth();

    if (duplicatesSkipped > 0) {
      notify({
        variant: "warning",
        titleKey: "setup.keys.duplicatesBulkSkipped",
        params: {
          count: duplicatesSkipped,
          provider: getProviderLabel(activeProvider),
        },
      });
    }

    if (createdCount > 0) {
      notify({
        variant: "success",
        titleKey: "settings.bulkSaved",
        params: {
          count: createdCount,
          provider: getProviderLabel(activeProvider),
        },
      });
      await runValidationModal(createdList, activeProvider);
    }
  }

  async function handleTestKey(key: LlmApiKey) {
    setTestingKeyId(key.id);
    const res = await apiRequest<KeyTestResult>(
      `api/v1/llm/keys/${key.id}/test`,
      {
        method: "POST",
        body: JSON.stringify({}),
      },
    );
    setTestingKeyId(null);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errTestKey",
        params: { key: key.masked_key },
      });
      return;
    }

    await refreshKeysAndHealth();
    if (res.data.ok) {
      notify({
        variant: "success",
        titleKey: "settings.keyTestPassed",
        params: { key: key.masked_key, model: res.data.model_name },
      });
    } else {
      notify({
        variant: "error",
        titleKey: "settings.errTestKey",
        params: { key: key.masked_key },
      });
    }
  }

  async function handleToggleKeyEnabled(key: LlmApiKey) {
    setKeysBusy(true);
    const res = await apiRequest<LlmApiKey>(`api/v1/llm/keys/${key.id}`, {
      method: "PATCH",
      body: JSON.stringify({ enabled: !key.enabled }),
    });
    setKeysBusy(false);

    if (!res.ok) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errUpdateKey",
        params: { key: key.masked_key },
      });
      return;
    }

    await refreshKeysAndHealth();
  }

  async function handleDeleteKey(key: LlmApiKey) {
    setKeysBusy(true);
    const res = await apiRequest<null>(`api/v1/llm/keys/${key.id}`, {
      method: "DELETE",
    });
    setKeysBusy(false);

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

    await refreshKeysAndHealth();
    notify({
      variant: "success",
      titleKey: "settings.keyDeleted",
      params: { key: key.masked_key },
    });
  }

  async function handleDeleteFailedKeys(targets: LlmApiKey[]) {
    if (targets.length === 0) return;
    setDeleteFailedBusy(true);
    let deletedCount = 0;

    for (const key of targets) {
      const res = await apiRequest<null>(`api/v1/llm/keys/${key.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        deletedCount += 1;
      }
    }

    setDeleteFailedBusy(false);
    await refreshKeysAndHealth();

    if (deletedCount > 0) {
      setValidationModal((prev) => (prev ? { ...prev, failedKeys: [] } : prev));
      notify({
        variant: "success",
        titleKey: "setup.poolDeletedFailedSuccess",
        params: { count: deletedCount },
      });
    } else {
      notify({ variant: "error", titleKey: "setup.poolDeleteFailedError" });
    }
  }

  function startEditKey(key: LlmApiKey) {
    setEditingKeyId(key.id);
    setEditPriority(String(key.priority));
    setEditApiKey("");
  }

  function cancelEditKey() {
    setEditingKeyId(null);
    setEditPriority("1");
    setEditApiKey("");
  }

  async function handleSaveEditKey(key: LlmApiKey) {
    const parsedPriority = Number.parseInt(editPriority, 10);
    const trimmedSecret = editApiKey.trim();

    if (
      !Number.isFinite(parsedPriority) ||
      parsedPriority < 1 ||
      parsedPriority > 10000
    ) {
      notify({ variant: "error", titleKey: "settings.errPriorityRange" });
      return;
    }

    const body: Record<string, unknown> = { priority: parsedPriority };
    if (trimmedSecret) {
      body.api_key = trimmedSecret;
    }

    setKeysBusy(true);
    const res = await apiRequest<LlmApiKey>(`api/v1/llm/keys/${key.id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    setKeysBusy(false);

    if (!res.ok) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errUpdateKey",
        params: { key: key.masked_key },
      });
      return;
    }

    const updatedMask = res.data?.masked_key ?? key.masked_key;
    cancelEditKey();
    await refreshKeysAndHealth();
    notify({
      variant: "success",
      titleKey: trimmedSecret
        ? "settings.keyUpdatedRotated"
        : "settings.keyUpdated",
      params: { key: updatedMask },
    });
  }

  // Ollama handlers
  async function handleTestOllama(event: FormEvent) {
    event.preventDefault();
    setOllamaBusy(true);

    const res = await apiRequest<OllamaTestResult>("api/v1/llm/ollama/test", {
      method: "POST",
      body: JSON.stringify({
        base_url: routing.ollama_base_url.trim(),
        model_name: ollamaModelName.trim() || undefined,
        run_completion: true,
      }),
    });
    setOllamaBusy(false);

    if (!res.ok || !res.data) {
      notify({
        variant: "error",
        titleKey:
          res.status === 0
            ? "common.backendUnreachable"
            : "settings.errOllamaTest",
      });
      return;
    }

    if (res.data.ok) {
      if (res.data.tested_model) {
        setOllamaModelName(res.data.tested_model);
        notify({
          variant: "success",
          titleKey: "setup.ollamaConnectedSuccessModel",
          params: { model: res.data.tested_model },
        });
      } else {
        notify({
          variant: "success",
          titleKey: "setup.ollamaConnectedModelsFound",
          params: { count: res.data.models.length },
        });
      }
      await inspectOllama();
    } else {
      notify({
        variant: "error",
        titleKey: "setup.ollamaUnreachable",
      });
    }
  }

  async function handlePullOllamaModel(model: string) {
    setOllamaPullingModel(model);
    const res = await apiRequest<OllamaPullResponse>("api/v1/llm/ollama/pull", {
      method: "POST",
      body: JSON.stringify({
        base_url: routing.ollama_base_url.trim(),
        model,
      }),
    });
    setOllamaPullingModel(null);

    if (!res.ok || !res.data?.ok) {
      notify({
        variant: "error",
        titleKey: "setup.ollamaPullError",
        params: { model },
      });
      return;
    }

    setOllamaModelName(model);
    await inspectOllama();
    notify({
      variant: "success",
      titleKey: "setup.ollamaPullSuccess",
      params: { model },
    });
  }

  // Routing handlers
  function getModelsForProvider(provId: ProviderId): string[] {
    if (provId === "ollama") {
      return (ollamaInspect?.models ?? [])
        .map((m) => m.name)
        .sort((a, b) => a.localeCompare(b));
    }
    return liveModelsByProvider[provId]?.models ?? [];
  }

  function getSelectedModelForProvider(provId: ProviderId): string {
    const explicit = selectedModelByProvider[provId];
    if (explicit !== undefined) {
      return explicit;
    }
    if (provId === routing.default_provider && routing.default_model.trim()) {
      return routing.default_model;
    }
    if (provId === "ollama") {
      return (
        routing.ollama_fallback_model?.trim() ||
        ollamaModelName.trim() ||
        ollamaInspect?.models[0]?.name ||
        ""
      );
    }
    const catalog = liveModelsByProvider[provId];
    if (catalog?.models.length) {
      return pickSensibleModel(catalog.models, catalog.defaultModel);
    }
    return "";
  }

  function handleProviderModelChange(provId: ProviderId, nextModel: string) {
    setSelectedModelByProvider((prev) => ({ ...prev, [provId]: nextModel }));
    const primaryProvider = orderedProviders[0] ?? routing.default_provider;
    if (provId === primaryProvider) {
      setRouting((prev) => ({
        ...prev,
        default_provider: provId,
        default_model: nextModel,
      }));
    } else if (provId === "ollama") {
      setRouting((prev) => ({
        ...prev,
        ollama_fallback_model: nextModel.trim() || null,
      }));
    }
  }

  function handleMoveProvider(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= orderedProviders.length) {
      return;
    }
    const nextOrder = [...orderedProviders];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIndex, 0, moved);
    setProviderOrder(nextOrder);
    writeStoredProviderOrder(nextOrder);

    const nextPrimary = nextOrder[0];
    const nextPrimaryModel = getSelectedModelForProvider(nextPrimary);
    const hasOllamaBelowPrimary =
      nextPrimary !== "ollama" && nextOrder.includes("ollama");

    setRouting((prev) => ({
      ...prev,
      default_provider: nextPrimary,
      default_model: nextPrimaryModel || prev.default_model,
      fallback_to_ollama_on_exhausted: hasOllamaBelowPrimary,
    }));
  }

  function updateAgentOverride(agentId: AgentId, providerValue: string) {
    setRouting((prev) => {
      if (providerValue === "inherit") {
        return {
          ...prev,
          agent_overrides: { ...prev.agent_overrides, [agentId]: null },
        };
      }
      const nextProvider = providerValue as ProviderId;
      const existing = prev.agent_overrides[agentId];
      const catalog = liveModelsByProvider[nextProvider];
      const suggestedModel =
        existing && existing.provider === nextProvider
          ? existing.model
          : catalog?.models.length
            ? pickSensibleModel(catalog.models, catalog.defaultModel)
            : "";

      if (!catalog) {
        void loadProviderModels(nextProvider, false, false);
      }

      return {
        ...prev,
        agent_overrides: {
          ...prev.agent_overrides,
          [agentId]: { provider: nextProvider, model: suggestedModel },
        },
      };
    });
  }

  function updateAgentModel(agentId: AgentId, model: string) {
    setRouting((prev) => {
      const existing = prev.agent_overrides[agentId];
      if (!existing) return prev;
      return {
        ...prev,
        agent_overrides: {
          ...prev.agent_overrides,
          [agentId]: { ...existing, model },
        },
      };
    });
  }

  async function saveRoutingConfig(notifyPriorityToast = false) {
    const primaryProvider = orderedProviders[0] ?? routing.default_provider;
    const primaryModel = (
      getSelectedModelForProvider(primaryProvider) || routing.default_model
    ).trim();

    if (!primaryModel) {
      notify({ variant: "error", titleKey: "settings.errDefaultModelEmpty" });
      return;
    }

    const hasOllamaFallback =
      primaryProvider !== "ollama" && orderedProviders.includes("ollama");
    const ollamaSelectedModel = getSelectedModelForProvider("ollama").trim();

    setRoutingBusy(true);
    const payload: RoutingConfig = {
      ...routing,
      default_provider: primaryProvider,
      default_model: primaryModel,
      ollama_base_url: routing.ollama_base_url.trim(),
      azure_endpoint: routing.azure_endpoint?.trim() || null,
      azure_api_version: routing.azure_api_version.trim() || "2024-10-21",
      github_models_base_url:
        routing.github_models_base_url.trim() ||
        "https://models.inference.ai.azure.com",
      fallback_to_ollama_on_exhausted: Boolean(hasOllamaFallback),
      ollama_fallback_model: hasOllamaFallback
        ? ollamaSelectedModel || routing.ollama_fallback_model?.trim() || null
        : null,
    };

    const res = await apiRequest<RoutingConfig>("api/v1/llm/routing", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    setRoutingBusy(false);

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

    if (orderedProviders.length > 0) {
      writeStoredProviderOrder(orderedProviders);
      setProviderOrder(orderedProviders);
    }
    setRouting({
      ...DEFAULT_ROUTING,
      ...res.data,
      agent_overrides: {
        ...DEFAULT_ROUTING.agent_overrides,
        ...(res.data.agent_overrides ?? {}),
      },
    });
    setHealthRefreshKey((prev) => prev + 1);
    if (notifyPriorityToast) {
      notify({
        variant: "success",
        titleKey: "setup.prioritySavedSuccess",
        params: { provider: getProviderLabel(primaryProvider) },
      });
    } else {
      notify({ variant: "success", titleKey: "settings.routingSaved" });
    }
  }

  async function handleSaveRouting(event: FormEvent) {
    event.preventDefault();
    await saveRoutingConfig(false);
  }

  // Derived data
  const activeProviderKeys = useMemo(
    () => keys.filter((item) => item.provider === activeProvider),
    [keys, activeProvider],
  );
  const activeProviderFailedKeys = useMemo(
    () => activeProviderKeys.filter(isKeyFailed),
    [activeProviderKeys],
  );
  const customizedStageCount = useMemo(
    () =>
      Object.values(routing.agent_overrides).filter((item) => item !== null)
        .length,
    [routing.agent_overrides],
  );

  const configuredProviders = useMemo<ProviderId[]>(() => {
    const active: ProviderId[] = [];
    for (const prov of PROVIDERS) {
      if (prov.id === "ollama") continue;
      const hasEnabledValidKey = keys.some(
        (k) => k.provider === prov.id && k.enabled && !k.is_invalid,
      );
      if (hasEnabledValidKey || routing.default_provider === prov.id) {
        active.push(prov.id);
      }
    }
    const ollamaReady = Boolean(
      ollamaInspect?.installed ||
        routing.default_provider === "ollama" ||
        routing.fallback_to_ollama_on_exhausted,
    );
    if (ollamaReady) {
      active.push("ollama");
    }
    return active;
  }, [
    keys,
    ollamaInspect,
    routing.default_provider,
    routing.fallback_to_ollama_on_exhausted,
  ]);

  const orderedProviders = useMemo<ProviderId[]>(() => {
    const activeSet = new Set(configuredProviders);
    const preserved = providerOrder.filter((id) => activeSet.has(id));
    const result = [...preserved];
    if (
      activeSet.has(routing.default_provider) &&
      !result.includes(routing.default_provider)
    ) {
      result.unshift(routing.default_provider);
    }
    const missingCloud = configuredProviders.filter(
      (id) => id !== "ollama" && !result.includes(id),
    );
    const hasOllamaMissing =
      activeSet.has("ollama") && !result.includes("ollama");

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
  }, [providerOrder, configuredProviders, routing.default_provider]);

  // Auto-fetch live models for all configured cloud providers when Model Routing tab is open
  useEffect(() => {
    if (initialLoading || !vault.unlocked || activeTab !== "routing") {
      return;
    }
    for (const provId of orderedProviders) {
      if (provId === "ollama") continue;
      if (
        !liveModelsByProvider[provId] &&
        keys.some((k) => k.provider === provId)
      ) {
        void loadProviderModels(provId, false, false);
      }
    }
  }, [
    initialLoading,
    vault.unlocked,
    activeTab,
    orderedProviders,
    keys,
    liveModelsByProvider,
    loadProviderModels,
  ]);

  const ollamaStatusBadge =
    routing.default_provider === "ollama"
      ? t("setup.ollamaBadgeDefault")
      : routing.fallback_to_ollama_on_exhausted
        ? t("setup.ollamaBadgeFallback")
        : ollamaInspect?.installed
          ? t("setup.ollamaBadgeReady")
          : null;

  const usesAzure =
    routing.default_provider === "azure_openai" ||
    Object.values(routing.agent_overrides).some(
      (override) => override?.provider === "azure_openai",
    );
  const usesGithubModels =
    routing.default_provider === "github_models" ||
    Object.values(routing.agent_overrides).some(
      (override) => override?.provider === "github_models",
    );
  const usesOllama =
    routing.default_provider === "ollama" ||
    routing.fallback_to_ollama_on_exhausted ||
    Object.values(routing.agent_overrides).some(
      (override) => override?.provider === "ollama",
    );

  const TABS: ReadonlyArray<{
    id: SettingsTab;
    labelKey: TranslationKey;
    icon: typeof KeyRound;
  }> = [
    { id: "keys", labelKey: "settings.tab.keys", icon: KeyRound },
    { id: "routing", labelKey: "settings.tab.routing", icon: Sliders },
    { id: "health", labelKey: "settings.tab.health", icon: Activity },
    { id: "vault", labelKey: "settings.tab.vault", icon: ShieldCheck },
  ];

  const activeRouteLabel = routing.default_model
    ? `${getProviderLabel(routing.default_provider)} / ${routing.default_model}`
    : getProviderLabel(routing.default_provider);

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:py-8">
      {/* Compact Header + 3 Live Summary Pills */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[28px]">
            {t("settings.pageTitle")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("settings.pageSubtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("vault")}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-opacity duration-150 hover:opacity-90"
            style={
              vault.unlocked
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
            {vault.unlocked ? (
              <Unlock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Lock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>
              {t("settings.summaryVault", {
                state: initialLoading
                  ? t("common.checking")
                  : vault.unlocked
                    ? t("settings.unlocked")
                    : t("settings.locked"),
              })}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("routing")}
            className="inline-flex max-w-[260px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
          >
            <span className="truncate">
              {t("settings.summaryRoute", { route: activeRouteLabel })}
            </span>
          </button>

          <span className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
            {t("settings.summaryKeys", { count: keys.length })}
          </span>
        </div>
      </div>

      {/* Vault Locked Notice (Compact Actionable Callout) */}
      {!initialLoading && !vault.unlocked && activeTab !== "vault" && (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-xs font-medium"
          style={{
            backgroundColor: "var(--status-warning-soft)",
            borderColor: "var(--status-warning)",
            color: "var(--status-warning)",
          }}
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{t("settings.vaultLockedBanner")}</span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab("vault")}
            className="rounded-[var(--radius-sm)] border px-3 py-1 text-xs font-semibold transition-opacity hover:opacity-90"
            style={{
              borderColor: "var(--status-warning)",
              color: "var(--status-warning)",
            }}
          >
            {t("settings.vaultLockedAction")}
          </button>
        </div>
      )}

      {/* 4 Accessible Horizontal Tabs */}
      <div
        role="tablist"
        aria-label={t("settings.tabsAria")}
        className="mb-6 flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-3"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-[var(--radius-sm)] border px-3.5 py-2 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                active
                  ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]"
                  : "border-transparent bg-transparent text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{t(tab.labelKey)}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: API Keys & Providers */}
      {activeTab === "keys" && (
        <section
          aria-label={t("settings.section2Aria")}
          className="space-y-6"
        >
          {/* Provider Selector Tiles */}
          <div
            role="tablist"
            aria-label={t("settings.providersTabAria")}
            className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6"
          >
            {PROVIDERS.map((provider) => {
              const selected = activeProvider === provider.id;
              const count =
                provider.id === "ollama"
                  ? null
                  : keys.filter((k) => k.provider === provider.id).length;

              return (
                <button
                  key={provider.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => {
                    setActiveProvider(provider.id);
                    cancelEditKey();
                  }}
                  className={`flex flex-col items-start justify-between gap-2 rounded-[var(--radius-md)] border p-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                    selected
                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                  }`}
                >
                  <span className="text-xs font-semibold leading-snug">
                    {provider.label}
                  </span>
                  <div className="flex w-full items-center justify-between gap-1">
                    {provider.id === "ollama" ? (
                      ollamaStatusBadge ? (
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                          style={{
                            backgroundColor: "var(--status-success-soft)",
                            color: "var(--status-success)",
                          }}
                        >
                          {ollamaStatusBadge}
                        </span>
                      ) : (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          Offline
                        </span>
                      )
                    ) : (
                      <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--text-primary)]">
                        {count}
                      </span>
                    )}
                    {provider.freeTier && (
                      <span className="text-[10px] font-medium text-[var(--text-muted)]">
                        {t("setup.freeTierTag")}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {activeProvider === "ollama" ? (
            /* Local Ollama Panel */
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                  <div className="flex items-center gap-2.5">
                    <Server
                      className="h-5 w-5 text-[var(--accent-primary)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <div>
                      <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">
                        {ollamaInspect?.installed
                          ? t("setup.ollamaDetectedTitle")
                          : t("setup.ollamaNotDetectedTitle")}
                      </h2>
                      <p className="text-xs text-[var(--text-muted)]">
                        {t("settings.ollamaTestHelper")}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={ollamaInspectBusy}
                    onClick={() => void inspectOllama()}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)] disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${ollamaInspectBusy ? "animate-spin" : ""}`}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{t("setup.ollamaRedetectBtn")}</span>
                  </button>
                </div>

                <form onSubmit={handleTestOllama} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="ollama-base-url"
                        className="block text-xs font-semibold text-[var(--text-primary)]"
                      >
                        {t("settings.ollamaBaseUrl")}
                      </label>
                      <input
                        id="ollama-base-url"
                        type="url"
                        value={routing.ollama_base_url}
                        onChange={(e) =>
                          setRouting((prev) => ({
                            ...prev,
                            ollama_base_url: e.target.value,
                          }))
                        }
                        placeholder="http://host.docker.internal:11434"
                        className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="ollama-model-name"
                        className="block text-xs font-semibold text-[var(--text-primary)]"
                      >
                        {t("settings.ollamaModelToTest")}
                      </label>
                      <input
                        id="ollama-model-name"
                        type="text"
                        value={ollamaModelName}
                        onChange={(e) => setOllamaModelName(e.target.value)}
                        placeholder={t("settings.ollamaModelPlaceholder")}
                        className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="submit"
                      disabled={ollamaBusy}
                      className="rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                    >
                      {ollamaBusy
                        ? t("settings.testingOllama")
                        : t("settings.testOllamaBtn")}
                    </button>

                    {ollamaInspect && !ollamaInspect.installed && (
                      <button
                        type="button"
                        onClick={() => setOllamaInstallModalOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                      >
                        <Download
                          className="h-3.5 w-3.5"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span>
                          {t("setup.ollamaInstallCta", {
                            model: ollamaInspect.recommended_model,
                          })}
                        </span>
                      </button>
                    )}
                  </div>
                </form>

                {ollamaInspect?.installed && (
                  <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {t("settings.discoveredModels")}
                    </p>
                    {ollamaInspect.models.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)]">
                        {t("setup.ollamaNoModelsInstalled")}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {ollamaInspect.models.map((item) => (
                          <button
                            key={item.name}
                            type="button"
                            onClick={() => {
                              setOllamaModelName(item.name);
                              setRouting((prev) => ({
                                ...prev,
                                default_provider: "ollama",
                                default_model: item.name,
                              }));
                              notify({
                                variant: "info",
                                titleKey: "settings.selectedOllamaNotice",
                                params: { model: item.name },
                              });
                            }}
                            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1.5 font-mono text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-soft-text)]"
                          >
                            <span>{item.name}</span>
                            {item.size_gb > 0 && (
                              <span className="text-[10px] text-[var(--text-muted)]">
                                {item.size_gb.toFixed(1)} GB
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Hardware Recommendation Card */}
              <div className="space-y-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:col-span-5">
                <div className="flex items-center gap-2">
                  <Cpu
                    className="h-4 w-4 text-[var(--accent-primary)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                    {t("setup.ollamaHardwareTitle")}
                  </h3>
                </div>

                {ollamaInspect ? (
                  <div className="space-y-3 text-xs">
                    <p className="font-mono font-semibold tabular-nums text-[var(--text-muted)]">
                      {t("setup.ollamaHardwareSpecs", {
                        ram: ollamaInspect.ram_gb,
                        cores: ollamaInspect.cpu_cores,
                      })}
                    </p>

                    <div className="space-y-2.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-[var(--text-muted)]">
                            {t("setup.ollamaRecommendedLabel")}{" "}
                          </span>
                          <code className="font-mono font-semibold text-[var(--text-primary)]">
                            {ollamaInspect.recommended_model}
                          </code>
                        </div>
                        {ollamaInspect.installed &&
                          !isOllamaModelInstalled(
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
                              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                            >
                              <Download
                                className="h-3 w-3"
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                              <span>
                                {ollamaPullingModel ===
                                ollamaInspect.recommended_model
                                  ? t("setup.ollamaDownloadingModel", {
                                      model: ollamaInspect.recommended_model,
                                    })
                                  : t("setup.ollamaDownloadModelBtn", {
                                      model: ollamaInspect.recommended_model,
                                    })}
                              </span>
                            </button>
                          )}
                      </div>

                      {ollamaInspect.lightweight_model && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                          <div>
                            <span className="text-[var(--text-muted)]">
                              {t("setup.ollamaLighterLabel")}{" "}
                            </span>
                            <code className="font-mono font-semibold text-[var(--text-primary)]">
                              {ollamaInspect.lightweight_model}
                            </code>
                          </div>
                          {ollamaInspect.installed &&
                            !isOllamaModelInstalled(
                              ollamaInspect.models,
                              ollamaInspect.lightweight_model,
                            ) && (
                              <button
                                type="button"
                                disabled={ollamaPullingModel !== null}
                                onClick={() =>
                                  void handlePullOllamaModel(
                                    ollamaInspect.lightweight_model!,
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)] disabled:opacity-60"
                              >
                                <Download
                                  className="h-3 w-3"
                                  strokeWidth={2}
                                  aria-hidden="true"
                                />
                                <span>
                                  {ollamaPullingModel ===
                                  ollamaInspect.lightweight_model
                                    ? t("setup.ollamaDownloadingModel", {
                                        model: ollamaInspect.lightweight_model,
                                      })
                                    : t("setup.ollamaDownloadModelBtn", {
                                        model: ollamaInspect.lightweight_model,
                                      })}
                                </span>
                              </button>
                            )}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">
                    {t("setup.ollamaInspecting")}
                  </p>
                )}
              </div>
            </div>
          ) : (
            /* Cloud Provider Keys Panel */
            <div className="space-y-5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
              {/* Add Key Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                <div className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setKeyInputMode("single")}
                    className={`rounded-[5px] px-3 py-1.5 text-xs font-semibold transition-colors ${
                      keyInputMode === "single"
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {t("settings.singleKey")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setKeyInputMode("bulk")}
                    className={`rounded-[5px] px-3 py-1.5 text-xs font-semibold transition-colors ${
                      keyInputMode === "bulk"
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {t("settings.bulkPaste")}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeProviderFailedKeys.length > 0 && (
                    <button
                      type="button"
                      disabled={deleteFailedBusy || keysBusy}
                      onClick={() =>
                        void handleDeleteFailedKeys(activeProviderFailedKeys)
                      }
                      className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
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
                              count: activeProviderFailedKeys.length,
                            })}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={
                      !vault.unlocked ||
                      keysBusy ||
                      activeProviderKeys.filter((k) => k.enabled).length === 0
                    }
                    onClick={() =>
                      void runValidationModal(
                        activeProviderKeys.filter((k) => k.enabled),
                        activeProvider,
                      )
                    }
                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-soft-text)] hover:opacity-90 disabled:opacity-50"
                  >
                    {t("settings.testAll", {
                      count: activeProviderKeys.filter((k) => k.enabled).length,
                    })}
                  </button>

                  <button
                    type="button"
                    disabled={keysBusy}
                    onClick={() => void handleResetPool()}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)] disabled:opacity-50"
                  >
                    <RotateCcw
                      className="h-3.5 w-3.5"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{t("settings.resetKeyPool")}</span>
                  </button>
                </div>
              </div>

              {/* Single / Bulk Form (zero label / label_prefix) */}
              {keyInputMode === "single" ? (
                <form
                  onSubmit={handleAddSingleKey}
                  className="grid gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 sm:grid-cols-12"
                >
                  <div className="sm:col-span-7">
                    <label
                      htmlFor="key-secret"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {t("settings.apiKey")}
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="key-secret"
                        type={showSingleKey ? "text" : "password"}
                        value={singleApiKey}
                        onChange={(e) => setSingleApiKey(e.target.value)}
                        placeholder={t("settings.apiKeyPlaceholder", {
                          provider: getProviderLabel(activeProvider),
                        })}
                        disabled={!vault.unlocked || keysBusy}
                        className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pl-3 pr-9 font-mono text-xs text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSingleKey((prev) => !prev)}
                        aria-label={
                          showSingleKey
                            ? t("setup.hideApiKey")
                            : t("setup.showApiKey")
                        }
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        {showSingleKey ? (
                          <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
                        ) : (
                          <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="key-priority"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {t("settings.priority")}
                    </label>
                    <input
                      id="key-priority"
                      type="number"
                      min={1}
                      max={10000}
                      value={singlePriority}
                      onChange={(e) => setSinglePriority(e.target.value)}
                      disabled={!vault.unlocked || keysBusy}
                      className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
                    />
                  </div>
                  <div className="flex items-end sm:col-span-3">
                    <button
                      type="submit"
                      disabled={!vault.unlocked || keysBusy}
                      className="w-full rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                    >
                      {keysBusy ? t("common.saving") : t("settings.addKey")}
                    </button>
                  </div>
                </form>
              ) : (
                <form
                  onSubmit={handleBulkAddKeys}
                  className="space-y-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4"
                >
                  <div>
                    <label
                      htmlFor="bulk-keys"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {t("settings.bulkKeysLabel")}
                    </label>
                    <textarea
                      id="bulk-keys"
                      rows={4}
                      value={bulkKeysText}
                      onChange={(e) => setBulkKeysText(e.target.value)}
                      placeholder={"key-1\nkey-2\nkey-3"}
                      disabled={!vault.unlocked || keysBusy}
                      className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!vault.unlocked || keysBusy}
                    className="rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                  >
                    {keysBusy
                      ? t("common.saving")
                      : t("settings.addPastedKeys")}
                  </button>
                </form>
              )}

              {/* Saved Keys List */}
              {activeProviderKeys.length === 0 ? (
                <div className="rounded-[var(--radius-sm)] border border-dashed border-[var(--border-subtle)] px-4 py-8 text-center text-xs text-[var(--text-muted)]">
                  {t("settings.noKeysForProvider", {
                    provider: getProviderLabel(activeProvider),
                  })}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--border-subtle)]">
                  <table className="min-w-full divide-y divide-[var(--border-subtle)] text-left text-xs">
                    <thead className="bg-[var(--bg-surface-subtle)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      <tr>
                        <th className="px-4 py-2.5">
                          {t("settings.col.maskedKey")}
                        </th>
                        <th className="px-4 py-2.5">
                          {t("settings.col.priority")}
                        </th>
                        <th className="px-4 py-2.5">
                          {t("settings.col.health")}
                        </th>
                        <th className="px-4 py-2.5 text-right">
                          {t("settings.col.actions")}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-surface)]">
                      {activeProviderKeys.map((key) => {
                        const isEditing = editingKeyId === key.id;
                        const ts = key.model_health[0]?.updated_at
                          ? formatLocalTimestamp(key.model_health[0].updated_at)
                          : null;

                        return (
                          <tr
                            key={key.id}
                            className={key.enabled ? "" : "opacity-60"}
                          >
                            <td className="px-4 py-3 font-mono text-xs text-[var(--text-primary)]">
                              {isEditing ? (
                                <input
                                  type="password"
                                  aria-label={t("settings.replaceKeyAria")}
                                  value={editApiKey}
                                  onChange={(e) =>
                                    setEditApiKey(e.target.value)
                                  }
                                  placeholder={t(
                                    "settings.replaceKeyPlaceholder",
                                  )}
                                  disabled={!vault.unlocked || keysBusy}
                                  className="w-full min-w-[180px] rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1 font-sans text-xs text-[var(--text-primary)]"
                                />
                              ) : (
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold">
                                    {key.masked_key}
                                  </span>
                                  {!key.enabled && (
                                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2 py-0.5 font-sans text-[10px] font-medium text-[var(--text-muted)]">
                                      {t("common.disabled")}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 font-mono tabular-nums text-[var(--text-primary)]">
                              {isEditing ? (
                                <input
                                  type="number"
                                  min={1}
                                  max={10000}
                                  aria-label={t("settings.editPriorityAria")}
                                  value={editPriority}
                                  onChange={(e) =>
                                    setEditPriority(e.target.value)
                                  }
                                  disabled={keysBusy}
                                  className="w-20 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)]"
                                />
                              ) : (
                                `#${key.priority}`
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-col items-start gap-1">
                                {key.model_health.length > 0 ? (
                                  <>
                                    <HealthBadge
                                      modelName={key.model_health[0].model_name}
                                      status={key.model_health[0].status}
                                    />
                                    <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                                      {ts
                                        ? t("settings.checkedAt", { ts })
                                        : t("settings.checkedRecently")}
                                    </span>
                                  </>
                                ) : key.is_invalid ? (
                                  <HealthBadge status="INVALID_KEY" />
                                ) : (
                                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                                    {t("settings.untested")}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              {isEditing ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={keysBusy}
                                    onClick={() => void handleSaveEditKey(key)}
                                    className="rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                                  >
                                    {t("common.save")}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={keysBusy}
                                    onClick={cancelEditKey}
                                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)]"
                                  >
                                    {t("common.cancel")}
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={
                                      !vault.unlocked || testingKeyId === key.id
                                    }
                                    onClick={() => void handleTestKey(key)}
                                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-soft-text)] hover:opacity-90 disabled:opacity-50"
                                  >
                                    {testingKeyId === key.id
                                      ? t("settings.testing")
                                      : t("settings.test")}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={keysBusy}
                                    onClick={() => startEditKey(key)}
                                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)] disabled:opacity-50"
                                  >
                                    {t("common.edit")}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={keysBusy}
                                    onClick={() =>
                                      void handleToggleKeyEnabled(key)
                                    }
                                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)] disabled:opacity-50"
                                  >
                                    {key.enabled
                                      ? t("common.disable")
                                      : t("common.enable")}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={keysBusy}
                                    onClick={() => void handleDeleteKey(key)}
                                    className="rounded-[var(--radius-sm)] border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-50"
                                    style={{
                                      backgroundColor:
                                        "var(--status-danger-soft)",
                                      borderColor: "var(--status-danger)",
                                      color: "var(--status-danger)",
                                    }}
                                  >
                                    {t("common.delete")}
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: Model Routing */}
      {activeTab === "routing" && (
        <section
          aria-label={t("settings.section3Aria")}
          className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
        >
          <form onSubmit={handleSaveRouting} className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  {t("settings.section3Title")}
                </h2>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {t("settings.section3Desc")}
                </p>
              </div>
              <button
                type="submit"
                disabled={routingBusy}
                className="rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
              >
                {routingBusy ? t("common.saving") : t("settings.saveRouting")}
              </button>
            </div>

            {/* Consultation Priority Flow (Unified with /setup) */}
            {orderedProviders.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4">
                <p className="text-xs text-[var(--text-muted)]">
                  {t("settings.routingNoProviders")}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("keys")}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]"
                >
                  {t("settings.routingGoToKeys")}
                </button>
              </div>
            ) : (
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
                    disabled={routingBusy}
                    onClick={() => void saveRoutingConfig(true)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                  >
                    {routingBusy ? (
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
                      {routingBusy
                        ? t("setup.priorityApplying")
                        : t("setup.priorityApplyBtn")}
                    </span>
                  </button>
                </div>

                <ol className="space-y-2">
                  {orderedProviders.map((provId, index) => {
                    const isPrimary = index === 0;
                    const isOllamaFallback = provId === "ollama" && !isPrimary;
                    const roleLabel = isPrimary
                      ? t("setup.priorityPrimary")
                      : isOllamaFallback
                        ? t("setup.priorityFallback")
                        : t("setup.priorityNext");
                    const providerLabel = getProviderLabel(provId);
                    const models = getModelsForProvider(provId);
                    const selectedModel = getSelectedModelForProvider(provId);
                    const isCustomMode = Boolean(customModelProviders[provId]);
                    const isRefreshing =
                      provId === "ollama"
                        ? ollamaInspectBusy
                        : modelsLoadingProvider === provId;

                    return (
                      <li
                        key={provId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs"
                      >
                        {/* Position Badge + Provider Name + Role Pill */}
                        <div className="flex min-w-[180px] items-center gap-2.5">
                          <span
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums"
                            style={
                              isPrimary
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
                            {index + 1}
                          </span>
                          <span className="truncate font-semibold text-[var(--text-primary)]">
                            {providerLabel}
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

                        {/* Live Alphabetical Model Select + Refresh Icon + Up/Down Controls */}
                        <div className="flex min-w-[240px] flex-1 flex-wrap items-center justify-end gap-2">
                          <div className="flex min-w-[200px] flex-1 items-center gap-1.5 sm:max-w-xs">
                            {models.length > 0 && !isCustomMode ? (
                              <select
                                aria-label={t("settings.providerModelAria", {
                                  provider: providerLabel,
                                })}
                                value={
                                  models.includes(selectedModel)
                                    ? selectedModel
                                    : selectedModel || ""
                                }
                                onChange={(e) => {
                                  if (e.target.value === "__custom__") {
                                    setCustomModelProviders((prev) => ({
                                      ...prev,
                                      [provId]: true,
                                    }));
                                    return;
                                  }
                                  handleProviderModelChange(
                                    provId,
                                    e.target.value,
                                  );
                                }}
                                className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                              >
                                {!models.includes(selectedModel) &&
                                  selectedModel && (
                                    <option value={selectedModel}>
                                      {selectedModel}
                                    </option>
                                  )}
                                {models.map((model) => (
                                  <option key={model} value={model}>
                                    {model}
                                  </option>
                                ))}
                                <option value="__custom__">
                                  {t("setup.modelsCustomOption")}
                                </option>
                              </select>
                            ) : (
                              <div className="flex w-full items-center gap-1.5">
                                <input
                                  type="text"
                                  aria-label={t("settings.providerModelAria", {
                                    provider: providerLabel,
                                  })}
                                  value={selectedModel}
                                  onChange={(e) =>
                                    handleProviderModelChange(
                                      provId,
                                      e.target.value,
                                    )
                                  }
                                  placeholder={
                                    provId === "ollama"
                                      ? "qwen3:14b"
                                      : t("setup.modelsEmptyPlaceholder")
                                  }
                                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                                />
                                {models.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCustomModelProviders((prev) => ({
                                        ...prev,
                                        [provId]: false,
                                      }))
                                    }
                                    className="shrink-0 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline"
                                  >
                                    {t("setup.modelsUseDropdown")}
                                  </button>
                                )}
                              </div>
                            )}

                            <button
                              type="button"
                              disabled={isRefreshing}
                              aria-label={`${t("setup.modelsRefreshBtn")} (${providerLabel})`}
                              title={t("setup.modelsRefreshBtn")}
                              onClick={() => {
                                if (provId === "ollama") {
                                  void inspectOllama();
                                } else {
                                  void loadProviderModels(provId, true, true);
                                }
                              }}
                              className="shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-1.5 text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)] disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </button>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={index === 0 || routingBusy}
                              aria-label={t("setup.priorityMoveUpAria", {
                                provider: providerLabel,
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
                                index === orderedProviders.length - 1 ||
                                routingBusy
                              }
                              aria-label={t("setup.priorityMoveDownAria", {
                                provider: providerLabel,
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
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            {/* Conditional Provider Endpoints */}
            {(usesOllama || usesAzure || usesGithubModels) && (
              <div className="grid gap-4 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 sm:grid-cols-2">
                {usesOllama && (
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="routing-ollama-url"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {t("settings.ollamaBaseUrl")}
                    </label>
                    <input
                      id="routing-ollama-url"
                      type="url"
                      value={routing.ollama_base_url}
                      onChange={(e) =>
                        setRouting((prev) => ({
                          ...prev,
                          ollama_base_url: e.target.value,
                        }))
                      }
                      placeholder="http://host.docker.internal:11434"
                      className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
                    />
                  </div>
                )}

                {usesAzure && (
                  <>
                    <div>
                      <label
                        htmlFor="routing-azure-endpoint"
                        className="block text-xs font-semibold text-[var(--text-primary)]"
                      >
                        {t("settings.azureEndpoint")}
                      </label>
                      <input
                        id="routing-azure-endpoint"
                        type="url"
                        value={routing.azure_endpoint ?? ""}
                        onChange={(e) =>
                          setRouting((prev) => ({
                            ...prev,
                            azure_endpoint: e.target.value || null,
                          }))
                        }
                        placeholder="https://your-resource.openai.azure.com"
                        className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="routing-azure-version"
                        className="block text-xs font-semibold text-[var(--text-primary)]"
                      >
                        {t("settings.azureApiVersion")}
                      </label>
                      <input
                        id="routing-azure-version"
                        type="text"
                        value={routing.azure_api_version}
                        onChange={(e) =>
                          setRouting((prev) => ({
                            ...prev,
                            azure_api_version: e.target.value,
                          }))
                        }
                        placeholder="2024-10-21"
                        className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
                      />
                    </div>
                  </>
                )}

                {usesGithubModels && (
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="routing-github-url"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {t("settings.githubModelsUrl")}
                    </label>
                    <input
                      id="routing-github-url"
                      type="url"
                      value={routing.github_models_base_url}
                      onChange={(e) =>
                        setRouting((prev) => ({
                          ...prev,
                          github_models_base_url: e.target.value,
                        }))
                      }
                      placeholder="https://models.inference.ai.azure.com"
                      className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Expandable Per-Stage Model Overrides Disclosure Card */}
            <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <button
                type="button"
                aria-expanded={overridesExpanded}
                onClick={() => setOverridesExpanded((prev) => !prev)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-surface-subtle)]"
              >
                <div className="flex items-center gap-2.5">
                  {overridesExpanded ? (
                    <ChevronDown
                      className="h-4 w-4 text-[var(--text-muted)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  ) : (
                    <ChevronRight
                      className="h-4 w-4 text-[var(--text-muted)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {t("settings.perAgentOverrides")}
                      </span>
                      {customizedStageCount > 0 && (
                        <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-soft-text)]">
                          {t("settings.perStageCountBadge", {
                            count: customizedStageCount,
                          })}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {t("settings.perStageOverridesDesc")}
                    </p>
                  </div>
                </div>
              </button>

              {overridesExpanded && (
                <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                  {AGENTS.map((agent) => {
                    const override = routing.agent_overrides[agent.id];
                    const stageTitle = t(agent.titleKey);
                    const stageModels = override
                      ? override.provider === "ollama" &&
                        ollamaInspect?.models.length
                        ? ollamaInspect.models
                            .map((m) => m.name)
                            .sort((a, b) => a.localeCompare(b))
                        : (liveModelsByProvider[override.provider]?.models ?? [])
                      : [];

                    return (
                      <div
                        key={agent.id}
                        className="grid items-center gap-3 p-4 sm:grid-cols-12"
                      >
                        <div className="sm:col-span-4">
                          <div className="text-xs font-semibold text-[var(--text-primary)]">
                            {stageTitle}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                            {t(agent.roleKey)}
                          </div>
                        </div>
                        <div className="sm:col-span-4">
                          <select
                            aria-label={`${stageTitle} provider`}
                            value={override ? override.provider : "inherit"}
                            onChange={(e) =>
                              updateAgentOverride(agent.id, e.target.value)
                            }
                            className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
                          >
                            <option value="inherit">
                              {t("settings.inheritDefault", {
                                provider: getProviderLabel(
                                  routing.default_provider,
                                ),
                              })}
                            </option>
                            {PROVIDERS.map((provider) => (
                              <option key={provider.id} value={provider.id}>
                                {provider.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-4">
                          {override ? (
                            stageModels.length > 0 ? (
                              <select
                                aria-label={`${stageTitle} model`}
                                value={override.model}
                                onChange={(e) =>
                                  updateAgentModel(agent.id, e.target.value)
                                }
                                className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)]"
                              >
                                {!stageModels.includes(override.model) &&
                                  override.model && (
                                    <option value={override.model}>
                                      {override.model}
                                    </option>
                                  )}
                                {stageModels.map((model) => (
                                  <option key={model} value={model}>
                                    {model}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type="text"
                                aria-label={`${stageTitle} model`}
                                value={override.model}
                                onChange={(e) =>
                                  updateAgentModel(agent.id, e.target.value)
                                }
                                placeholder={t("setup.modelsEmptyPlaceholder")}
                                className="w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)]"
                              />
                            )
                          ) : (
                            <span className="block truncate px-2 font-mono text-xs text-[var(--text-muted)]">
                              {t("settings.usesModel", {
                                model:
                                  routing.default_model ||
                                  t("settings.defaultModelFallback"),
                              })}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </form>
        </section>
      )}

      {/* TAB 3: Key Health */}
      {activeTab === "health" && (
        <KeyHealthPanel
          refreshSignal={healthRefreshKey}
          onHealthChanged={() => void fetchAll()}
        />
      )}

      {/* TAB 4: Security Vault */}
      {activeTab === "vault" && (
        <section
          aria-label={t("settings.section1Aria")}
          className="max-w-3xl rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]">
                <ShieldCheck
                  className="h-5 w-5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </div>
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                  {t("settings.section1Title")}
                </h2>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {t("settings.section1Desc")}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)]">
                {t("settings.modeBadge", {
                  mode:
                    vault.mode === "auto_key"
                      ? t("settings.modeAutoKey")
                      : t("settings.modePassphrase"),
                })}
              </span>
              <span
                className="rounded-full px-2.5 py-1 text-xs font-semibold"
                style={
                  vault.unlocked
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
                {initialLoading
                  ? t("common.checking")
                  : vault.unlocked
                    ? t("settings.unlocked")
                    : t("settings.locked")}
              </span>
            </div>
          </div>

          <div className="mt-5 space-y-5">
            {vault.mode === "auto_key" && (
              <form onSubmit={handleEnablePassphrase} className="space-y-4">
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  {t("settings.autoKeyInfo")}
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="vault-new-passphrase"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {t("settings.newPassphrase")}
                    </label>
                    <input
                      id="vault-new-passphrase"
                      type="password"
                      minLength={8}
                      value={newPassphrase}
                      onChange={(e) => setNewPassphrase(e.target.value)}
                      placeholder={t("settings.enterPassphrase")}
                      className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="vault-confirm-passphrase"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {t("settings.confirmPassphrase")}
                    </label>
                    <input
                      id="vault-confirm-passphrase"
                      type="password"
                      minLength={8}
                      value={confirmPassphrase}
                      onChange={(e) => setConfirmPassphrase(e.target.value)}
                      placeholder={t("settings.repeatPassphrase")}
                      className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={vaultBusy}
                  className="rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                >
                  {vaultBusy
                    ? t("settings.enabling")
                    : t("settings.enablePassphrase")}
                </button>
              </form>
            )}

            {vault.mode === "passphrase" && vault.unlocked && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleLockVault()}
                    disabled={vaultBusy}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-4 py-2 text-xs font-semibold disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--status-warning-soft)",
                      borderColor: "var(--status-warning)",
                      color: "var(--status-warning)",
                    }}
                  >
                    <Lock className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>
                      {vaultBusy
                        ? t("settings.locking")
                        : t("settings.lockVault")}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAutoModeForm((prev) => !prev)}
                    className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                  >
                    {showAutoModeForm
                      ? t("common.cancel")
                      : t("settings.returnAutoMode")}
                  </button>
                </div>

                {showAutoModeForm && (
                  <form
                    onSubmit={handleReturnToAutoMode}
                    className="flex flex-wrap items-end gap-3 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4"
                  >
                    <div className="min-w-[220px] flex-1">
                      <label
                        htmlFor="vault-auto-passphrase"
                        className="block text-xs font-semibold text-[var(--text-primary)]"
                      >
                        {t("settings.currentPassphrase")}
                      </label>
                      <input
                        id="vault-auto-passphrase"
                        type="password"
                        value={autoModePassphrase}
                        onChange={(e) => setAutoModePassphrase(e.target.value)}
                        placeholder={t("settings.confirmCurrentPassphrase")}
                        className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={vaultBusy}
                      className="rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                    >
                      {vaultBusy
                        ? t("settings.switching")
                        : t("settings.switchToAutoKey")}
                    </button>
                  </form>
                )}
              </div>
            )}

            {vault.mode === "passphrase" && !vault.unlocked && (
              <form
                onSubmit={handleUnlockVault}
                className="flex flex-wrap items-end gap-3"
              >
                <div className="min-w-[240px] flex-1">
                  <label
                    htmlFor="vault-unlock-passphrase"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    {t("settings.vaultPassphrase")}
                  </label>
                  <input
                    id="vault-unlock-passphrase"
                    type="password"
                    value={unlockPassphrase}
                    onChange={(e) => setUnlockPassphrase(e.target.value)}
                    placeholder={t("settings.enterPassphraseUnlock")}
                    className="mt-1.5 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={vaultBusy}
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-on-accent)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
                >
                  <Unlock className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>
                    {vaultBusy
                      ? t("settings.unlocking")
                      : t("settings.unlockVault")}
                  </span>
                </button>
              </form>
            )}
          </div>
        </section>
      )}

      {/* Modals */}
      <KeyValidationModal
        state={validationModal}
        deleteFailedBusy={deleteFailedBusy}
        onStop={() => {
          cancelValidationRef.current = true;
        }}
        onDeleteFailed={() => {
          if (validationModal?.failedKeys.length) {
            void handleDeleteFailedKeys(validationModal.failedKeys);
          }
        }}
        onClose={() => setValidationModal(null)}
      />

      <OllamaInstallModal
        open={ollamaInstallModalOpen}
        recommendedModel={ollamaInspect?.recommended_model ?? "qwen3:8b"}
        onClose={() => setOllamaInstallModalOpen(false)}
        onRedetect={() => void inspectOllama()}
      />
    </main>
  );
}
