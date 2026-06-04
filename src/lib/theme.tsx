import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type ThemePref = "light" | "dark" | "system";

interface ThemeContextValue {
  /** What the user picked. */
  pref: ThemePref;
  /** What's actually applied right now (system → resolved to light/dark). */
  resolved: "light" | "dark";
  setPref: (next: ThemePref) => void;
}

const STORAGE_KEY = "fb.theme";
const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function readStoredPref(): ThemePref {
  if (typeof window === "undefined") return "system";
  const v = window.localStorage.getItem(STORAGE_KEY);
  return v === "light" || v === "dark" || v === "system" ? v : "system";
}

function systemPrefersDark(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

function applyClass(resolved: "light" | "dark") {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (resolved === "dark") root.classList.add("dark");
  else root.classList.remove("dark");
  // Hint browser-rendered form widgets (scrollbars, native menus) to match.
  root.style.colorScheme = resolved;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>(() => readStoredPref());
  const [resolved, setResolved] = useState<"light" | "dark">(() =>
    readStoredPref() === "dark"
      ? "dark"
      : readStoredPref() === "light"
        ? "light"
        : systemPrefersDark()
          ? "dark"
          : "light",
  );

  // Apply on every change of `pref` and on system theme change while in
  // "system" mode.
  useEffect(() => {
    const next = pref === "system" ? (systemPrefersDark() ? "dark" : "light") : pref;
    setResolved(next);
    applyClass(next);
  }, [pref]);

  useEffect(() => {
    if (pref !== "system") return;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) => {
      const next = e.matches ? "dark" : "light";
      setResolved(next);
      applyClass(next);
    };
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }, [pref]);

  const setPref = useCallback((next: ThemePref) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore — storage may be disabled
    }
    setPrefState(next);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ pref, resolved, setPref }),
    [pref, resolved, setPref],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>");
  return ctx;
}
