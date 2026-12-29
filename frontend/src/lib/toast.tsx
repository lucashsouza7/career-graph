"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { type TranslationKey, useI18n } from "@/lib/i18n";

export type ToastVariant = "success" | "info" | "warning" | "error";

export interface ToastInput {
  variant: ToastVariant;
  titleKey: TranslationKey;
  params?: Record<string, string | number>;
  durationMs?: number;
}

interface ToastRecord extends ToastInput {
  id: string;
  durationMs: number;
}

interface ToastContextValue {
  notify: (input: ToastInput) => string;
  dismiss: (id: string) => void;
}

const DEFAULT_DURATIONS_MS: Record<ToastVariant, number> = {
  success: 4000,
  info: 4500,
  warning: 5500,
  error: 7000,
};

const MAX_VISIBLE_TOASTS = 3;

const ToastContext = createContext<ToastContextValue | null>(null);

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: ToastRecord;
  onDismiss: (id: string) => void;
}) {
  const { t } = useI18n();
  const remainingRef = useRef<number>(toast.durationMs);
  const startedAtRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startTimer = useCallback(() => {
    clearTimer();
    const remaining = Math.max(0, remainingRef.current);
    if (remaining === 0) {
      onDismiss(toast.id);
      return;
    }
    startedAtRef.current = Date.now();
    timerRef.current = setTimeout(() => {
      onDismiss(toast.id);
    }, remaining);
  }, [clearTimer, onDismiss, toast.id]);

  const pauseTimer = useCallback(() => {
    if (startedAtRef.current !== null) {
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
      startedAtRef.current = null;
    }
    clearTimer();
  }, [clearTimer]);

  useEffect(() => {
    remainingRef.current = toast.durationMs;
    startTimer();
    return () => {
      clearTimer();
    };
  }, [toast.durationMs, startTimer, clearTimer]);

  const styleByVariant: Record<
    ToastVariant,
    { bg: string; border: string; fg: string }
  > = {
    success: {
      bg: "var(--status-success-soft)",
      border: "var(--status-success)",
      fg: "var(--status-success)",
    },
    info: {
      bg: "var(--status-info-soft)",
      border: "var(--status-info)",
      fg: "var(--status-info)",
    },
    warning: {
      bg: "var(--status-warning-soft)",
      border: "var(--status-warning)",
      fg: "var(--status-warning)",
    },
    error: {
      bg: "var(--status-danger-soft)",
      border: "var(--status-danger)",
      fg: "var(--status-danger)",
    },
  };

  const palette = styleByVariant[toast.variant];
  const Icon =
    toast.variant === "success"
      ? CheckCircle2
      : toast.variant === "info"
        ? Info
        : toast.variant === "warning"
          ? AlertTriangle
          : XCircle;

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={pauseTimer}
      onMouseLeave={startTimer}
      onFocus={pauseTimer}
      onBlur={startTimer}
      className="pointer-events-auto flex items-start gap-2.5 rounded-[var(--radius-md)] border px-3.5 py-3 text-sm transition-opacity duration-150 ease-out"
      style={{
        backgroundColor: palette.bg,
        borderColor: palette.border,
        color: palette.fg,
        boxShadow: "var(--shadow-md)",
      }}
    >
      <Icon
        className="mt-0.5 h-4 w-4 shrink-0"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1 whitespace-pre-line break-words text-xs font-medium leading-relaxed">
        {t(toast.titleKey, toast.params)}
      </span>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label={t("common.close")}
        className="shrink-0 rounded-[var(--radius-sm)] p-0.5 opacity-75 transition-opacity duration-150 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        style={{ color: palette.fg }}
      >
        <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const seqRef = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback((input: ToastInput) => {
    seqRef.current += 1;
    const id = `toast-${Date.now()}-${seqRef.current}`;
    const record: ToastRecord = {
      ...input,
      id,
      durationMs: input.durationMs ?? DEFAULT_DURATIONS_MS[input.variant],
    };
    setToasts((prev) => {
      const next = [...prev, record];
      return next.length > MAX_VISIBLE_TOASTS
        ? next.slice(next.length - MAX_VISIBLE_TOASTS)
        : next;
    });
    return id;
  }, []);

  const value = useMemo(() => ({ notify, dismiss }), [notify, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-5 right-5 z-50 flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2"
      >
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}
