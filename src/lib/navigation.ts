import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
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
 * Menyediakan daftar tunggal area visualisasi kantor 3D beserta pengenal preset kamera untuk kontrol fokus area.
 */
export const OFFICE_AREAS: readonly OfficeAreaOption[] = [
  { label: "Working Area", areaId: "working" },
  { label: "Server Area", areaId: "server" },
  { label: "Lounge Area", areaId: "lounge" },
  { label: "Coridor", areaId: "coridor" },
  { label: "Outdoor Area", areaId: "outdoor" },
];

/**
 * Menyediakan item navigasi utama menuju halaman Visualisasi 3D.
 */
export const HOME_NAV_ITEM: NavItem = {
  label: "Homepage 3D",
  href: "/",
  icon: DASHBOARD_ICONS.scene3d,
};

/**
 * Menyediakan grup navigasi Monitoring beserta tiga sub-rute pemantauan real-time.
 */
export const MONITORING_NAV_GROUP: NavGroup = {
  label: "Monitoring",
  icon: DASHBOARD_ICONS.monitoringGroup,
  children: [
    {
      label: "Token Usage",
      href: "/monitoring/token-usage",
      icon: DASHBOARD_ICONS.tokenUsage,
    },
    {
      label: "Progress",
      href: "/monitoring/progress",
      icon: DASHBOARD_ICONS.progress,
    },
    {
      label: "Logs",
      href: "/monitoring/logs",
      icon: DASHBOARD_ICONS.logs,
    },
  ],
};

/**
 * Menyediakan item navigasi menuju halaman riwayat aktivitas workspace.
 */
export const HISTORY_NAV_ITEM: NavItem = {
  label: "History",
  href: "/history",
  icon: DASHBOARD_ICONS.history,
};
