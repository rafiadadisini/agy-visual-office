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
import {
  DEFAULT_LOCALE,
  getDictionary,
  isSupportedLocale,
  type I18nDictionary,
  type Locale,
} from "@/lib/i18n";

/**
 * Mendefinisikan kontrak nilai konteks bahasa untuk komponen anak.
 */
export interface LocaleContextValue {
  locale: Locale;
  setLocale: (nextLocale: Locale) => void;
  toggleLocale: () => void;
  t: I18nDictionary;
}

export const LOCALE_STORAGE_KEY = "agy-visual-office-locale";
const LOCALE_EVENT_NAME = "agy-visual-office-locale-change";

const LocaleContext = createContext<LocaleContextValue | null>(null);
let fallbackMemoryLocale: Locale | null = null;
let isStorageWriteFailed = false;

/**
 * Membaca preferensi bahasa tersimpan dari localStorage secara aman dengan fallback memori sesi saat penyimpanan gagal.
 */
function readStoredLocale(): Locale | null {
  if (typeof window === "undefined") {
    return fallbackMemoryLocale;
  }
  if (isStorageWriteFailed && fallbackMemoryLocale !== null) {
    return fallbackMemoryLocale;
  }
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return isSupportedLocale(stored) ? stored : fallbackMemoryLocale;
  } catch {
    return fallbackMemoryLocale;
  }
}

/**
 * Menyimpan preferensi bahasa pengguna ke localStorage secara aman sambil mencatat status gagal untuk fallback memori.
 */
function writeStoredLocale(nextLocale: Locale): void {
  fallbackMemoryLocale = nextLocale;
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, nextLocale);
    isStorageWriteFailed = false;
  } catch {
    isStorageWriteFailed = true;
  }
}

/**
 * Mendaftarkan listener perubahan bahasa dari penyimpanan lokal lintas tab dan pemicu internal aplikasi.
 */
function subscribeLocaleStore(onStoreChange: () => void): () => void {
  const handleStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === LOCALE_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(LOCALE_EVENT_NAME, onStoreChange);

  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(LOCALE_EVENT_NAME, onStoreChange);
  };
}

/**
 * Membaca preferensi bahasa aktual browser dengan default Bahasa Inggris saat belum ada preferensi tersimpan.
 */
function getClientLocaleSnapshot(): Locale {
  return readStoredLocale() ?? DEFAULT_LOCALE;
}

/**
 * Mengembalikan kode bahasa default yang aman selama proses rendering dan hidrasi di sisi server.
 */
function getServerLocaleSnapshot(): Locale {
  return DEFAULT_LOCALE;
}

/**
 * Membaca preferensi bahasa secara aman untuk kebutuhan komponen fallback tanpa bergantung pada konteks provider.
 */
export function readSafeStoredLocale(): Locale {
  return readStoredLocale() ?? DEFAULT_LOCALE;
}

/**
 * Menyediakan state bahasa antarmuka EN/ID beserta kamus terjemahan dan sinkronisasi atribut lang dokumen HTML.
 */
export function LocaleProvider({
  children,
}: Readonly<{
  children: ReactNode;
}>): ReactNode {
  const locale = useSyncExternalStore(
    subscribeLocaleStore,
    getClientLocaleSnapshot,
    getServerLocaleSnapshot,
  );

  // Menyinkronkan atribut lang pada elemen root HTML setiap kali bahasa aktif berubah.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Menetapkan bahasa antarmuka secara eksplisit dan menyiarkan pembaruan ke seluruh listener.
  const setLocale = useCallback((nextLocale: Locale): void => {
    const normalized = isSupportedLocale(nextLocale) ? nextLocale : DEFAULT_LOCALE;
    writeStoredLocale(normalized);
    window.dispatchEvent(new Event(LOCALE_EVENT_NAME));
  }, []);

  // Mengalihkan bahasa antarmuka antara Inggris dan Indonesia secara stabil lalu menyiarkan pembaruan.
  const toggleLocale = useCallback((): void => {
    const nextLocale: Locale = getClientLocaleSnapshot() === "en" ? "id" : "en";
    writeStoredLocale(nextLocale);
    window.dispatchEvent(new Event(LOCALE_EVENT_NAME));
  }, []);

  // Mememoisasi kamus terjemahan dan objek konteks agar referensi tetap stabil lintas render.
  const dictionary = useMemo<I18nDictionary>(() => getDictionary(locale), [locale]);
  const contextValue = useMemo<LocaleContextValue>(
    () => ({ locale, setLocale, toggleLocale, t: dictionary }),
    [locale, setLocale, toggleLocale, dictionary],
  );

  return <LocaleContext.Provider value={contextValue}>{children}</LocaleContext.Provider>;
}

/**
 * Mengambil bahasa aktif, pengalih bahasa, dan kamus terjemahan dari konteks LocaleProvider.
 */
export function useLocale(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error("useLocale harus dipanggil di dalam LocaleProvider.");
  }
  return context;
}
