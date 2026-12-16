"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { TopNav } from "@/components/top-nav";
import { formatLocalTimestamp } from "@/lib/format";

interface CheckStatus {
  status: "ok" | "error";
  version?: string;
  detail?: string;
}

interface HealthPayload {
  status: "ok" | "degraded" | "unavailable";
  service: string;
  version: string;
  timestamp: string;
  correlation_id: string;
  checks: {
    database: CheckStatus;
    pgvector: CheckStatus;
  };
}

const PHOENIX_URL = process.env.NEXT_PUBLIC_PHOENIX_URL || "http://localhost:6006";

function StatusBadge({ status }: { status: "ok" | "degraded" | "unavailable" | "error" | "loading" }) {
  const styles: Record<string, string> = {
    ok: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    degraded: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    unavailable: "bg-rose-500/15 text-rose-300 border-rose-500/40",
    error: "bg-rose-500/15 text-rose-300 border-rose-500/40",
    loading: "bg-slate-700/40 text-slate-300 border-slate-600",
  };

  const labels: Record<string, string> = {
    ok: "OK",
    degraded: "Degraded",
    unavailable: "Unavailable",
    error: "Error",
    loading: "Checking...",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}

export function StatusDashboard() {
  const [data, setData] = useState<HealthPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchHealth = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/health", { cache: "no-store" });
      const payload = (await response.json()) as HealthPayload;
      setData(payload);
    } catch {
      setData({
        status: "unavailable",
        service: "backend",
        version: "unknown",
        timestamp: new Date().toISOString(),
        correlation_id: "unavailable",
        checks: {
          database: { status: "error", detail: "Could not reach /api/health" },
          pgvector: { status: "error", detail: "Could not reach /api/health" },
        },
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchHealth();
  }, [fetchHealth]);

  const overallStatus = loading ? "loading" : (data?.status ?? "unavailable");
  const backendStatus = loading
    ? "loading"
    : data?.status === "unavailable"
      ? "error"
      : "ok";
  const dbStatus = loading ? "loading" : (data?.checks.database.status ?? "error");
  const pgvectorStatus = loading ? "loading" : (data?.checks.pgvector.status ?? "error");

  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-between px-6 py-12">
      <div className="space-y-8">
        <TopNav />

        <section
          aria-label="System Status"
          className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-medium text-white">System Status</h2>
              <StatusBadge status={overallStatus} />
            </div>
            <button
              type="button"
              onClick={() => void fetchHealth()}
              disabled={loading}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-100 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
          </div>

          <dl className="divide-y divide-slate-800/80">
            <div className="flex items-center justify-between py-3.5">
              <div>
                <dt className="text-sm font-medium text-slate-200">Backend API (FastAPI)</dt>
                <dd className="text-xs text-slate-400">
                  {data?.version && data.version !== "unknown"
                    ? `Version ${data.version}`
                    : "Waiting for API response"}
                </dd>
              </div>
              <StatusBadge status={backendStatus} />
            </div>

            <div className="flex items-center justify-between py-3.5">
              <div>
                <dt className="text-sm font-medium text-slate-200">PostgreSQL 16</dt>
                <dd className="text-xs text-slate-400">
                  {data?.checks.database.detail || "Relational store, RAG vectors, and checkpoints"}
                </dd>
              </div>
              <StatusBadge status={dbStatus} />
            </div>

            <div className="flex items-center justify-between py-3.5">
              <div>
                <dt className="text-sm font-medium text-slate-200">pgvector Extension</dt>
                <dd className="text-xs text-slate-400">
                  {data?.checks.pgvector.version
                    ? `Installed (v${data.checks.pgvector.version})`
                    : data?.checks.pgvector.detail || "Vector similarity search extension"}
                </dd>
              </div>
              <StatusBadge status={pgvectorStatus} />
            </div>

            <div className="flex items-center justify-between py-3.5">
              <div>
                <dt className="text-sm font-medium text-slate-200">
                  Observability (Arize Phoenix)
                </dt>
                <dd className="text-xs text-slate-400">
                  OpenTelemetry traces on port 6006
                </dd>
              </div>
              <a
                href={PHOENIX_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-medium text-sky-400 hover:text-sky-300"
              >
                {PHOENIX_URL}
              </a>
            </div>
          </dl>

          {overallStatus === "unavailable" && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5 text-sm text-rose-200"
            >
              Backend API is not responding. Inspect container logs with{" "}
              <code className="rounded bg-slate-950 px-1.5 py-0.5 text-xs text-rose-100">
                docker compose logs -f backend
              </code>{" "}
              and click Refresh.
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-4 text-xs text-slate-400">
            <span>
              Correlation ID:{" "}
              <code className="text-slate-300">{data?.correlation_id ?? "—"}</code>
            </span>
            <span>
              Last checked:{" "}
              <code className="text-slate-300">
                {formatLocalTimestamp(data?.timestamp) ?? "—"}
              </code>
            </span>
          </div>
        </section>

        <section
          aria-label="Career Onboarding"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-sm"
        >
          <div className="max-w-xl space-y-1">
            <h2 className="text-base font-medium text-white">Career Onboarding</h2>
            <p className="text-sm text-slate-400">
              Upload your base CV, answer Agent 0&apos;s follow-up questions, and resolve
              conflicting facts to build your local RAG memory.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/onboarding"
              className="rounded-lg border border-sky-500/40 bg-sky-500/20 px-4 py-2 text-sm font-medium text-sky-100 transition hover:bg-sky-500/30"
            >
              Open Onboarding Wizard &rarr;
            </Link>
            <Link
              href="/settings"
              className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:bg-slate-700"
            >
              LLM &amp; Vault
            </Link>
          </div>
        </section>
      </div>

      <footer className="mt-10 border-t border-slate-800/80 pt-5 text-xs text-slate-500">
        Local-first privacy: resumes, RAG memory, and API keys stay on your machine.
      </footer>
    </main>
  );
}
