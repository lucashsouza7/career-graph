"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PHOENIX_URL = process.env.NEXT_PUBLIC_PHOENIX_URL || "http://localhost:6006";

const NAV_ITEMS = [
  { href: "/", label: "System Status" },
  { href: "/onboarding", label: "Onboarding" },
  { href: "/jobs", label: "Jobs" },
  { href: "/batches", label: "Batch Queue" },
  { href: "/memory", label: "RAG Memory" },
  { href: "/settings", label: "LLM & Vault" },
] as const;

export function TopNav() {
  const pathname = usePathname();

  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
      <div className="flex flex-wrap items-center gap-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">CareerGraph</h1>
          <p className="mt-1 text-sm text-slate-400">
            Local-first multi-agent resume engine
          </p>
        </div>

        <nav aria-label="Primary" className="flex flex-wrap items-center gap-1.5">
          {NAV_ITEMS.map((item) => {
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
                  isActive
                    ? "border-slate-600 bg-slate-800 text-white"
                    : "border-transparent text-slate-300 hover:border-slate-800 hover:bg-slate-900 hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>

      <a
        href={PHOENIX_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
      >
        Open Phoenix Traces &rarr;
      </a>
    </header>
  );
}
