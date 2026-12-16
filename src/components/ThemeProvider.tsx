"use client";

import type { ReactNode } from "react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";

/**
 * Mendefinisikan tipe mode tema antarmuka yang didukung aplikasi.
 */
export type ThemeMode = "light" | "dark";

/**
 * Mendefinisikan kontrak nilai konteks tema untuk komponen anak.
 */
interface ThemeContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
}

export const THEME_STORAGE_KEY = "agy-visual-office-theme";
const THEME_EVENT_NAME = "agy-visual-office-theme-change";

const ThemeContext = createContext<ThemeContextValue | null>(null);
const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";
let fallbackMemoryTheme: ThemeMode | null = null;
let isStorageWriteFailed = false;

/**
 * Membaca preferensi tema tersimpan dari localStorage secara aman dengan fallback memori sesi saat penyimpanan gagal.
 */
function readStoredTheme(): ThemeMode | null {
  if (isStorageWriteFailed && fallbackMemoryTheme !== null) {
    return fallbackMemoryTheme;
  }
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "dark" || stored === "light") {
      return stored;
    }
    return fallbackMemoryTheme;
  } catch {
    return fallbackMemoryTheme;
  }
}

/**
 * Menyimpan preferensi tema pengguna ke localStorage secara aman sambil mencatat status gagal untuk fallback memori.
 */
function writeStoredTheme(nextTheme: ThemeMode): void {
  fallbackMemoryTheme = nextTheme;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    isStorageWriteFailed = false;
  } catch {
    isStorageWriteFailed = true;
  }
}

/**
 * Mendaftarkan listener perubahan tema dari penyimpanan lokal, preferensi sistem OS, dan pemicu internal aplikasi.
 */
function subscribeThemeStore(onStoreChange: () => void): () => void {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(THEME_EVENT_NAME, onStoreChange);
  const mediaQuery =
    typeof window.matchMedia === "function" ? window.matchMedia(DARK_SCHEME_QUERY) : null;
  mediaQuery?.addEventListener("change", onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(THEME_EVENT_NAME, onStoreChange);
    mediaQuery?.removeEventListener("change", onStoreChange);
  };
}

/**
 * Membaca preferensi tema aktual browser dari localStorage atau preferensi sistem pengguna.
 */
function getClientThemeSnapshot(): ThemeMode {
  const stored = readStoredTheme();
  if (stored) {
    return stored;
  }
  const prefersDark =
    typeof window.matchMedia === "function" && window.matchMedia(DARK_SCHEME_QUERY).matches;
  return prefersDark ? "dark" : "light";
}

/**
 * Mengembalikan nilai tema default yang aman selama proses rendering di sisi server.
 */
function getServerThemeSnapshot(): ThemeMode {
  return "light";
}

/**
 * Menyediakan status tema terang dan gelap serta menyinkronkan class dark pada elemen root HTML.
 */
export function ThemeProvider({
  children,
}: Readonly<{
  children: ReactNode;
}>): ReactNode {
  const theme = useSyncExternalStore(
    subscribeThemeStore,
    getClientThemeSnapshot,
    getServerThemeSnapshot,
  );

  // Menyinkronkan class dark dan properti colorScheme pada elemen root HTML setiap kali nilai tema berubah.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  // Mengalihkan tema antara mode terang dan gelap secara stabil lalu menyiarkan pembaruan ke seluruh listener.
  const toggleTheme = useCallback((): void => {
    const nextTheme: ThemeMode = getClientThemeSnapshot() === "dark" ? "light" : "dark";
    writeStoredTheme(nextTheme);
    window.dispatchEvent(new Event(THEME_EVENT_NAME));
  }, []);

  // Mememoisasi objek nilai konteks tema agar referensi stabil saat tidak ada perubahan tema.
  const contextValue = useMemo<ThemeContextValue>(
    () => ({ theme, toggleTheme }),
    [theme, toggleTheme],
  );

  return <ThemeContext.Provider value={contextValue}>{children}</ThemeContext.Provider>;
}

/**
 * Mengambil state tema aktif beserta fungsi pengalih tema dari konteks aplikasi.
 */
export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme harus dipanggil di dalam ThemeProvider.");
  }
  return context;
}
