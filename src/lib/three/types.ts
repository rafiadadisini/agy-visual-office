import type { Locale } from "@/lib/i18n";
import type {
  WorkflowCycleState,
  WorkspaceFolderKind,
  WorkspaceGitSummary,
} from "@/lib/runtime/types";

/**
 * Mendefinisikan status operasional agent untuk penempatan avatar pada scene 3D.
 */
export type OfficeAgentStatus = "active" | "idle";

/**
 * Mendefinisikan kondisi kesehatan operasional agent untuk indikator alert visual 3D.
 */
export type OfficeAgentHealthState = "normal" | "error" | "killed";

/**
 * Mendefinisikan jenis interaksi aktif antar-agent untuk animasi kunjungan avatar 3D.
 */
export type OfficeAgentInteractionKind = "delegation" | "message";

/**
 * Mendefinisikan data interaksi aktif antara agent pengirim dan agent penerima.
 */
export interface OfficeAgentInteraction {
  targetAgentId: string;
  kind: OfficeAgentInteractionKind;
  summary: string;
  timestamp: string;
}

/**
 * Mendefinisikan klasifikasi hirarki kategori agent sesuai standar operasional AGENTS.md.
 */
export type OfficeAgentTier = "utama" | "orkestrator" | "pengawas" | "spesialis" | "otomatis";

/**
 * Mendefinisikan kategori aktivitas teknis agent untuk visualisasi warna monitor dan variasi pose kerja.
 */
export type OfficeAgentActivityKind =
  | "idle"
  | "coding"
  | "reading"
  | "terminal"
  | "orchestrating"
  | "researching"
  | "thinking";

/**
 * Mendefinisikan variasi aktivitas santai prosedural untuk avatar berstatus idle di lounge area.
 */
export type IdleActivityType =
  | "drinking_coffee"
  | "sitting_sofa"
  | "reading_book"
  | "playing_game"
  | "eating"
  | "using_pantry"
  | "walking_lounge";

/**
 * Mendefinisikan struktur data input agent untuk dirender sebagai avatar 3D.
 */
export interface OfficeAgentInput {
  id: string;
  name: string;
  nickname?: string | null;
  status: OfficeAgentStatus;
  healthState?: OfficeAgentHealthState;
  role?: string;
  tier?: OfficeAgentTier;
  currentActivity?: string | null;
  activityKind?: OfficeAgentActivityKind;
  activeInteraction?: OfficeAgentInteraction | null;
  undeliveredCount?: number;
  targetFolder?: string | null;
}

/**
 * Mendefinisikan satu item langkah checklist untuk dirender pada LED wallboard working area.
 */
export interface OfficeWallboardChecklistItem {
  title: string;
  status: string;
}

/**
 * Mendefinisikan satu item pekerjaan agent aktif pada panel daftar kerja live wallboard.
 */
export interface OfficeWallboardWorkItem {
  agentName: string;
  activity: string;
}

/**
 * Mendefinisikan data live wallboard untuk layar LED dinding working area dan indikator feedback.
 */
export interface OfficeWallboardData {
  activeTaskTitle: string | null;
  activeAgents: number;
  totalAgents: number;
  connectionStatus: string;
  generatedAtLabel: string;
  activeWorks?: readonly OfficeWallboardWorkItem[];
  activeChecklist: {
    title: string;
    items: readonly OfficeWallboardChecklistItem[];
  } | null;
  pendingFeedbackActive: boolean;
  workflowCycle?: WorkflowCycleState;
  manualActivityFolders?: readonly string[];
}

/**
 * Mendefinisikan struktur data input subagent sementara (efemeral) untuk dirender sebagai avatar semi-transparan.
 */
export interface OfficeEphemeralSubagentInput {
  id: string;
  agentType: string;
  label: string;
  parentAgentId: string | null;
  activityKind: OfficeAgentActivityKind;
  currentActivity: string | null;
  targetFolder: string | null;
  healthState: OfficeAgentHealthState;
}

/**
 * Mendefinisikan struktur data input folder workspace untuk dirender sebagai rak server 3D.
 */
export interface OfficeServerFolderInput {
  name: string;
  itemCount?: number;
  kind?: WorkspaceFolderKind;
  git?: WorkspaceGitSummary;
  manualActivityActive?: boolean;
  lastActivitySource?: "agent" | "manual" | null;
  lastActivitySummary?: string | null;
}

/**
 * Mendefinisikan pengenal area kantor 3D untuk navigasi fokus kamera.
 */
export type OfficeAreaId =
  | "overview"
  | "working"
  | "server"
  | "lounge"
  | "coridor"
  | "outdoor";

/**
 * Mendefinisikan mode tur kamera otomatis pada scene 3D.
 */
export type CameraTourMode = "none" | "auto_follow" | "active_only";

/**
 * Mendefinisikan mode tema visual untuk pencahayaan dan latar belakang scene 3D.
 */
export type SceneThemeMode = "light" | "dark";

/**
 * Mendefinisikan batas koordinat persegi panjang sebuah area pada bidang XZ.
 */
export interface AreaBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
}

/**
 * Mendefinisikan konfigurasi posisi kamera dan titik fokus untuk setiap area kantor.
 */
export interface AreaCameraPreset {
  position: readonly [number, number, number];
  target: readonly [number, number, number];
}

/**
 * Mendefinisikan posisi dan orientasi slot penempatan avatar atau properti.
 */
export interface SceneSlot {
  x: number;
  y: number;
  z: number;
  rotationY: number;
  deskScale?: number;
  deskInputZ?: number;
}

/**
 * Menyimpan status pergeseran posisi dan kedalaman klik mouse meja kerja pada ruang lokal unit meja.
 */
export interface DeskMouseMotionState {
  offsetX: number;
  offsetZ: number;
  clickDepth: number;
}

/**
 * Mendefinisikan persegi pembatas 2D pada bidang XZ untuk halangan furnitur, dinding, dan rak.
 */
export interface ObstacleRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Mendefinisikan data inspeksi titik dan sel grid saat Mode Blueprint aktif pada scene 3D.
 */
export interface BlueprintInspectionData {
  cellCode: string;
  colIndex: number;
  rowIndex: number;
  x: number;
  y: number;
  z: number;
  areaName: string;
  objectName: string;
  isPinned: boolean;
}

/**
 * Mendefinisikan kategori rute pergerakan agent yang divisualisasikan pada Mode Blueprint.
 */
export type BlueprintAgentRouteKind = "transition" | "visit" | "lounge_walk";

/**
 * Mendefinisikan data lintasan rute aktif satu agent pada bidang XZ untuk overlay Mode Blueprint.
 */
export interface BlueprintAgentRoute {
  agentId: string;
  agentName: string;
  kind: BlueprintAgentRouteKind;
  points: readonly { x: number; z: number }[];
}

/**
 * Mendefinisikan opsi inisialisasi controller scene kantor 3D.
 */
export interface OfficeSceneOptions {
  theme?: SceneThemeMode;
  locale?: Locale;
  onTargetAgentChange?: (agentId: string | null) => void;
  onTourModeChange?: (enabled: boolean) => void;
  onBlueprintInspect?: (data: BlueprintInspectionData | null) => void;
  onSelectAgent?: (agentId: string) => void;
  onSelectServerRack?: (folderName: string) => void;
  onContextStatusChange?: (lost: boolean) => void;
}
