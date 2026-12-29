"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type DefaultTailoringLevel = "conservative" | "balanced" | "aggressive";
export type DefaultCvLanguageMode = "auto" | "en" | "pt-BR";

const KEY_TAILORING_LEVEL = "careergraph.prefs.defaultTailoringLevel";
const KEY_CV_LANGUAGE_MODE = "careergraph.prefs.defaultCvLanguageMode";
const KEY_AUTO_CHECK_UPDATES = "careergraph.prefs.autoCheckUpdates";

interface PreferencesContextValue {
  defaultTailoringLevel: DefaultTailoringLevel;
  defaultCvLanguageMode: DefaultCvLanguageMode;
  autoCheckUpdates: boolean;
  hydrated: boolean;
  setDefaultTailoringLevel: (level: DefaultTailoringLevel) => void;
  setDefaultCvLanguageMode: (mode: DefaultCvLanguageMode) => void;
  setAutoCheckUpdates: (enabled: boolean) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function isTailoringLevel(value: string | null): value is DefaultTailoringLevel {
  return (
    value === "conservative" || value === "balanced" || value === "aggressive"
  );
}

function isCvLanguageMode(value: string | null): value is DefaultCvLanguageMode {
  return value === "auto" || value === "en" || value === "pt-BR";
}

export function PreferencesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [defaultTailoringLevel, setTailoringLevelState] =
    useState<DefaultTailoringLevel>("balanced");
  const [defaultCvLanguageMode, setCvLanguageModeState] =
    useState<DefaultCvLanguageMode>("auto");
  const [autoCheckUpdates, setAutoCheckUpdatesState] = useState<boolean>(true);
  const [hydrated, setHydrated] = useState<boolean>(false);

  useEffect(() => {
    try {
      const savedLevel = window.localStorage.getItem(KEY_TAILORING_LEVEL);
      if (isTailoringLevel(savedLevel)) {
        setTailoringLevelState(savedLevel);
      }
      const savedLang = window.localStorage.getItem(KEY_CV_LANGUAGE_MODE);
      if (isCvLanguageMode(savedLang)) {
        setCvLanguageModeState(savedLang);
      }
      const savedAutoCheck = window.localStorage.getItem(KEY_AUTO_CHECK_UPDATES);
      if (savedAutoCheck === "true" || savedAutoCheck === "false") {
        setAutoCheckUpdatesState(savedAutoCheck === "true");
      }
    } catch {
      // Ignore storage access errors.
    } finally {
      setHydrated(true);
    }
  }, []);

  const setDefaultTailoringLevel = useCallback((level: DefaultTailoringLevel) => {
    setTailoringLevelState(level);
    try {
      window.localStorage.setItem(KEY_TAILORING_LEVEL, level);
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  const setDefaultCvLanguageMode = useCallback((mode: DefaultCvLanguageMode) => {
    setCvLanguageModeState(mode);
    try {
      window.localStorage.setItem(KEY_CV_LANGUAGE_MODE, mode);
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  const setAutoCheckUpdates = useCallback((enabled: boolean) => {
    setAutoCheckUpdatesState(enabled);
    try {
      window.localStorage.setItem(
        KEY_AUTO_CHECK_UPDATES,
        enabled ? "true" : "false",
      );
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  const value = useMemo<PreferencesContextValue>(
    () => ({
      defaultTailoringLevel,
      defaultCvLanguageMode,
      autoCheckUpdates,
      hydrated,
      setDefaultTailoringLevel,
      setDefaultCvLanguageMode,
      setAutoCheckUpdates,
    }),
    [
      defaultTailoringLevel,
      defaultCvLanguageMode,
      autoCheckUpdates,
      hydrated,
      setDefaultTailoringLevel,
      setDefaultCvLanguageMode,
      setAutoCheckUpdates,
    ],
  );

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error("usePreferences must be used inside <PreferencesProvider>.");
  }
  return ctx;
}
