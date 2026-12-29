"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { type TranslationKey, useI18n } from "@/lib/i18n";

type BrowserGuideId = "chrome" | "edge" | "brave" | "arc";

const BROWSER_GUIDES: ReadonlyArray<{
  id: BrowserGuideId;
  labelKey: TranslationKey;
  extensionsUrl: string;
}> = [
  {
    id: "chrome",
    labelKey: "setup.step5BrowserChrome",
    extensionsUrl: "chrome://extensions",
  },
  {
    id: "edge",
    labelKey: "setup.step5BrowserEdge",
    extensionsUrl: "edge://extensions",
  },
  {
    id: "brave",
    labelKey: "setup.step5BrowserBrave",
    extensionsUrl: "brave://extensions",
  },
  {
    id: "arc",
    labelKey: "setup.step5BrowserArc",
    extensionsUrl: "arc://extensions",
  },
];

export function ExtensionInstallGuide() {
  const { t } = useI18n();
  const [selectedBrowser, setSelectedBrowser] =
    useState<BrowserGuideId>("chrome");
  const [copiedBrowserUrl, setCopiedBrowserUrl] = useState(false);

  const activeBrowserGuide =
    BROWSER_GUIDES.find((item) => item.id === selectedBrowser) ??
    BROWSER_GUIDES[0];

  async function handleCopyBrowserUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedBrowserUrl(true);
      window.setTimeout(() => setCopiedBrowserUrl(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  }

  return (
    <div className="space-y-4 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          {t("setup.step5GuideTitle")}
        </h3>
      </div>

      {/* Browser Selector Tabs */}
      <div
        role="tablist"
        aria-label={t("setup.step5BrowserTabsAria")}
        className="flex flex-wrap gap-2"
      >
        {BROWSER_GUIDES.map((browser) => {
          const active = selectedBrowser === browser.id;
          return (
            <button
              key={browser.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setSelectedBrowser(browser.id);
                setCopiedBrowserUrl(false);
              }}
              className={`rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                active
                  ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-soft-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {t(browser.labelKey)}
            </button>
          );
        })}
      </div>

      {/* Extensions URL Copy Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2">
        <code className="font-mono text-xs font-semibold text-[var(--text-primary)]">
          {activeBrowserGuide.extensionsUrl}
        </code>
        <button
          type="button"
          aria-label={t("setup.step5CopyUrlAria")}
          onClick={() =>
            void handleCopyBrowserUrl(activeBrowserGuide.extensionsUrl)
          }
          className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface)]"
        >
          {copiedBrowserUrl ? (
            <Check
              className="h-3.5 w-3.5"
              style={{ color: "var(--status-success)" }}
              strokeWidth={2}
              aria-hidden="true"
            />
          ) : (
            <Copy
              className="h-3.5 w-3.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          )}
          <span>{copiedBrowserUrl ? t("common.copied") : t("common.copy")}</span>
        </button>
      </div>

      {/* Numbered Installation Steps */}
      <ol className="space-y-2.5 text-xs leading-relaxed text-[var(--text-primary)]">
        {[
          t("setup.step5GuideStep1", {
            url: activeBrowserGuide.extensionsUrl,
          }),
          t("setup.step5GuideStep2"),
          t("setup.step5GuideStep3"),
          t("setup.step5GuideStep4"),
          t("setup.step5GuideStep5"),
        ].map((stepText, idx) => (
          <li key={stepText} className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] font-mono text-[11px] font-semibold tabular-nums text-[var(--accent-soft-text)]">
              {idx + 1}
            </span>
            <span className="pt-0.5">{stepText}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
