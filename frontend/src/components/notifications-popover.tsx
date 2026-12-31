"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpCircle,
  Bell,
  BellOff,
  CheckCheck,
  ExternalLink,
  Mail,
  MailOpen,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { UpdateConfirmModal } from "@/components/update-confirm-modal";
import { formatLocalTimestamp } from "@/lib/format";
import { type TranslationKey, useI18n } from "@/lib/i18n";
import { sortUnifiedNotifications } from "@/lib/notification-sort";
import type { VersionCheckPayload } from "@/lib/version-status";

const STORAGE_ITEMS_KEY = "careergraph.notifications.items.v1";
const STORAGE_DELETED_VERSIONS_KEY = "careergraph.notifications.deletedVersions.v1";
const DEFAULT_LATEST_EXTENSION_VERSION = "0.2.3.1";

function compareSemver(a: string, b: string): number {
  const partsA = a
    .trim()
    .replace(/^v/i, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
  const partsB = b
    .trim()
    .replace(/^v/i, "")
    .split(".")
    .map((part) => Number.parseInt(part, 10) || 0);
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (partsA[i] ?? 0) - (partsB[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function readInstalledExtensionVersion(): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const raw = document.documentElement.dataset.careergraphExtensionVersion;
  if (!raw || !raw.trim()) {
    return null;
  }
  return raw.trim().replace(/^v/i, "");
}

function sortNotifications(list: NotificationItem[]): NotificationItem[] {
  return sortUnifiedNotifications(list);
}

interface ProfileSuggestionItem {
  id: string;
  platform: string;
  title_en: string;
  title_pt: string;
  body_en: string;
  body_pt: string;
  source_kind: "job_trend" | "hitl_fact" | string;
  evidence_count: number;
  suggested_prompt_en: string;
  suggested_prompt_pt: string;
  status: "unread" | "read" | "dismissed" | "applied" | string;
  created_at: string;
}

interface NotificationItem {
  id: string;
  kind: "update" | "info" | "system";
  titleKey?: TranslationKey;
  titleParams?: Record<string, string | number>;
  bodyKey?: TranslationKey;
  bodyParams?: Record<string, string | number>;
  title?: string;
  body?: string;
  createdAt: string;
  read: boolean;
  releaseUrl?: string | null;
  isUpdateAction?: boolean;
  actionHref?: string;
}

interface NotificationsPopoverProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  versionInfo: VersionCheckPayload | null;
  versionLoading: boolean;
  onCheckVersionNow: () => Promise<void>;
}

function readDeletedVersions(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_DELETED_VERSIONS_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

function saveDeletedVersions(versions: string[]) {
  try {
    window.localStorage.setItem(
      STORAGE_DELETED_VERSIONS_KEY,
      JSON.stringify(versions.slice(-20)),
    );
  } catch {
    // Ignore storage write errors.
  }
}

export function NotificationsPopover({
  open,
  onToggle,
  onClose,
  versionInfo,
  versionLoading,
  onCheckVersionNow,
}: NotificationsPopoverProps) {
  const { locale, t } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const itemsRef = useRef<NotificationItem[]>([]);
  const skipNextPersistRef = useRef(false);
  const onCheckVersionNowRef = useRef(onCheckVersionNow);
  onCheckVersionNowRef.current = onCheckVersionNow;

  const [items, setItems] = useState<NotificationItem[]>([]);
  itemsRef.current = items;
  const [coachSuggestions, setCoachSuggestions] = useState<
    ProfileSuggestionItem[]
  >([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [installedExtVersion, setInstalledExtVersion] = useState<string | null>(
    null,
  );

  const loadCoachSuggestions = useCallback(async (refresh = false) => {
    try {
      const response = await fetch(
        `/api/backend/api/v1/coach/suggestions?refresh=${refresh ? "true" : "false"}`,
        { method: "GET", cache: "no-store" },
      );
      if (!response.ok) {
        return;
      }
      const data = (await response.json()) as {
        suggestions?: ProfileSuggestionItem[];
      };
      if (Array.isArray(data.suggestions)) {
        setCoachSuggestions(
          data.suggestions.filter((item) => item.status !== "dismissed"),
        );
      }
    } catch {
      // Ignore offline/unavailable coach suggestion fetches cleanly.
    }
  }, []);

  useEffect(() => {
    void loadCoachSuggestions(false);
  }, [loadCoachSuggestions]);

  useEffect(() => {
    if (open) {
      void loadCoachSuggestions(false);
    }
  }, [open, loadCoachSuggestions]);

  // Hydrate persisted notifications (filter out any legacy demo/test items)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_ITEMS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const cleaned = (parsed as NotificationItem[]).filter(
            (item) =>
              !item.id.startsWith("demo-") && !item.id.startsWith("sort-test-"),
          );
          setItems(sortNotifications(cleaned));
        }
      }
    } catch {
      // Ignore storage read errors in restricted contexts.
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persist changes
  useEffect(() => {
    if (!hydrated) {
      return;
    }
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    try {
      window.localStorage.setItem(STORAGE_ITEMS_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage write errors.
    }
  }, [items, hydrated]);

  // Zero-polling cross-tab sync via localStorage "storage" event
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_ITEMS_KEY) {
        return;
      }
      try {
        if (!event.newValue) {
          skipNextPersistRef.current = true;
          setItems([]);
          return;
        }
        const parsed = JSON.parse(event.newValue);
        if (Array.isArray(parsed)) {
          skipNextPersistRef.current = true;
          setItems(sortNotifications(parsed as NotificationItem[]));
        }
      } catch {
        // Ignore malformed cross-tab storage payloads.
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  // Zero-polling visibility check: ONLY act when tab becomes visible AND an unread update exists
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") {
        return;
      }
      const currentItems = itemsRef.current;
      const hasUnreadExtensionUpdate = currentItems.some(
        (item) => item.id.startsWith("extension-update-") && !item.read,
      );
      const hasUnreadAppUpdate = currentItems.some(
        (item) =>
          (item.id.startsWith("update-") ||
            item.id.startsWith("app-update-")) &&
          !item.read,
      );
      if (!hasUnreadExtensionUpdate && !hasUnreadAppUpdate) {
        return;
      }
      if (hasUnreadExtensionUpdate) {
        const detected = readInstalledExtensionVersion();
        if (detected) {
          setInstalledExtVersion(detected);
        }
      }
      if (hasUnreadAppUpdate) {
        void onCheckVersionNowRef.current();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, []);

  // Keep selectedIds synced with existing local + coach notifications
  useEffect(() => {
    const validIds = new Set([
      ...items.map((item) => item.id),
      ...coachSuggestions
        .filter((s) => s.status !== "dismissed")
        .map((s) => `coach:${s.id}`),
    ]);
    setSelectedIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [items, coachSuggestions]);

  // Automatically push or mark as read a real update notification based on versionInfo
  useEffect(() => {
    if (!hydrated || !versionInfo) {
      return;
    }
    if (!versionInfo.update_available) {
      setItems((prev) =>
        prev.some(
          (item) =>
            (item.id.startsWith("update-") ||
              item.id.startsWith("app-update-")) &&
            !item.read,
        )
          ? prev.map((item) =>
              (item.id.startsWith("update-") ||
                item.id.startsWith("app-update-")) &&
              !item.read
                ? { ...item, read: true }
                : item,
            )
          : prev,
      );
      return;
    }
    const latestKey =
      versionInfo.latest_version || versionInfo.latest_commit || "latest";
    const notifId = `update-${latestKey}`;
    const deletedVersions = readDeletedVersions();
    if (deletedVersions.includes(notifId)) {
      return;
    }

    setItems((prev) => {
      if (prev.some((item) => item.id === notifId)) {
        return prev;
      }
      const nextItem: NotificationItem = {
        id: notifId,
        kind: "update",
        titleKey: versionInfo.latest_version
          ? "notifications.updateTitle"
          : "version.status.updateAvailable",
        titleParams: versionInfo.latest_version
          ? { version: versionInfo.latest_version }
          : undefined,
        bodyKey: "notifications.updateBody",
        bodyParams: {
          current: `v${versionInfo.current_version}`,
          latest: versionInfo.latest_version
            ? `v${versionInfo.latest_version}`
            : latestKey,
        },
        createdAt: versionInfo.checked_at || new Date().toISOString(),
        read: false,
        releaseUrl: versionInfo.release_url,
        isUpdateAction: true,
      };
      return [nextItem, ...prev];
    });
  }, [hydrated, versionInfo]);

  // Detect installed browser extension version via dataset and ready event
  useEffect(() => {
    setInstalledExtVersion(readInstalledExtensionVersion());

    const handleExtensionReady = (event: Event) => {
      const customEvent = event as CustomEvent<{ version?: string }>;
      const fromDetail = customEvent.detail?.version
        ? customEvent.detail.version.trim().replace(/^v/i, "")
        : null;
      const detected = fromDetail || readInstalledExtensionVersion();
      if (detected) {
        setInstalledExtVersion(detected);
      }
    };

    window.addEventListener("careergraph:extension-ready", handleExtensionReady);
    document.addEventListener(
      "careergraph:extension-ready",
      handleExtensionReady,
    );
    return () => {
      window.removeEventListener(
        "careergraph:extension-ready",
        handleExtensionReady,
      );
      document.removeEventListener(
        "careergraph:extension-ready",
        handleExtensionReady,
      );
    };
  }, []);

  // Automatically push or clear browser extension update notification
  useEffect(() => {
    if (!hydrated || !installedExtVersion) {
      return;
    }
    const latest = (
      versionInfo?.extension_latest_version || DEFAULT_LATEST_EXTENSION_VERSION
    )
      .trim()
      .replace(/^v/i, "");

    if (compareSemver(installedExtVersion, latest) >= 0) {
      setItems((prev) =>
        prev.some(
          (item) => item.id.startsWith("extension-update-") && !item.read,
        )
          ? prev.map((item) =>
              item.id.startsWith("extension-update-") && !item.read
                ? { ...item, read: true }
                : item,
            )
          : prev,
      );
      return;
    }

    const deletedKey = `ext:${latest}`;
    if (readDeletedVersions().includes(deletedKey)) {
      return;
    }

    const notifId = `extension-update-${latest}`;
    setItems((prev) => {
      const withoutStale = prev.filter(
        (item) =>
          !item.id.startsWith("extension-update-") || item.id === notifId,
      );
      if (withoutStale.some((item) => item.id === notifId)) {
        return withoutStale;
      }
      const nextItem: NotificationItem = {
        id: notifId,
        kind: "update",
        titleKey: "notifications.extensionUpdateTitle",
        titleParams: { latest },
        bodyKey: "notifications.extensionUpdateBody",
        bodyParams: { installed: installedExtVersion, latest },
        createdAt: versionInfo?.checked_at || new Date().toISOString(),
        read: false,
        actionHref: "/addon",
      };
      return [nextItem, ...withoutStale];
    });
  }, [hydrated, installedExtVersion, versionInfo?.extension_latest_version, versionInfo?.checked_at]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !updateModalOpen) {
        onClose();
      }
    };
    const handleClickOutside = (event: MouseEvent) => {
      if (
        !updateModalOpen &&
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open, updateModalOpen, onClose]);

  const activeCoachSuggestions = coachSuggestions.filter(
    (s) => s.status !== "dismissed",
  );

  type UnifiedNotificationEntry =
    | {
        id: string;
        source: "local";
        read: boolean;
        createdAt: string;
        item: NotificationItem;
      }
    | {
        id: string;
        source: "coach";
        read: boolean;
        createdAt: string;
        suggestion: ProfileSuggestionItem;
      };

  const unifiedNotifications: UnifiedNotificationEntry[] =
    sortUnifiedNotifications([
      ...items.map((item) => ({
        id: item.id,
        source: "local" as const,
        read: item.read,
        createdAt: item.createdAt,
        item,
      })),
      ...activeCoachSuggestions.map((suggestion) => ({
        id: `coach:${suggestion.id}`,
        source: "coach" as const,
        read: suggestion.status !== "unread",
        createdAt: suggestion.created_at,
        suggestion,
      })),
    ]);

  const unreadCount = unifiedNotifications.filter((entry) => !entry.read).length;
  const selectedCount = selectedIds.length;
  const allSelected =
    unifiedNotifications.length > 0 &&
    selectedCount === unifiedNotifications.length;
  const someSelected =
    selectedCount > 0 && selectedCount < unifiedNotifications.length;

  const handleUpdateCoachSuggestion = async (
    suggestionId: string,
    status: "read" | "unread" | "dismissed",
  ) => {
    setCoachSuggestions((prev) =>
      status === "dismissed"
        ? prev.filter((item) => item.id !== suggestionId)
        : prev.map((item) =>
            item.id === suggestionId ? { ...item, status } : item,
          ),
    );
    if (status === "dismissed") {
      setSelectedIds((prev) =>
        prev.filter((id) => id !== `coach:${suggestionId}`),
      );
    }
    try {
      await fetch(`/api/backend/api/v1/coach/suggestions/${suggestionId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
    } catch {
      // Optimistic update already applied.
    }
  };

  const selectedEntries = unifiedNotifications.filter((entry) =>
    selectedIds.includes(entry.id),
  );
  const selectedHasUnread = selectedEntries.some((entry) => !entry.read);

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected]);

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(unifiedNotifications.map((entry) => entry.id));
    }
  };

  const handleToggleReadOne = (id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, read: !item.read } : item,
      ),
    );
  };

  const handleMarkAllRead = () => {
    setItems((prev) => prev.map((item) => ({ ...item, read: true })));
    for (const s of activeCoachSuggestions) {
      if (s.status === "unread") {
        void handleUpdateCoachSuggestion(s.id, "read");
      }
    }
  };

  const handleToggleSelectedRead = () => {
    if (selectedIds.length === 0) {
      return;
    }
    // If any selected item is unread (all unread or mixed), mark selected as read first.
    // Otherwise (all selected are already read), switch selected back to unread.
    const nextReadState = selectedHasUnread;
    const localIds = new Set(
      selectedIds.filter((id) => !id.startsWith("coach:")),
    );
    const coachIds = selectedIds
      .filter((id) => id.startsWith("coach:"))
      .map((id) => id.slice("coach:".length));

    if (localIds.size > 0) {
      setItems((prev) =>
        prev.map((item) =>
          localIds.has(item.id) ? { ...item, read: nextReadState } : item,
        ),
      );
    }
    for (const cid of coachIds) {
      void handleUpdateCoachSuggestion(cid, nextReadState ? "read" : "unread");
    }
  };

  const recordDeletedUpdateIds = (ids: string[]) => {
    const keysToRecord: string[] = [];
    for (const id of ids) {
      if (id.startsWith("update-")) {
        keysToRecord.push(id);
      } else if (id.startsWith("extension-update-")) {
        keysToRecord.push(`ext:${id.slice("extension-update-".length)}`);
      }
    }
    if (keysToRecord.length > 0) {
      const deleted = new Set([...readDeletedVersions(), ...keysToRecord]);
      saveDeletedVersions(Array.from(deleted));
    }
  };

  const handleDeleteOne = (id: string) => {
    recordDeletedUpdateIds([id]);
    setItems((prev) => prev.filter((item) => item.id !== id));
    setSelectedIds((prev) => prev.filter((item) => item !== id));
  };

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) {
      return;
    }
    const localIds = selectedIds.filter((id) => !id.startsWith("coach:"));
    const coachIds = selectedIds
      .filter((id) => id.startsWith("coach:"))
      .map((id) => id.slice("coach:".length));

    if (localIds.length > 0) {
      recordDeletedUpdateIds(localIds);
      setItems((prev) => prev.filter((item) => !localIds.includes(item.id)));
    }
    for (const cid of coachIds) {
      void handleUpdateCoachSuggestion(cid, "dismissed");
    }
    setSelectedIds([]);
  };

  const handleDeleteAll = () => {
    recordDeletedUpdateIds(items.map((item) => item.id));
    setItems([]);
    for (const s of activeCoachSuggestions) {
      void handleUpdateCoachSuggestion(s.id, "dismissed");
    }
    setSelectedIds([]);
  };

  const bellButtonStyle =
    unreadCount > 0
      ? "border-[var(--accent-primary)]/45 bg-[var(--accent-soft)] text-[var(--accent-primary)] hover:opacity-90"
      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-subtle)]";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={onToggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          unreadCount > 0
            ? t("notifications.bellAriaUnread", { count: unreadCount })
            : t("notifications.bellAria")
        }
        title={t("notifications.title")}
        className={`relative inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] border transition-colors duration-150 ${bellButtonStyle}`}
      >
        <Bell className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--status-danger)] px-1 font-mono text-[10px] font-bold leading-none text-white ring-2 ring-[var(--bg-surface)]"
          >
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t("notifications.title")}
          className="fixed inset-x-3 top-14 z-40 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-[420px] sm:max-w-[calc(100vw-2rem)]"
          style={{ boxShadow: "var(--shadow-lg)" }}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                {t("notifications.title")}
              </h2>
              {unreadCount > 0 && (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[var(--status-danger-soft)] px-1.5 font-mono text-[11px] font-semibold text-[var(--status-danger)]">
                  {unreadCount}
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={versionLoading}
              onClick={() => {
                void onCheckVersionNow();
                void loadCoachSuggestions(true);
              }}
              aria-label={t("version.checkNow")}
              title={t("version.checkNow")}
              className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] transition-colors duration-150 hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${versionLoading ? "animate-spin" : ""}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>
          </div>

          {/* Contextual Selection & Bulk Actions Bar */}
          {unifiedNotifications.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--text-muted)] select-none">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allSelected}
                  onChange={handleToggleSelectAll}
                  className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
                />
                <span className="font-medium text-[var(--text-primary)]">
                  {selectedCount > 0
                    ? t("notifications.selectedCount", { count: selectedCount })
                    : t("notifications.selectAll")}
                </span>
              </label>

              <div className="flex items-center gap-1.5">
                {selectedCount > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleSelectedRead}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                    >
                      {selectedHasUnread ? (
                        <>
                          <MailOpen className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                          <span>
                            {selectedCount === 1
                              ? t("notifications.markRead")
                              : t("notifications.markSelectedRead")}
                          </span>
                        </>
                      ) : (
                        <>
                          <Mail className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                          <span>
                            {selectedCount === 1
                              ? t("notifications.markUnread")
                              : t("notifications.markSelectedUnread")}
                          </span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-[var(--radius-sm)] border border-[var(--status-danger)]/35 bg-[var(--status-danger-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--status-danger)] transition-colors duration-150 hover:opacity-90"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>
                        {t("notifications.deleteSelected", {
                          count: selectedCount,
                        })}
                      </span>
                    </button>
                  </>
                ) : (
                  <>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-subtle)]"
                      >
                        <CheckCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("notifications.markAllRead")}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleDeleteAll}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-[var(--radius-sm)] px-2 py-1 text-[11px] font-medium text-[var(--status-danger)] transition-colors duration-150 hover:bg-[var(--status-danger-soft)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>{t("notifications.clearAll")}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Unified Notification List (Unread first, then newest timestamp across ALL types) */}
          <div className="max-h-[420px] space-y-2.5 overflow-y-auto p-3">
            {unifiedNotifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
                <BellOff
                  className="h-6 w-6 text-[var(--text-muted)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {t("notifications.emptyTitle")}
                </p>
                <p className="max-w-[260px] text-xs text-[var(--text-muted)]">
                  {t("notifications.emptyBody")}
                </p>
              </div>
            ) : (
              unifiedNotifications.map((entry) => {
                const isUnread = !entry.read;
                const isSelected = selectedIds.includes(entry.id);

                if (entry.source === "coach") {
                  const suggestion = entry.suggestion;
                  const isPt = locale === "pt-BR";
                  const title = isPt
                    ? suggestion.title_pt || suggestion.title_en
                    : suggestion.title_en || suggestion.title_pt;
                  const body = isPt
                    ? suggestion.body_pt || suggestion.body_en
                    : suggestion.body_en || suggestion.body_pt;
                  const prompt = isPt
                    ? suggestion.suggested_prompt_pt ||
                      suggestion.suggested_prompt_en
                    : suggestion.suggested_prompt_en ||
                      suggestion.suggested_prompt_pt;
                  const coachHref = `/chat?tab=coach&new=1&prompt=${encodeURIComponent(prompt || title)}`;

                  return (
                    <article
                      key={entry.id}
                      className={`flex items-start gap-2.5 rounded-[var(--radius-sm)] border p-3 transition-colors duration-150 ${
                        isUnread
                          ? "border-[var(--accent-primary)]/40 border-l-[3px] border-l-[var(--accent-primary)] bg-[var(--accent-soft)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] opacity-85"
                      } ${isSelected ? "ring-1 ring-[var(--accent-primary)]" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelect(entry.id)}
                        aria-label={t("notifications.selectOneAria", { title })}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-[var(--accent-primary)]"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {isUnread && (
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 shrink-0 rounded-full bg-[var(--status-danger)]"
                            />
                          )}
                          <h3
                            className={`truncate text-xs ${
                              isUnread
                                ? "font-semibold text-[var(--text-primary)]"
                                : "font-medium text-[var(--text-muted)]"
                            }`}
                          >
                            {title}
                          </h3>
                        </div>

                        <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                          {body}
                        </p>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                            {formatLocalTimestamp(suggestion.created_at) ?? "--"}
                          </span>
                          <Link
                            href={coachHref}
                            onClick={() => {
                              if (isUnread) {
                                void handleUpdateCoachSuggestion(
                                  suggestion.id,
                                  "read",
                                );
                              }
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)]"
                          >
                            <Sparkles className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                            {t("notifications.coachOpenInCoach")}
                          </Link>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            void handleUpdateCoachSuggestion(
                              suggestion.id,
                              isUnread ? "read" : "unread",
                            )
                          }
                          aria-label={
                            isUnread
                              ? t("notifications.markRead")
                              : t("notifications.markUnread")
                          }
                          title={
                            isUnread
                              ? t("notifications.markRead")
                              : t("notifications.markUnread")
                          }
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                        >
                          {isUnread ? (
                            <MailOpen className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          ) : (
                            <Mail className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            void handleUpdateCoachSuggestion(
                              suggestion.id,
                              "dismissed",
                            )
                          }
                          aria-label={t("notifications.deleteOne")}
                          title={t("notifications.deleteOne")}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                }

                const item = entry.item;
                const title = item.titleKey
                  ? t(item.titleKey, item.titleParams)
                  : item.title || "";
                const body = item.bodyKey
                  ? t(item.bodyKey, item.bodyParams)
                  : item.body || "";

                return (
                  <article
                    key={entry.id}
                    className={`flex items-start gap-2.5 rounded-[var(--radius-sm)] border p-3 transition-colors duration-150 ${
                      isUnread
                        ? "border-[var(--accent-primary)]/40 border-l-[3px] border-l-[var(--accent-primary)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] opacity-85"
                    } ${isSelected ? "ring-1 ring-[var(--accent-primary)]" : ""}`}
                  >
                    {/* Left: Message Selection Checkbox */}
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleToggleSelect(entry.id)}
                      aria-label={t("notifications.selectOneAria", { title })}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer rounded accent-[var(--accent-primary)]"
                    />

                    {/* Center: Message Content */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {isUnread && (
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 shrink-0 rounded-full bg-[var(--status-danger)]"
                          />
                        )}
                        <h3
                          className={`truncate text-xs ${
                            isUnread
                              ? "font-semibold text-[var(--text-primary)]"
                              : "font-medium text-[var(--text-muted)]"
                          }`}
                        >
                          {title}
                        </h3>
                      </div>

                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                        {body}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                          {formatLocalTimestamp(item.createdAt) ?? "--"}
                        </span>

                        {item.actionHref && (
                          <Link
                            href={item.actionHref}
                            onClick={() => {
                              if (isUnread) {
                                handleToggleReadOne(item.id);
                              }
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)]"
                          >
                            <ArrowUpCircle className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                            {t("notifications.extensionUpdateAction")}
                          </Link>
                        )}

                        {item.isUpdateAction && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (isUnread) {
                                  handleToggleReadOne(item.id);
                                }
                                setUpdateModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-on-accent)] transition-colors duration-150 hover:bg-[var(--accent-primary-hover)]"
                            >
                              <ArrowUpCircle className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                              {t("version.updateAppBtn")}
                            </button>
                            {item.releaseUrl && (
                              <a
                                href={item.releaseUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-primary)] hover:underline"
                              >
                                {t("version.viewRelease")}
                                <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right: Only 2 Dynamic Action Icons (Read/Unread + Trash) */}
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleReadOne(item.id)}
                        aria-label={
                          isUnread
                            ? t("notifications.markRead")
                            : t("notifications.markUnread")
                        }
                        title={
                          isUnread
                            ? t("notifications.markRead")
                            : t("notifications.markUnread")
                        }
                        className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                      >
                        {isUnread ? (
                          <MailOpen className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <Mail className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteOne(item.id)}
                        aria-label={t("notifications.deleteOne")}
                        title={t("notifications.deleteOne")}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      )}

      <UpdateConfirmModal
        open={updateModalOpen}
        onClose={() => setUpdateModalOpen(false)}
        updateCommand={versionInfo?.update_command}
      />
    </div>
  );
}
