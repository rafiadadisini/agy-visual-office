import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import type { I18nDictionary } from "@/lib/i18n";
import { EN_DICTIONARY } from "@/lib/i18n/en";
import { DASHBOARD_ICONS } from "@/lib/icons";
import type { OfficeAreaId } from "@/lib/three/types";

/**
 * Mendefinisikan pengenal area kantor 3D yang dapat difokuskan oleh kamera.
 */
export type FocusableOfficeAreaId = Exclude<OfficeAreaId, "overview">;

/**
 * Mendefinisikan struktur data opsi area kantor 3D untuk kontrol fokus kamera.
 */
export interface OfficeAreaOption {
  label: string;
  areaId: FocusableOfficeAreaId;
}

/**
 * Mendefinisikan struktur data item navigasi Sidebar.
 */
export interface NavItem {
  label: string;
  href: string;
  icon: IconDefinition;
}

/**
 * Mendefinisikan struktur data grup navigasi Sidebar yang memuat sub-item pemantauan.
 */
export interface NavGroup {
  label: string;
  icon: IconDefinition;
  children: readonly NavItem[];
}

/**
 * Membentuk daftar area visualisasi kantor 3D beserta pengenal preset kamera berdasarkan kamus bahasa aktif.
 */
export function getOfficeAreas(t: I18nDictionary): readonly OfficeAreaOption[] {
  return [
    { label: t.nav.areas.working, areaId: "working" },
    { label: t.nav.areas.server, areaId: "server" },
    { label: t.nav.areas.lounge, areaId: "lounge" },
    { label: t.nav.areas.coridor, areaId: "coridor" },
    { label: t.nav.areas.outdoor, areaId: "outdoor" },
  ];
}

/**
 * Membentuk item navigasi utama menuju halaman Visualisasi 3D berdasarkan kamus bahasa aktif.
 */
export function getHomeNavItem(t: I18nDictionary): NavItem {
  return {
    label: t.nav.home,
    href: "/",
    icon: DASHBOARD_ICONS.scene3d,
  };
}

/**
 * Membentuk grup navigasi Monitoring beserta tiga sub-rute pemantauan real-time berdasarkan kamus bahasa aktif.
 */
export function getMonitoringNavGroup(t: I18nDictionary): NavGroup {
  return {
    label: t.nav.monitoring,
    icon: DASHBOARD_ICONS.monitoringGroup,
    children: [
      {
        label: t.nav.tokenUsage,
        href: "/monitoring/token-usage",
        icon: DASHBOARD_ICONS.tokenUsage,
      },
      {
        label: t.nav.progress,
        href: "/monitoring/progress",
        icon: DASHBOARD_ICONS.progress,
      },
      {
        label: t.nav.logs,
        href: "/monitoring/logs",
        icon: DASHBOARD_ICONS.logs,
      },
    ],
  };
}

/**
 * Membentuk item navigasi menuju halaman riwayat aktivitas workspace berdasarkan kamus bahasa aktif.
 */
export function getHistoryNavItem(t: I18nDictionary): NavItem {
  return {
    label: t.nav.history,
    href: "/history",
    icon: DASHBOARD_ICONS.history,
  };
}

/**
 * Membentuk item navigasi menuju halaman dokumentasi operasional berdasarkan kamus bahasa aktif.
 */
export function getDocsNavItem(t: I18nDictionary): NavItem {
  return {
    label: t.nav.docs,
    href: "/docs",
    icon: DASHBOARD_ICONS.book,
  };
}

// Menyediakan ekspor kompatibilitas statis Bahasa Inggris default sebelum komponen UI bermigrasi di Tahap 2.
export const OFFICE_AREAS: readonly OfficeAreaOption[] = getOfficeAreas(EN_DICTIONARY);
export const HOME_NAV_ITEM: NavItem = getHomeNavItem(EN_DICTIONARY);
export const MONITORING_NAV_GROUP: NavGroup = getMonitoringNavGroup(EN_DICTIONARY);
export const HISTORY_NAV_ITEM: NavItem = getHistoryNavItem(EN_DICTIONARY);
export const DOCS_NAV_ITEM: NavItem = getDocsNavItem(EN_DICTIONARY);
