import { EN_DICTIONARY } from "@/lib/i18n/en";
import { ID_DICTIONARY } from "@/lib/i18n/id";
import type { I18nDictionary, Locale } from "@/lib/i18n/types";

export type {
  AuthDictionary,
  CommonDictionary,
  DocCodeBlock,
  DocItem,
  DocsDictionary,
  DocSectionCategory,
  DocSubsection,
  DocTable,
  DocTopicSection,
  FloatingDictionary,
  HistoryDictionary,
  HomepageDictionary,
  I18nDictionary,
  InspectorDictionary,
  Locale,
  MonitoringDictionary,
  NavDictionary,
  RuntimeDictionary,
  Scene3dDictionary,
} from "@/lib/i18n/types";

export const DEFAULT_LOCALE: Locale = "en";

const DICTIONARIES: Record<Locale, I18nDictionary> = {
  en: EN_DICTIONARY,
  id: ID_DICTIONARY,
};

const INTL_LOCALES: Record<Locale, "en-US" | "id-ID"> = {
  en: "en-US",
  id: "id-ID",
};

/**
 * Memeriksa apakah nilai masukan merupakan kode bahasa antarmuka yang didukung aplikasi.
 */
export function isSupportedLocale(value: unknown): value is Locale {
  return value === "en" || value === "id";
}

/**
 * Mengembalikan objek kamus i18n lengkap sesuai kode bahasa yang dipilih dengan fallback Bahasa Inggris.
 */
export function getDictionary(locale: Locale): I18nDictionary {
  return DICTIONARIES[locale] ?? EN_DICTIONARY;
}

/**
 * Mengonversi kode bahasa aplikasi menjadi tag lokal standar Intl untuk pemformatan angka dan tanggal.
 */
export function resolveIntlLocale(locale: Locale): "en-US" | "id-ID" {
  return INTL_LOCALES[locale] ?? "en-US";
}

/**
 * Mengisi placeholder berbentuk {namaVariabel} pada string template dengan nilai variabel yang diberikan.
 */
export function formatTemplate(
  template: string,
  vars: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match,
  );
}
