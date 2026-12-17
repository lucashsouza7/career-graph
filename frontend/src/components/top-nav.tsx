"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type Locale, type TranslationKey, useI18n } from "@/lib/i18n";

const PHOENIX_URL = process.env.NEXT_PUBLIC_PHOENIX_URL || "http://localhost:6006";

const NAV_ITEMS: ReadonlyArray<{ href: string; labelKey: TranslationKey }> = [
  { href: "/", labelKey: "nav.status" },
  { href: "/onboarding", labelKey: "nav.onboarding" },
  { href: "/jobs", labelKey: "nav.jobs" },
  { href: "/batches", labelKey: "nav.batches" },
  { href: "/tracker", labelKey: "nav.tracker" },
  { href: "/memory", labelKey: "nav.memory" },
  { href: "/settings", labelKey: "nav.settings" },
];

const LOCALE_OPTIONS: ReadonlyArray<{ value: Locale; label: string }> = [
  { value: "en", label: "EN" },
  { value: "pt-BR", label: "PT-BR" },
];

export function TopNav() {
  const pathname = usePathname();
  const { locale, setLocale, t } = useI18n();

  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
      <div className="flex flex-wrap items-center gap-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">CareerGraph</h1>
          <p className="mt-1 text-sm text-slate-400">{t("nav.subtitle")}</p>
        </div>

        <nav aria-label={t("nav.primaryAria")} className="flex flex-wrap items-center gap-1.5">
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
                {t(item.labelKey)}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div
          role="group"
          aria-label={t("nav.languageSwitcherAria")}
          className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 p-0.5"
        >
          {LOCALE_OPTIONS.map((option) => {
            const active = locale === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setLocale(option.value)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  active
                    ? "bg-sky-500/25 text-sky-100"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <a
          href={PHOENIX_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
        >
          {t("nav.openPhoenix")} &rarr;
        </a>
      </div>
    </header>
  );
}
