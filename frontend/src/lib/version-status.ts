export type VersionCheckStatus =
  | "up_to_date"
  | "update_available"
  | "offline"
  | "disabled"
  | "rate_limited";

export interface VersionCheckPayload {
  status: VersionCheckStatus;
  current_version: string;
  current_commit: string;
  latest_version: string | null;
  latest_commit: string | null;
  update_available: boolean;
  release_url: string | null;
  update_command: string;
  checked_at: string | null;
  enabled: boolean;
  extension_latest_version?: string;
}

export type AppEnvironment = "production" | "development";

export interface CheckStatus {
  status: "ok" | "error" | "offline";
  version?: string;
  detail?: string;
  url?: string;
  total_events?: number;
}

export interface HealthPayload {
  status: "ok" | "degraded" | "unavailable";
  service: string;
  version: string;
  environment?: AppEnvironment;
  timestamp: string;
  correlation_id: string;
  checks: {
    database: CheckStatus;
    pgvector: CheckStatus;
    telemetry?: CheckStatus;
  };
}

export async function fetchVersionStatus(
  refresh = false,
): Promise<VersionCheckPayload | null> {
  const url = refresh
    ? "/api/backend/api/v1/health/version?refresh=true"
    : "/api/backend/api/v1/health/version";
  try {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as VersionCheckPayload;
  } catch {
    return null;
  }
}

export async function fetchSystemHealth(): Promise<HealthPayload | null> {
  try {
    const response = await fetch("/api/health", { cache: "no-store" });
    return (await response.json()) as HealthPayload;
  } catch {
    return null;
  }
}
