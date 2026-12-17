"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { KeyHealthPanel } from "@/components/key-health-panel";
import { TopNav } from "@/components/top-nav";
import { formatLocalTimestamp } from "@/lib/format";

type ProviderId =
  | "gemini"
  | "openai"
  | "anthropic"
  | "github_models"
  | "azure_openai"
  | "ollama";

type KeyHealthStatus =
  | "ACTIVE"
  | "COOLDOWN_RATE_LIMIT"
  | "EXHAUSTED_QUOTA"
  | "INVALID_KEY";

type AgentId = "agent_0" | "agent_1" | "agent_2" | "agent_3" | "agent_4";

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
  label: string;
  masked_key: string;
  priority: number;
  enabled: boolean;
  is_invalid: boolean;
  model_health: KeyModelHealth[];
}

interface KeyTestResult {
  ok: boolean;
  provider: string;
  model_name: string;
  status: KeyHealthStatus;
  message: string;
}

interface OllamaTestResult {
  ok: boolean;
  base_url: string;
  models: string[];
  tested_model: string | null;
  message: string;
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

interface FeedbackMessage {
  kind: "success" | "error";
  text: string;
}

const PROVIDERS: ReadonlyArray<{
  id: ProviderId;
  label: string;
  defaultModelHint: string;
}> = [
  { id: "gemini", label: "Gemini", defaultModelHint: "gemini-3.5-flash-lite" },
  { id: "openai", label: "OpenAI", defaultModelHint: "gpt-6-luna" },
  { id: "anthropic", label: "Claude", defaultModelHint: "claude-sonnet-5-5" },
  { id: "github_models", label: "GitHub Models", defaultModelHint: "gpt-5.4" },
  { id: "azure_openai", label: "Azure OpenAI", defaultModelHint: "gpt-5.4" },
  { id: "ollama", label: "Ollama", defaultModelHint: "qwen3:14b" },
];

const AGENTS: ReadonlyArray<{ id: AgentId; title: string; role: string }> = [
  { id: "agent_0", title: "Agent 0", role: "Knowledge Curator" },
  { id: "agent_1", title: "Agent 1", role: "Job Analyst" },
  { id: "agent_2", title: "Agent 2", role: "CV Writer" },
  { id: "agent_3", title: "Agent 3", role: "Recruiter" },
  { id: "agent_4", title: "Agent 4", role: "AI-First Auditor" },
];

const DEFAULT_ROUTING: RoutingConfig = {
  default_provider: "gemini",
  default_model: "gemini-3.5-flash-lite",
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

function getModelHint(provider: ProviderId): string {
  return PROVIDERS.find((item) => item.id === provider)?.defaultModelHint ?? "model-name";
}

function getProviderLabel(provider: ProviderId): string {
  return PROVIDERS.find((item) => item.id === provider)?.label ?? provider;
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

async function apiRequest<T>(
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
      error: "Could not reach the backend API. Make sure the backend container is running.",
    };
  }
}

function HealthBadge({
  status,
  modelName,
}: {
  status: KeyHealthStatus;
  modelName?: string;
}) {
  const styles: Record<KeyHealthStatus, string> = {
    ACTIVE: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    COOLDOWN_RATE_LIMIT: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    EXHAUSTED_QUOTA: "border-orange-500/40 bg-orange-500/15 text-orange-300",
    INVALID_KEY: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${styles[status]}`}
    >
      {modelName ? <span className="font-mono text-[11px]">{modelName}:</span> : null}
      <span>{status}</span>
    </span>
  );
}

function FeedbackBanner({ feedback }: { feedback: FeedbackMessage | null }) {
  if (!feedback) {
    return null;
  }

  const classes =
    feedback.kind === "success"
      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
      : "border-rose-500/30 bg-rose-500/10 text-rose-200";

  return (
    <div role="status" className={`rounded-lg border px-3.5 py-2.5 text-sm ${classes}`}>
      {feedback.text}
    </div>
  );
}

export function LlmSettings() {
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Vault state
  const [vault, setVault] = useState<VaultStatus>({ mode: "auto_key", unlocked: true });
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultFeedback, setVaultFeedback] = useState<FeedbackMessage | null>(null);
  const [newPassphrase, setNewPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [unlockPassphrase, setUnlockPassphrase] = useState("");
  const [autoModePassphrase, setAutoModePassphrase] = useState("");
  const [showAutoModeForm, setShowAutoModeForm] = useState(false);

  // Keys & Pool state
  const [activeProvider, setActiveProvider] = useState<ProviderId>("gemini");
  const [keys, setKeys] = useState<LlmApiKey[]>([]);
  const [keyInputMode, setKeyInputMode] = useState<"single" | "bulk">("single");
  const [singleLabel, setSingleLabel] = useState("");
  const [singleApiKey, setSingleApiKey] = useState("");
  const [singlePriority, setSinglePriority] = useState("1");
  const [bulkPrefix, setBulkPrefix] = useState("Batch Key");
  const [bulkKeysText, setBulkKeysText] = useState("");
  const [keysBusy, setKeysBusy] = useState(false);
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [editingKeyId, setEditingKeyId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editPriority, setEditPriority] = useState("1");
  const [editApiKey, setEditApiKey] = useState("");
  const [batchTestProgress, setBatchTestProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const cancelBatchTestRef = useRef(false);
  const [poolFeedback, setPoolFeedback] = useState<FeedbackMessage | null>(null);
  const [healthRefreshKey, setHealthRefreshKey] = useState(0);

  // Ollama test state
  const [ollamaModelName, setOllamaModelName] = useState("");
  const [ollamaBusy, setOllamaBusy] = useState(false);
  const [ollamaResult, setOllamaResult] = useState<OllamaTestResult | null>(null);

  // Routing state
  const [routing, setRouting] = useState<RoutingConfig>(DEFAULT_ROUTING);
  const [routingBusy, setRoutingBusy] = useState(false);
  const [routingFeedback, setRoutingFeedback] = useState<FeedbackMessage | null>(null);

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

  const fetchAll = useCallback(async () => {
    setInitialLoading(true);
    setLoadError(null);

    const [vaultRes, keysRes, routingRes] = await Promise.all([
      apiRequest<VaultStatus>("api/v1/vault/status"),
      apiRequest<{ keys: LlmApiKey[] }>("api/v1/llm/keys"),
      apiRequest<RoutingConfig>("api/v1/llm/routing"),
    ]);

    if (!vaultRes.ok) {
      setLoadError(vaultRes.error ?? "Failed to load vault status.");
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
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  // Vault handlers
  async function handleEnablePassphrase(event: FormEvent) {
    event.preventDefault();
    setVaultFeedback(null);

    if (newPassphrase.length < 8) {
      setVaultFeedback({
        kind: "error",
        text: "Passphrase must be at least 8 characters.",
      });
      return;
    }
    if (newPassphrase !== confirmPassphrase) {
      setVaultFeedback({
        kind: "error",
        text: "Passphrases do not match.",
      });
      return;
    }

    setVaultBusy(true);
    const res = await apiRequest<VaultStatus>("api/v1/vault/passphrase", {
      method: "POST",
      body: JSON.stringify({ passphrase: newPassphrase }),
    });
    setVaultBusy(false);

    if (!res.ok || !res.data) {
      setVaultFeedback({
        kind: "error",
        text: res.error ?? "Could not enable passphrase mode.",
      });
      return;
    }

    setVault(res.data);
    setNewPassphrase("");
    setConfirmPassphrase("");
    setVaultFeedback({
      kind: "success",
      text: "Passphrase mode enabled. All saved keys were re-encrypted.",
    });
  }

  async function handleLockVault() {
    setVaultFeedback(null);
    setVaultBusy(true);
    const res = await apiRequest<VaultStatus>("api/v1/vault/lock", {
      method: "POST",
    });
    setVaultBusy(false);

    if (!res.ok || !res.data) {
      setVaultFeedback({
        kind: "error",
        text: res.error ?? "Could not lock vault.",
      });
      return;
    }

    setVault(res.data);
    setShowAutoModeForm(false);
    setVaultFeedback({
      kind: "success",
      text: "Vault locked. Enter your passphrase to unlock it again.",
    });
  }

  async function handleUnlockVault(event: FormEvent) {
    event.preventDefault();
    setVaultFeedback(null);

    if (!unlockPassphrase) {
      setVaultFeedback({ kind: "error", text: "Enter your vault passphrase." });
      return;
    }

    setVaultBusy(true);
    const res = await apiRequest<VaultStatus>("api/v1/vault/unlock", {
      method: "POST",
      body: JSON.stringify({ passphrase: unlockPassphrase }),
    });
    setVaultBusy(false);

    if (!res.ok || !res.data) {
      setVaultFeedback({
        kind: "error",
        text: res.error ?? "Incorrect vault passphrase.",
      });
      return;
    }

    setVault(res.data);
    setUnlockPassphrase("");
    setVaultFeedback({ kind: "success", text: "Vault unlocked." });
    await refreshKeysAndHealth();
  }

  async function handleReturnToAutoMode(event: FormEvent) {
    event.preventDefault();
    setVaultFeedback(null);

    if (!autoModePassphrase) {
      setVaultFeedback({
        kind: "error",
        text: "Enter your current passphrase to switch back to Auto Key mode.",
      });
      return;
    }

    setVaultBusy(true);
    const res = await apiRequest<VaultStatus>("api/v1/vault/auto-mode", {
      method: "POST",
      body: JSON.stringify({ passphrase: autoModePassphrase }),
    });
    setVaultBusy(false);

    if (!res.ok || !res.data) {
      setVaultFeedback({
        kind: "error",
        text: res.error ?? "Could not switch to Auto Key mode.",
      });
      return;
    }

    setVault(res.data);
    setAutoModePassphrase("");
    setShowAutoModeForm(false);
    setVaultFeedback({
      kind: "success",
      text: "Returned to Auto Key mode. Keys were re-encrypted with the local master key.",
    });
  }

  // Key Pool handlers
  async function handleResetPool() {
    setPoolFeedback(null);
    setKeysBusy(true);
    const res = await apiRequest<{ reset_count: number }>("api/v1/llm/pool/reset", {
      method: "POST",
      body: JSON.stringify({ include_invalid: false }),
    });
    setKeysBusy(false);

    if (!res.ok || !res.data) {
      setPoolFeedback({
        kind: "error",
        text: res.error ?? "Could not reset key pool.",
      });
      return;
    }

    await refreshKeysAndHealth();
    setPoolFeedback({
      kind: "success",
      text:
        res.data.reset_count === 1
          ? "Reset 1 key health entry back to ACTIVE."
          : `Reset ${res.data.reset_count} key health entries back to ACTIVE.`,
    });
  }

  async function handleAddSingleKey(event: FormEvent) {
    event.preventDefault();
    setPoolFeedback(null);

    const trimmedKey = singleApiKey.trim();
    const trimmedLabel = singleLabel.trim();
    if (!trimmedLabel || !trimmedKey) {
      setPoolFeedback({
        kind: "error",
        text: "Enter both a label and an API key.",
      });
      return;
    }

    const parsedPriority = Number.parseInt(singlePriority, 10);
    const priority = Number.isNaN(parsedPriority) ? 100 : parsedPriority;

    setKeysBusy(true);
    const res = await apiRequest<LlmApiKey>("api/v1/llm/keys", {
      method: "POST",
      body: JSON.stringify({
        provider: activeProvider,
        label: trimmedLabel,
        api_key: trimmedKey,
        priority,
      }),
    });
    setKeysBusy(false);

    if (!res.ok) {
      setPoolFeedback({
        kind: "error",
        text: res.error ?? "Could not save API key.",
      });
      return;
    }

    setSingleLabel("");
    setSingleApiKey("");
    await refreshKeysAndHealth();
    setPoolFeedback({
      kind: "success",
      text: `Saved key "${trimmedLabel}" for ${getProviderLabel(activeProvider)}.`,
    });
  }

  async function handleBulkAddKeys(event: FormEvent) {
    event.preventDefault();
    setPoolFeedback(null);

    const parsedKeys = bulkKeysText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (parsedKeys.length === 0) {
      setPoolFeedback({
        kind: "error",
        text: "Paste at least one API key (one key per line).",
      });
      return;
    }

    setKeysBusy(true);
    const res = await apiRequest<{ created: LlmApiKey[]; count: number }>(
      "api/v1/llm/keys/bulk",
      {
        method: "POST",
        body: JSON.stringify({
          provider: activeProvider,
          label_prefix: bulkPrefix.trim() || "Batch Key",
          api_keys: parsedKeys,
        }),
      },
    );
    setKeysBusy(false);

    if (!res.ok || !res.data) {
      setPoolFeedback({
        kind: "error",
        text: res.error ?? "Could not save pasted keys.",
      });
      return;
    }

    setBulkKeysText("");
    await refreshKeysAndHealth();
    setPoolFeedback({
      kind: "success",
      text: `Saved ${res.data.count} key${res.data.count === 1 ? "" : "s"} for ${getProviderLabel(activeProvider)}.`,
    });
  }

  async function handleTestKey(key: LlmApiKey) {
    setPoolFeedback(null);
    setTestingKeyId(key.id);
    const res = await apiRequest<KeyTestResult>(`api/v1/llm/keys/${key.id}/test`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    setTestingKeyId(null);

    if (!res.ok || !res.data) {
      setPoolFeedback({
        kind: "error",
        text: res.error ?? `Test failed for "${key.label}".`,
      });
      return;
    }

    await refreshKeysAndHealth();
    setPoolFeedback({
      kind: res.data.ok ? "success" : "error",
      text: `${key.label} (${res.data.model_name}): ${res.data.message}`,
    });
  }

  async function handleToggleKeyEnabled(key: LlmApiKey) {
    setPoolFeedback(null);
    setKeysBusy(true);
    const res = await apiRequest<LlmApiKey>(`api/v1/llm/keys/${key.id}`, {
      method: "PATCH",
      body: JSON.stringify({ enabled: !key.enabled }),
    });
    setKeysBusy(false);

    if (!res.ok) {
      setPoolFeedback({
        kind: "error",
        text: res.error ?? `Could not update "${key.label}".`,
      });
      return;
    }

    await refreshKeysAndHealth();
  }

  async function handleDeleteKey(key: LlmApiKey) {
    setPoolFeedback(null);
    setKeysBusy(true);
    const res = await apiRequest<null>(`api/v1/llm/keys/${key.id}`, {
      method: "DELETE",
    });
    setKeysBusy(false);

    if (!res.ok) {
      setPoolFeedback({
        kind: "error",
        text: res.error ?? `Could not delete "${key.label}".`,
      });
      return;
    }

    await refreshKeysAndHealth();
    setPoolFeedback({
      kind: "success",
      text: `Deleted key "${key.label}".`,
    });
  }

  function startEditKey(key: LlmApiKey) {
    setPoolFeedback(null);
    setEditingKeyId(key.id);
    setEditLabel(key.label);
    setEditPriority(String(key.priority));
    setEditApiKey("");
  }

  function cancelEditKey() {
    setEditingKeyId(null);
    setEditLabel("");
    setEditPriority("1");
    setEditApiKey("");
  }

  async function handleSaveEditKey(key: LlmApiKey) {
    setPoolFeedback(null);
    const trimmedLabel = editLabel.trim();
    const parsedPriority = Number.parseInt(editPriority, 10);
    const trimmedSecret = editApiKey.trim();

    if (!trimmedLabel) {
      setPoolFeedback({ kind: "error", text: "Label cannot be empty." });
      return;
    }
    if (!Number.isFinite(parsedPriority) || parsedPriority < 1 || parsedPriority > 10000) {
      setPoolFeedback({
        kind: "error",
        text: "Priority must be a whole number between 1 and 10000.",
      });
      return;
    }

    const body: Record<string, unknown> = {
      label: trimmedLabel,
      priority: parsedPriority,
    };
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
      setPoolFeedback({
        kind: "error",
        text: res.error ?? `Could not update "${key.label}".`,
      });
      return;
    }

    cancelEditKey();
    await refreshKeysAndHealth();
    setPoolFeedback({
      kind: "success",
      text: trimmedSecret
        ? `Updated "${trimmedLabel}" and encrypted the replacement key.`
        : `Updated "${trimmedLabel}".`,
    });
  }

  async function handleTestAllKeys() {
    const targets = keys.filter(
      (item) => item.provider === activeProvider && item.enabled,
    );
    if (targets.length === 0) {
      return;
    }

    cancelBatchTestRef.current = false;
    setPoolFeedback(null);
    setBatchTestProgress({ current: 0, total: targets.length });

    let activeCount = 0;
    let failedCount = 0;
    let testedCount = 0;

    for (let index = 0; index < targets.length; index += 1) {
      if (cancelBatchTestRef.current) {
        break;
      }
      const key = targets[index];
      setTestingKeyId(key.id);
      setBatchTestProgress({ current: index + 1, total: targets.length });

      const modelName =
        routing.default_provider === key.provider
          ? routing.default_model
          : getModelHint(key.provider);

      const res = await apiRequest<KeyTestResult>(`api/v1/llm/keys/${key.id}/test`, {
        method: "POST",
        body: JSON.stringify({ model_name: modelName }),
      });

      testedCount += 1;
      if (res.ok && res.data?.ok) {
        activeCount += 1;
      } else {
        failedCount += 1;
      }

      await refreshKeysAndHealth();
    }

    setTestingKeyId(null);
    setBatchTestProgress(null);

    const stoppedLabel = cancelBatchTestRef.current ? " (stopped early)" : "";
    setPoolFeedback({
      kind: failedCount === 0 ? "success" : "error",
      text: `Tested ${testedCount} of ${targets.length} ${getProviderLabel(activeProvider)} keys${stoppedLabel}: ${activeCount} active, ${failedCount} failed.`,
    });
  }

  // Ollama handler
  async function handleTestOllama(event: FormEvent) {
    event.preventDefault();
    setOllamaBusy(true);
    setOllamaResult(null);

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
      setOllamaResult({
        ok: false,
        base_url: routing.ollama_base_url,
        models: [],
        tested_model: null,
        message: res.error ?? "Ollama connection test failed.",
      });
      return;
    }

    setOllamaResult(res.data);
    if (!ollamaModelName && res.data.tested_model) {
      setOllamaModelName(res.data.tested_model);
    }
  }

  // Routing handlers
  function updateAgentOverride(agentId: AgentId, providerValue: string) {
    setRouting((prev) => {
      if (providerValue === "inherit") {
        return {
          ...prev,
          agent_overrides: {
            ...prev.agent_overrides,
            [agentId]: null,
          },
        };
      }
      const nextProvider = providerValue as ProviderId;
      const existing = prev.agent_overrides[agentId];
      return {
        ...prev,
        agent_overrides: {
          ...prev.agent_overrides,
          [agentId]: {
            provider: nextProvider,
            model:
              existing && existing.provider === nextProvider
                ? existing.model
                : getModelHint(nextProvider),
          },
        },
      };
    });
  }

  function updateAgentModel(agentId: AgentId, model: string) {
    setRouting((prev) => {
      const existing = prev.agent_overrides[agentId];
      if (!existing) {
        return prev;
      }
      return {
        ...prev,
        agent_overrides: {
          ...prev.agent_overrides,
          [agentId]: {
            ...existing,
            model,
          },
        },
      };
    });
  }

  async function handleSaveRouting(event: FormEvent) {
    event.preventDefault();
    setRoutingFeedback(null);

    if (!routing.default_model.trim()) {
      setRoutingFeedback({
        kind: "error",
        text: "Enter a default model name before saving.",
      });
      return;
    }

    setRoutingBusy(true);
    const payload: RoutingConfig = {
      ...routing,
      default_model: routing.default_model.trim(),
      ollama_base_url: routing.ollama_base_url.trim(),
      azure_endpoint: routing.azure_endpoint?.trim() || null,
      azure_api_version: routing.azure_api_version.trim() || "2024-10-21",
      github_models_base_url:
        routing.github_models_base_url.trim() ||
        "https://models.inference.ai.azure.com",
      fallback_to_ollama_on_exhausted: Boolean(routing.fallback_to_ollama_on_exhausted),
      ollama_fallback_model: routing.ollama_fallback_model?.trim() || null,
    };

    const res = await apiRequest<RoutingConfig>("api/v1/llm/routing", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    setRoutingBusy(false);

    if (!res.ok || !res.data) {
      setRoutingFeedback({
        kind: "error",
        text: res.error ?? "Could not save routing configuration.",
      });
      return;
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
    setRoutingFeedback({
      kind: "success",
      text: "Routing settings saved.",
    });
  }

  const activeProviderKeys = keys.filter((item) => item.provider === activeProvider);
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

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-between px-6 py-12">
      <div className="space-y-8">
        <TopNav />

        <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-3 text-sm text-sky-100">
          API keys are encrypted locally with AES-256-GCM and stay on your machine.
        </div>

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            {loadError}
          </div>
        )}

        {!vault.unlocked && (
          <div
            role="alert"
            className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100"
          >
            The local vault is locked. Unlock it in Section 1 before adding, testing, or
            changing API keys.
          </div>
        )}

        <KeyHealthPanel
          refreshSignal={healthRefreshKey}
          onHealthChanged={() => void fetchAll()}
        />

        {/* Section 1: Local Vault Security */}
        <section
          aria-label="Local Vault Security"
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-medium text-white">1. Local Vault Security</h2>
              <p className="mt-1 text-xs text-slate-400">
                Choose between automatic local key management or an Argon2id passphrase.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-200">
                Mode: {vault.mode === "auto_key" ? "Auto Key" : "Passphrase"}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                  vault.unlocked
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-amber-500/40 bg-amber-500/15 text-amber-300"
                }`}
              >
                {initialLoading ? "Checking..." : vault.unlocked ? "Unlocked" : "Locked"}
              </span>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            <FeedbackBanner feedback={vaultFeedback} />

            {vault.mode === "auto_key" && (
              <form onSubmit={handleEnablePassphrase} className="space-y-3">
                <p className="text-sm text-slate-300">
                  Keys are currently encrypted with an auto-generated master key stored on
                  disk. Set a passphrase (minimum 8 characters) if you want to lock the
                  vault manually.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="vault-new-passphrase"
                      className="block text-xs font-medium text-slate-300"
                    >
                      New Passphrase (min 8 chars)
                    </label>
                    <input
                      id="vault-new-passphrase"
                      type="password"
                      minLength={8}
                      value={newPassphrase}
                      onChange={(e) => setNewPassphrase(e.target.value)}
                      placeholder="Enter passphrase"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="vault-confirm-passphrase"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Confirm Passphrase
                    </label>
                    <input
                      id="vault-confirm-passphrase"
                      type="password"
                      minLength={8}
                      value={confirmPassphrase}
                      onChange={(e) => setConfirmPassphrase(e.target.value)}
                      placeholder="Repeat passphrase"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={vaultBusy}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {vaultBusy ? "Enabling..." : "Enable Passphrase Mode"}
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
                    className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-sm font-medium text-amber-200 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {vaultBusy ? "Locking..." : "Lock Vault"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAutoModeForm((prev) => !prev)}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
                  >
                    {showAutoModeForm ? "Cancel" : "Return to Auto Key Mode"}
                  </button>
                </div>

                {showAutoModeForm && (
                  <form
                    onSubmit={handleReturnToAutoMode}
                    className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-4"
                  >
                    <div className="min-w-[220px] flex-1">
                      <label
                        htmlFor="vault-auto-passphrase"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Current Passphrase
                      </label>
                      <input
                        id="vault-auto-passphrase"
                        type="password"
                        value={autoModePassphrase}
                        onChange={(e) => setAutoModePassphrase(e.target.value)}
                        placeholder="Confirm current passphrase"
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={vaultBusy}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {vaultBusy ? "Switching..." : "Switch to Auto Key"}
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
                    className="block text-xs font-medium text-slate-300"
                  >
                    Vault Passphrase
                  </label>
                  <input
                    id="vault-unlock-passphrase"
                    type="password"
                    value={unlockPassphrase}
                    onChange={(e) => setUnlockPassphrase(e.target.value)}
                    placeholder="Enter passphrase to unlock"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={vaultBusy}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {vaultBusy ? "Unlocking..." : "Unlock Vault"}
                </button>
              </form>
            )}
          </div>
        </section>

        {/* Section 2: Provider API Keys & Pool Health */}
        <section
          aria-label="Provider API Keys and Pool Health"
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-medium text-white">
                2. Provider API Keys &amp; Pool Health
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Add one or more keys per provider for automatic failover, or connect to a
                local Ollama instance.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeProvider !== "ollama" &&
                (batchTestProgress ? (
                  <button
                    type="button"
                    onClick={() => {
                      cancelBatchTestRef.current = true;
                    }}
                    className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-sm font-medium text-amber-200 transition hover:bg-amber-500/25"
                  >
                    Stop ({batchTestProgress.current}/{batchTestProgress.total})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleTestAllKeys()}
                    disabled={
                      !vault.unlocked ||
                      keysBusy ||
                      testingKeyId !== null ||
                      keys.filter((item) => item.provider === activeProvider && item.enabled)
                        .length === 0
                    }
                    className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-sm font-medium text-sky-100 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Test All (
                    {
                      keys.filter((item) => item.provider === activeProvider && item.enabled)
                        .length
                    }
                    )
                  </button>
                ))}
              <button
                type="button"
                onClick={() => void handleResetPool()}
                disabled={keysBusy || batchTestProgress !== null}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Reset Key Pool
              </button>
            </div>
          </div>

          {/* Provider Tabs */}
          <div
            role="tablist"
            aria-label="LLM Providers"
            className="mt-4 flex flex-wrap gap-1.5 border-b border-slate-800 pb-3"
          >
            {PROVIDERS.map((provider) => {
              const isSelected = activeProvider === provider.id;
              const count =
                provider.id === "ollama"
                  ? null
                  : keys.filter((item) => item.provider === provider.id).length;

              return (
                <button
                  key={provider.id}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  onClick={() => {
                    setActiveProvider(provider.id);
                    setPoolFeedback(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                    isSelected
                      ? "border-sky-500/50 bg-sky-500/15 text-sky-100"
                      : "border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700 hover:text-white"
                  }`}
                >
                  <span>{provider.label}</span>
                  {count !== null && count > 0 && (
                    <span className="rounded-full bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-4 space-y-5">
            <FeedbackBanner feedback={poolFeedback} />

            {activeProvider === "ollama" ? (
              <div className="space-y-4">
                <form onSubmit={handleTestOllama} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="ollama-base-url"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Ollama Base URL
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
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="ollama-model-name"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Model to Test (optional)
                      </label>
                      <input
                        id="ollama-model-name"
                        type="text"
                        value={ollamaModelName}
                        onChange={(e) => setOllamaModelName(e.target.value)}
                        placeholder="Auto-detect first installed model (e.g. qwen2.5:7b)"
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="submit"
                      disabled={ollamaBusy}
                      className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {ollamaBusy ? "Testing Ollama..." : "Test Ollama Connection"}
                    </button>
                    <span className="text-xs text-slate-400">
                      Checks installed models via <code>/api/tags</code> and runs a short
                      live prompt.
                    </span>
                  </div>
                </form>

                {ollamaResult && (
                  <div
                    role="status"
                    className={`space-y-3 rounded-lg border p-4 text-sm ${
                      ollamaResult.ok
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
                        : "border-rose-500/30 bg-rose-500/10 text-rose-100"
                    }`}
                  >
                    <p className="font-medium">{ollamaResult.message}</p>
                    {ollamaResult.tested_model && (
                      <p className="text-xs opacity-90">
                        Verified model:{" "}
                        <code className="rounded bg-slate-950/70 px-1.5 py-0.5">
                          {ollamaResult.tested_model}
                        </code>
                      </p>
                    )}
                    {ollamaResult.models.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs text-slate-300">
                          Discovered models (click to select as default):
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {ollamaResult.models.map((model) => (
                            <button
                              key={model}
                              type="button"
                              onClick={() => {
                                setOllamaModelName(model);
                                setRouting((prev) => ({
                                  ...prev,
                                  default_provider: "ollama",
                                  default_model: model,
                                }));
                                setRoutingFeedback({
                                  kind: "success",
                                  text: `Selected Ollama (${model}) in Model Routing below. Click Save Routing to apply.`,
                                });
                              }}
                              className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-200 transition hover:border-sky-500 hover:text-white"
                            >
                              {model}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* Single / Bulk Toggle */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setKeyInputMode("single")}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      keyInputMode === "single"
                        ? "border-slate-600 bg-slate-800 text-white"
                        : "border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Single Key
                  </button>
                  <button
                    type="button"
                    onClick={() => setKeyInputMode("bulk")}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      keyInputMode === "bulk"
                        ? "border-slate-600 bg-slate-800 text-white"
                        : "border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Bulk Paste
                  </button>
                </div>

                {keyInputMode === "single" ? (
                  <form
                    onSubmit={handleAddSingleKey}
                    className="grid gap-3 rounded-lg border border-slate-800 bg-slate-950/50 p-4 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-3">
                      <label
                        htmlFor="key-label"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Label
                      </label>
                      <input
                        id="key-label"
                        type="text"
                        value={singleLabel}
                        onChange={(e) => setSingleLabel(e.target.value)}
                        placeholder="Personal 1"
                        disabled={!vault.unlocked || keysBusy}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-50"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label
                        htmlFor="key-secret"
                        className="block text-xs font-medium text-slate-300"
                      >
                        API Key
                      </label>
                      <input
                        id="key-secret"
                        type="password"
                        value={singleApiKey}
                        onChange={(e) => setSingleApiKey(e.target.value)}
                        placeholder={`Paste ${getProviderLabel(activeProvider)} API key`}
                        disabled={!vault.unlocked || keysBusy}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-50"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="key-priority"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Priority
                      </label>
                      <input
                        id="key-priority"
                        type="number"
                        min={1}
                        max={1000}
                        value={singlePriority}
                        onChange={(e) => setSinglePriority(e.target.value)}
                        disabled={!vault.unlocked || keysBusy}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none disabled:opacity-50"
                      />
                    </div>
                    <div className="flex items-end sm:col-span-2">
                      <button
                        type="submit"
                        disabled={!vault.unlocked || keysBusy}
                        className="w-full rounded-lg border border-sky-500/40 bg-sky-500/20 px-3 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Add Key
                      </button>
                    </div>
                  </form>
                ) : (
                  <form
                    onSubmit={handleBulkAddKeys}
                    className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/50 p-4"
                  >
                    <div className="max-w-xs">
                      <label
                        htmlFor="bulk-prefix"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Label Prefix
                      </label>
                      <input
                        id="bulk-prefix"
                        type="text"
                        value={bulkPrefix}
                        onChange={(e) => setBulkPrefix(e.target.value)}
                        placeholder="Batch Key"
                        disabled={!vault.unlocked || keysBusy}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="bulk-keys"
                        className="block text-xs font-medium text-slate-300"
                      >
                        API Keys (one key per line)
                      </label>
                      <textarea
                        id="bulk-keys"
                        rows={4}
                        value={bulkKeysText}
                        onChange={(e) => setBulkKeysText(e.target.value)}
                        placeholder={"key-1\nkey-2\nkey-3"}
                        disabled={!vault.unlocked || keysBusy}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-50"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!vault.unlocked || keysBusy}
                      className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {keysBusy ? "Saving..." : "Add Pasted Keys"}
                    </button>
                  </form>
                )}

                {/* Saved Keys Table */}
                {activeProviderKeys.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-800 px-4 py-6 text-center text-sm text-slate-400">
                    No API keys saved for {getProviderLabel(activeProvider)} yet. Add a
                    key above to use this provider.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-800">
                    <table className="min-w-full divide-y divide-slate-800 text-left text-sm">
                      <thead className="bg-slate-950/70 text-xs uppercase text-slate-400">
                        <tr>
                          <th className="px-4 py-3 font-medium">Label</th>
                          <th className="px-4 py-3 font-medium">Masked Key</th>
                          <th className="px-4 py-3 font-medium">Priority</th>
                          <th className="px-4 py-3 font-medium">Health</th>
                          <th className="px-4 py-3 text-right font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {activeProviderKeys.map((key) => {
                          const isEditing = editingKeyId === key.id;
                          return (
                            <tr
                              key={key.id}
                              className={key.enabled ? "" : "bg-slate-950/40 opacity-65"}
                            >
                              <td className="px-4 py-3 font-medium text-slate-100">
                                {isEditing ? (
                                  <input
                                    type="text"
                                    aria-label="Edit key label"
                                    value={editLabel}
                                    onChange={(e) => setEditLabel(e.target.value)}
                                    disabled={keysBusy}
                                    className="w-full min-w-[120px] rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                                  />
                                ) : (
                                  <>
                                    <div>{key.label}</div>
                                    {!key.enabled && (
                                      <span className="text-[11px] text-slate-400">
                                        Disabled
                                      </span>
                                    )}
                                  </>
                                )}
                              </td>
                              <td className="px-4 py-3 font-mono text-xs text-slate-300">
                                {isEditing ? (
                                  <input
                                    type="password"
                                    aria-label="Replace API key (optional)"
                                    value={editApiKey}
                                    onChange={(e) => setEditApiKey(e.target.value)}
                                    placeholder="New key (leave blank to keep)"
                                    disabled={!vault.unlocked || keysBusy}
                                    className="w-full min-w-[180px] rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 font-sans text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-50"
                                  />
                                ) : (
                                  key.masked_key
                                )}
                              </td>
                              <td className="px-4 py-3 text-slate-300">
                                {isEditing ? (
                                  <input
                                    type="number"
                                    min={1}
                                    max={10000}
                                    aria-label="Edit key priority"
                                    value={editPriority}
                                    onChange={(e) => setEditPriority(e.target.value)}
                                    disabled={keysBusy}
                                    className="w-20 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                                  />
                                ) : (
                                  key.priority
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
                                      <span className="text-[11px] text-slate-400">
                                        {formatLocalTimestamp(key.model_health[0].updated_at)
                                          ? `Checked ${formatLocalTimestamp(key.model_health[0].updated_at)}`
                                          : "Checked recently"}
                                      </span>
                                    </>
                                  ) : key.is_invalid ? (
                                    <HealthBadge status="INVALID_KEY" />
                                  ) : (
                                    <span className="rounded-full border border-slate-700 bg-slate-800/60 px-2 py-0.5 text-xs text-slate-400">
                                      Untested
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
                                      className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      disabled={keysBusy}
                                      onClick={cancelEditKey}
                                      className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-800"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={!vault.unlocked || testingKeyId === key.id}
                                      onClick={() => void handleTestKey(key)}
                                      className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      {testingKeyId === key.id ? "Testing..." : "Test"}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={keysBusy || batchTestProgress !== null}
                                      onClick={() => startEditKey(key)}
                                      className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      disabled={keysBusy}
                                      onClick={() => void handleToggleKeyEnabled(key)}
                                      className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
                                    >
                                      {key.enabled ? "Disable" : "Enable"}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={keysBusy}
                                      onClick={() => void handleDeleteKey(key)}
                                      className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                                    >
                                      Delete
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
              </>
            )}
          </div>
        </section>

        {/* Section 3: Model Routing */}
        <section
          aria-label="Model Routing"
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
        >
          <form onSubmit={handleSaveRouting} className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-lg font-medium text-white">
                  3. Model Routing (Default + Agents 0&ndash;4)
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Set one default model for all agents, or override individual agents with
                  a different provider and model.
                </p>
              </div>
              <button
                type="submit"
                disabled={routingBusy}
                className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {routingBusy ? "Saving..." : "Save Routing"}
              </button>
            </div>

            <FeedbackBanner feedback={routingFeedback} />

            {/* Default Provider & Model */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="default-provider"
                  className="block text-xs font-medium text-slate-300"
                >
                  Default Provider
                </label>
                <select
                  id="default-provider"
                  value={routing.default_provider}
                  onChange={(e) => {
                    const nextProvider = e.target.value as ProviderId;
                    setRouting((prev) => ({
                      ...prev,
                      default_provider: nextProvider,
                      default_model: getModelHint(nextProvider),
                    }));
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                >
                  {PROVIDERS.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="default-model"
                  className="block text-xs font-medium text-slate-300"
                >
                  Default Model
                </label>
                <input
                  id="default-model"
                  type="text"
                  value={routing.default_model}
                  onChange={(e) =>
                    setRouting((prev) => ({ ...prev, default_model: e.target.value }))
                  }
                  placeholder={getModelHint(routing.default_provider)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Automatic Local Ollama Fallback */}
            <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/50 p-4">
              <div>
                <h3 className="text-sm font-medium text-slate-200">
                  Automatic Local Ollama Fallback
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Keep workflows running locally if every configured cloud API key fails
                  or hits quota limits.
                </p>
              </div>

              <label
                htmlFor="fallback-ollama-toggle"
                className="flex cursor-pointer items-start gap-2.5 text-sm text-slate-200"
              >
                <input
                  id="fallback-ollama-toggle"
                  type="checkbox"
                  checked={routing.fallback_to_ollama_on_exhausted}
                  onChange={(e) =>
                    setRouting((prev) => ({
                      ...prev,
                      fallback_to_ollama_on_exhausted: e.target.checked,
                    }))
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 text-sky-500 focus:ring-sky-500"
                />
                <span>
                  Fall back to local Ollama when all cloud keys fail or hit quota limits
                </span>
              </label>

              <div className="max-w-md">
                <label
                  htmlFor="ollama-fallback-model"
                  className="block text-xs font-medium text-slate-300"
                >
                  Fallback Ollama Model (optional)
                </label>
                <input
                  id="ollama-fallback-model"
                  type="text"
                  maxLength={128}
                  list="ollama-fallback-models"
                  value={routing.ollama_fallback_model ?? ""}
                  onChange={(e) =>
                    setRouting((prev) => ({
                      ...prev,
                      ollama_fallback_model: e.target.value || null,
                    }))
                  }
                  placeholder="qwen3:14b"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
                {ollamaResult && ollamaResult.models.length > 0 && (
                  <datalist id="ollama-fallback-models">
                    {ollamaResult.models.map((model) => (
                      <option key={model} value={model} />
                    ))}
                  </datalist>
                )}
                <p className="mt-1 text-xs text-slate-400">
                  Leave blank to use <code className="text-slate-300">qwen3:14b</code>{" "}
                  when fallback triggers.
                </p>
              </div>
            </div>

            {/* Provider-specific endpoints */}
            {(usesOllama || usesAzure || usesGithubModels) && (
              <div className="grid gap-4 rounded-lg border border-slate-800 bg-slate-950/50 p-4 sm:grid-cols-2">
                {usesOllama && (
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="routing-ollama-url"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Ollama Base URL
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
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                )}

                {usesAzure && (
                  <>
                    <div>
                      <label
                        htmlFor="routing-azure-endpoint"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Azure OpenAI Endpoint (HTTPS)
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
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="routing-azure-version"
                        className="block text-xs font-medium text-slate-300"
                      >
                        Azure API Version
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
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  </>
                )}

                {usesGithubModels && (
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="routing-github-url"
                      className="block text-xs font-medium text-slate-300"
                    >
                      GitHub Models Base URL (HTTPS)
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
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Agent Overrides */}
            <div className="space-y-3">
              <h3 className="text-sm font-medium text-slate-200">
                Per-Agent Overrides (Optional)
              </h3>
              <div className="divide-y divide-slate-800 rounded-lg border border-slate-800">
                {AGENTS.map((agent) => {
                  const override = routing.agent_overrides[agent.id];
                  return (
                    <div
                      key={agent.id}
                      className="grid items-center gap-3 p-3.5 sm:grid-cols-12"
                    >
                      <div className="sm:col-span-4">
                        <div className="text-sm font-medium text-slate-100">
                          {agent.title}
                        </div>
                        <div className="text-xs text-slate-400">{agent.role}</div>
                      </div>
                      <div className="sm:col-span-4">
                        <select
                          aria-label={`${agent.title} provider`}
                          value={override ? override.provider : "inherit"}
                          onChange={(e) =>
                            updateAgentOverride(agent.id, e.target.value)
                          }
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                        >
                          <option value="inherit">
                            Inherit Default ({getProviderLabel(routing.default_provider)})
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
                          <input
                            type="text"
                            aria-label={`${agent.title} model`}
                            value={override.model}
                            onChange={(e) => updateAgentModel(agent.id, e.target.value)}
                            placeholder={getModelHint(override.provider)}
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                          />
                        ) : (
                          <span className="block truncate px-2 text-xs text-slate-400">
                            Uses {routing.default_model || "default model"}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </form>
        </section>
      </div>

      <footer className="mt-10 border-t border-slate-800/80 pt-5 text-xs text-slate-500">
        Local-first privacy: resumes, RAG memory, and API keys stay on your machine.
      </footer>
    </main>
  );
}
