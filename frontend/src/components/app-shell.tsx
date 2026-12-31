"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Briefcase,
  Database,
  Menu,
  MessageSquare,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Puzzle,
  Settings,
  Sun,
  UserCheck,
  UserCog,
  X,
  type LucideIcon,
} from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { NotificationsPopover } from "@/components/notifications-popover";
import { ProfileSetupDrawer } from "@/components/profile-setup-drawer";
import { type Locale, type TranslationKey, useI18n } from "@/lib/i18n";
import { usePreferences } from "@/lib/preferences";
import { useTheme } from "@/lib/theme";
import {
  fetchSystemHealth,
  fetchVersionStatus,
  type HealthPayload,
  type VersionCheckPayload,
} from "@/lib/version-status";

interface NavItem {
  href: string;
  labelKey: TranslationKey;
  icon: LucideIcon;
  group: "workspace" | "system";
}

const NAV_ITEMS: ReadonlyArray<NavItem> = [
  {
    href: "/setup",
    labelKey: "nav.setup",
    icon: UserCheck,
    group: "workspace",
  },
  { href: "/jobs", labelKey: "nav.jobs", icon: Briefcase, group: "workspace" },
  {
    href: "/chat",
    labelKey: "nav.assistant",
    icon: MessageSquare,
    group: "workspace",
  },
  {
    href: "/memory",
    labelKey: "nav.memory",
    icon: Database,
    group: "workspace",
  },
  {
    href: "/settings",
    labelKey: "nav.settings",
    icon: Settings,
    group: "system",
  },
  {
    href: "/status",
    labelKey: "nav.status",
    icon: Activity,
    group: "system",
  },
  {
    href: "/addon",
    labelKey: "nav.addon",
    icon: Puzzle,
    group: "system",
  },
];

const LOCALE_OPTIONS: ReadonlyArray<{ value: Locale; label: string }> = [
  { value: "en", label: "EN" },
  { value: "pt-BR", label: "PT-BR" },
];

// Routes already migrated to v5 Light/Dark semantic tokens.
// Legacy routes render inside a dark-safe surface container until their dedicated increment.
const V5_MIGRATED_ROUTES = new Set<string>([
  "/status",
  "/setup",
  "/addon",
  "/settings",
  "/memory",
  "/jobs",
  "/chat",
]);

function getPageTitleKey(pathname: string): TranslationKey {
  if (pathname.startsWith("/analysis") || pathname.startsWith("/delivery")) {
    return "shell.route.delivery";
  }
  const match = NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  return match ? match.labelKey : "nav.jobs";
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { locale, setLocale, t } = useI18n();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { autoCheckUpdates, hydrated } = usePreferences();

  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [versionInfo, setVersionInfo] = useState<VersionCheckPayload | null>(
    null,
  );
  const [versionLoading, setVersionLoading] = useState(false);

  const loadHealth = useCallback(async () => {
    const payload = await fetchSystemHealth();
    setHealth(payload);
  }, []);

  const loadVersion = useCallback(async (refresh = false) => {
    setVersionLoading(true);
    const payload = await fetchVersionStatus(refresh);
    if (payload) {
      setVersionInfo(payload);
    }
    setVersionLoading(false);
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    if (autoCheckUpdates) {
      void loadVersion(false);
    }
  }, [hydrated, autoCheckUpdates, loadVersion]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) {
      return;
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [mobileNavOpen]);

  const workspaceItems = NAV_ITEMS.filter((item) => item.group === "workspace");
  const systemItems = NAV_ITEMS.filter((item) => item.group === "system");

  const isV5Route =
    V5_MIGRATED_ROUTES.has(pathname) ||
    pathname.startsWith("/analysis/") ||
    pathname.startsWith("/delivery/");
  const pageTitle = t(getPageTitleKey(pathname));
  const isDevelopment =
    health?.environment === "development" ||
    process.env.NEXT_PUBLIC_APP_ENV === "development";

  const renderNavLink = (item: NavItem, showLabel: boolean) => {
    const Icon = item.icon;
    const isActive =
      pathname === item.href || pathname.startsWith(`${item.href}/`);
    const label = t(item.labelKey);

    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={isActive ? "page" : undefined}
        title={!showLabel ? label : undefined}
        className={`relative flex min-h-[40px] items-center rounded-[var(--radius-sm)] text-sm font-medium transition-colors duration-150 ${
          showLabel ? "gap-3 px-3 py-2" : "justify-center px-2 py-2"
        } ${
          isActive
            ? "bg-[var(--accent-soft)] text-[var(--accent-soft-text)] font-semibold"
            : "text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
        }`}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[var(--accent-primary)]"
          />
        )}
        <Icon className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        {showLabel && <span className="truncate">{label}</span>}
      </Link>
    );
  };

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-[var(--radius-sm)] focus:bg-[var(--accent-primary)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--text-on-accent)]"
      >
        {t("shell.skipToContent")}
      </a>

      {/* Desktop / Tablet Collapsible Left Icon Rail */}
      <aside
        aria-label={t("nav.primaryAria")}
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] md:flex ${
          sidebarExpanded ? "w-[224px]" : "w-[64px]"
        }`}
      >
        <div
          className={`flex h-14 items-center border-b border-[var(--border-subtle)] ${
            sidebarExpanded ? "justify-between px-3.5" : "justify-center px-2"
          }`}
        >
          <Link
            href="/"
            aria-label="CareerGraph"
            className="inline-flex items-center rounded-[var(--radius-sm)] p-1 transition-opacity duration-150 hover:opacity-90"
          >
            <BrandLogo size={28} showWordmark={sidebarExpanded} />
          </Link>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-2 py-3">
          <div className="space-y-1">
            {sidebarExpanded && (
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {t("shell.group.workspace")}
              </p>
            )}
            {workspaceItems.map((item) => renderNavLink(item, sidebarExpanded))}
          </div>

          <div className="space-y-1">
            {sidebarExpanded && (
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                {t("shell.group.system")}
              </p>
            )}
            {systemItems.map((item) => renderNavLink(item, sidebarExpanded))}
          </div>
        </nav>

        <div className="border-t border-[var(--border-subtle)] p-2">
          <button
            type="button"
            onClick={() => setSidebarExpanded((prev) => !prev)}
            aria-label={
              sidebarExpanded
                ? t("shell.collapseSidebar")
                : t("shell.expandSidebar")
            }
            title={
              sidebarExpanded
                ? t("shell.collapseSidebar")
                : t("shell.expandSidebar")
            }
            className={`flex h-10 w-full items-center rounded-[var(--radius-sm)] text-xs font-medium text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)] ${
              sidebarExpanded ? "gap-2.5 px-3" : "justify-center"
            }`}
          >
            {sidebarExpanded ? (
              <>
                <PanelLeftClose className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{t("shell.collapseSidebar")}</span>
              </>
            ) : (
              <PanelLeftOpen className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Out Navigation Drawer (<768px) */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t("nav.primaryAria")}
        >
          <button
            type="button"
            aria-label={t("shell.closeMenu")}
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 bg-black/45"
          />
          <aside className="relative z-10 flex h-full w-[264px] max-w-[85vw] flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="flex h-14 items-center justify-between border-b border-[var(--border-subtle)] px-4">
              <div className="flex items-center gap-2">
                <Link
                  href="/"
                  onClick={() => setMobileNavOpen(false)}
                  className="inline-flex items-center"
                >
                  <BrandLogo size={28} showWordmark />
                </Link>
                {isDevelopment && (
                  <span
                    role="status"
                    aria-label={t("shell.developmentAria")}
                    title={t("shell.developmentTooltip")}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--status-warning)]/45 bg-[var(--status-warning-soft)] px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[var(--status-warning)]"
                  >
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[var(--status-warning)]"
                    />
                    {t("shell.developmentBadge")}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label={t("shell.closeMenu")}
                className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--text-primary)]"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
              <div className="space-y-1">
                <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {t("shell.group.workspace")}
                </p>
                {workspaceItems.map((item) => renderNavLink(item, true))}
              </div>
              <div className="space-y-1">
                <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {t("shell.group.system")}
                </p>
                {systemItems.map((item) => renderNavLink(item, true))}
              </div>
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column: Slim Top Action Bar + Page Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden sm:gap-2.5">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label={t("shell.openMenu")}
              aria-expanded={mobileNavOpen}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] md:hidden"
            >
              <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <div className="flex min-w-0 items-center gap-1.5 overflow-hidden sm:gap-2">
              <span
                className={`truncate font-display text-sm font-semibold tracking-tight text-[var(--text-primary)] sm:text-base ${
                  isDevelopment ? "hidden sm:inline" : ""
                }`}
              >
                {pageTitle}
              </span>
              {isDevelopment && (
                <span
                  role="status"
                  aria-label={t("shell.developmentAria")}
                  title={t("shell.developmentTooltip")}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--status-warning)]/45 bg-[var(--status-warning-soft)] px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider text-[var(--status-warning)] sm:gap-1.5 sm:px-2.5 sm:text-[11px]"
                >
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[var(--status-warning)]"
                  />
                  {t("shell.developmentBadge")}
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {/* Live EN | PT-BR Segmented Switcher */}
            <div
              role="group"
              aria-label={t("nav.languageSwitcherAria")}
              className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-0.5"
            >
              {LOCALE_OPTIONS.map((option) => {
                const active = locale === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLocale(option.value)}
                    className={`rounded-[5px] px-1.5 py-1 text-[11px] font-semibold transition-colors duration-150 sm:px-2 sm:text-xs ${
                      active
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            {/* Light / Dark Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                resolvedTheme === "dark"
                  ? t("shell.themeToLight")
                  : t("shell.themeToDark")
              }
              title={
                resolvedTheme === "dark"
                  ? t("shell.themeToLight")
                  : t("shell.themeToDark")
              }
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>

            {/* Notifications Bell (before Profile / Setup menu) */}
            <NotificationsPopover
              open={notificationsOpen}
              onToggle={() => {
                setDrawerOpen(false);
                setNotificationsOpen((prev) => !prev);
              }}
              onClose={() => setNotificationsOpen(false)}
              versionInfo={versionInfo}
              versionLoading={versionLoading}
              onCheckVersionNow={() => loadVersion(true)}
            />

            {/* Profile / Default Rules Drawer Trigger */}
            <button
              type="button"
              onClick={() => {
                setNotificationsOpen(false);
                setDrawerOpen(true);
              }}
              aria-haspopup="dialog"
              aria-expanded={drawerOpen}
              aria-label={t("shell.openProfileDrawer")}
              title={t("drawer.title")}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
            >
              <UserCog className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div
          id="main-content"
          tabIndex={-1}
          className={
            isV5Route
              ? "flex-1 min-w-0 bg-[var(--bg-canvas)] text-[var(--text-primary)]"
              : "flex-1 min-w-0 bg-slate-950 text-slate-100"
          }
        >
          {children}
        </div>
      </div>

      <ProfileSetupDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        health={health}
        versionInfo={versionInfo}
        versionLoading={versionLoading}
        onCheckVersionNow={() => loadVersion(true)}
      />
    </div>
  );
}
