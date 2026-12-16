import * as THREE from "three";
import { DEFAULT_LOCALE, formatTemplate, getDictionary, type Locale } from "@/lib/i18n";
import type { WorkflowStageId } from "@/lib/runtime/types";
import { AREA_BOUNDS } from "@/lib/three/area";
import { FLOOR_SURFACE_Y } from "@/lib/three/properti";
import { tagBlueprintObject } from "@/lib/three/scene/blueprintNames";
import {
  getSharedBoxGeometry,
  getSharedConeGeometry,
  getSharedCylinderGeometry,
  getSharedPlaneGeometry,
  getSharedSphereGeometry,
  getSharedStandardMaterial,
  markAsSharedAsset,
} from "@/lib/three/sharedAssets";
import type { OfficeWallboardData } from "@/lib/three/types";
import { clearGroup, truncateLabelText } from "@/lib/three/utils";

const dodecahedronPool = new Map<string, THREE.DodecahedronGeometry>();
let sharedLoungeTvScreenMaterial: THREE.MeshStandardMaterial | null = null;

/**
 * Mengambil atau membuat geometri dodecahedron bersama dari cache lokal untuk dedaunan tanaman dan semak.
 */
function getSharedDodecahedronGeometry(radius: number, detail = 0): THREE.DodecahedronGeometry {
  const key = `dodeca:${radius}:${detail}`;
  const cached = dodecahedronPool.get(key);
  if (cached) {
    return cached;
  }
  const geometry = markAsSharedAsset(new THREE.DodecahedronGeometry(radius, detail));
  dodecahedronPool.set(key, geometry);
  return geometry;
}

/**
 * Mengambil atau membuat material layar TV lounge statis bersama dengan dukungan polygonOffset.
 */
function getSharedLoungeTvScreenMaterial(): THREE.MeshStandardMaterial {
  if (!sharedLoungeTvScreenMaterial) {
    sharedLoungeTvScreenMaterial = markAsSharedAsset(
      new THREE.MeshStandardMaterial({
        color: 0xa5f3fc,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.4,
        roughness: 0.22,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
  }
  return sharedLoungeTvScreenMaterial;
}

interface WallboardPhaseStyle {
  bg: string;
  border: string;
  dot: string;
  text: string;
}

const WORKFLOW_WALLBOARD_STAGE_IDS: readonly WorkflowStageId[] = [
  "idle",
  "active",
  "delegating",
  "waiting_input",
  "error",
];

const WORKFLOW_STAGE_ACTIVE_STYLES: Record<WorkflowStageId, WallboardPhaseStyle> = {
  idle: {
    bg: "rgba(148, 163, 184, 0.24)",
    border: "#94a3b8",
    dot: "#cbd5e1",
    text: "#f8fafc",
  },
  active: {
    bg: "rgba(34, 197, 94, 0.28)",
    border: "#4ade80",
    dot: "#4ade80",
    text: "#f0fdf4",
  },
  delegating: {
    bg: "rgba(14, 165, 233, 0.34)",
    border: "#38bdf8",
    dot: "#38bdf8",
    text: "#f8fafc",
  },
  waiting_input: {
    bg: "rgba(245, 158, 11, 0.30)",
    border: "#fbbf24",
    dot: "#fbbf24",
    text: "#fef3c7",
  },
  error: {
    bg: "rgba(239, 68, 68, 0.32)",
    border: "#f87171",
    dot: "#f87171",
    text: "#fef2f2",
  },
};

const WORKFLOW_STAGE_MUTED_STYLE: WallboardPhaseStyle = {
  bg: "rgba(30, 41, 59, 0.75)",
  border: "rgba(71, 85, 105, 0.55)",
  dot: "#64748b",
  text: "#94a3b8",
};

/**
 * Mendefinisikan kontroler modul Dekorasi kantor 3D termasuk pembaruan live wallboard LED working area.
 */
export interface DekorasiSystem {
  group: THREE.Group;
  updateWallboard: (data: OfficeWallboardData) => void;
  setLocale: (locale: Locale) => void;
  dispose: () => void;
}

/**
 * Memeriksa apakah status satu item checklist menandakan langkah sedang berjalan aktif.
 */
function isChecklistItemInProgress(status: string): boolean {
  const normalized = status.trim().toLowerCase();
  return normalized === "in_progress" || normalized === "running" || normalized === "active";
}

/**
 * Menentukan warna badge koneksi pada header wallboard berdasarkan status runtime aktual dan kamus bahasa aktif.
 */
function resolveConnectionBadgeColor(
  status: string,
  badges: {
    connected: string;
    partial: string;
    empty: string;
    disconnected: string;
  },
): { bg: string; text: string; label: string } {
  const normalized = status.trim().toLowerCase();
  if (normalized === "connected") {
    return { bg: "rgba(34, 197, 94, 0.22)", text: "#4ade80", label: badges.connected };
  }
  if (normalized === "partial") {
    return { bg: "rgba(245, 158, 11, 0.22)", text: "#fbbf24", label: badges.partial };
  }
  if (normalized === "empty") {
    return { bg: "rgba(148, 163, 184, 0.22)", text: "#cbd5e1", label: badges.empty };
  }
  return { bg: "rgba(239, 68, 68, 0.25)", text: "#f87171", label: badges.disconnected };
}

/**
 * Membentuk tanda tangan konten wallboard termasuk locale untuk mencegah render ulang CanvasTexture tanpa perubahan.
 */
function buildWallboardSignature(data: OfficeWallboardData, locale: Locale): string {
  const inProgressItems = (data.activeChecklist?.items ?? []).filter((item) =>
    isChecklistItemInProgress(item.status),
  );
  const checklistKey =
    data.activeChecklist && inProgressItems.length > 0
      ? `${data.activeChecklist.title}|${inProgressItems
          .map((item) => `${item.title}:${item.status}`)
          .join(",")}`
      : "none";
  const worksKey = (data.activeWorks ?? [])
    .map((work) => `${work.agentName}:${work.activity}`)
    .join(",");
  const cycleKey = data.workflowCycle
    ? `${data.workflowCycle.active ? "1" : "0"}:${data.workflowCycle.currentStage}:${data.workflowCycle.stageNumber}:${data.workflowCycle.completedStages.join(",")}`
    : "none";
  const manualKey = (data.manualActivityFolders ?? []).join(",");
  return [
    locale,
    data.activeTaskTitle ?? "",
    data.activeAgents,
    data.totalAgents,
    data.connectionStatus,
    data.generatedAtLabel,
    data.pendingFeedbackActive ? "1" : "0",
    worksKey,
    checklistKey,
    cycleKey,
    manualKey,
  ].join("|");
}

const WALLBOARD_CANVAS_WIDTH = 1024;
const WALLBOARD_CANVAS_HEIGHT = 412;

/**
 * Menggambar indikator strip 5 fase aktivitas runtime secara horizontal pada wallboard LED.
 */
function renderWorkflowCycleStrip(
  ctx: CanvasRenderingContext2D,
  width: number,
  data: OfficeWallboardData,
  stageLabels: Record<WorkflowStageId, string>,
): void {
  ctx.fillStyle = "#101b30";
  ctx.beginPath();
  ctx.roundRect(34, 166, width - 68, 40, 10);
  ctx.fill();

  const innerStartX = 44;
  const innerWidth = width - 88;
  const gap = 10;
  const stageCount = WORKFLOW_WALLBOARD_STAGE_IDS.length;
  const pillW = (innerWidth - gap * (stageCount - 1)) / stageCount;
  const pillY = 172;
  const pillH = 28;
  const currentStage = data.workflowCycle?.currentStage ?? null;

  WORKFLOW_WALLBOARD_STAGE_IDS.forEach((stageId, index) => {
    const pillX = innerStartX + index * (pillW + gap);
    const isActive = currentStage === stageId;
    const style = isActive ? WORKFLOW_STAGE_ACTIVE_STYLES[stageId] : WORKFLOW_STAGE_MUTED_STYLE;

    ctx.fillStyle = style.bg;
    ctx.strokeStyle = style.border;
    ctx.lineWidth = isActive ? 2 : 1.2;
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = style.dot;
    ctx.beginPath();
    ctx.arc(pillX + 14, pillY + pillH / 2, 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = style.text;
    ctx.textAlign = "left";
    ctx.font = "700 13px system-ui, -apple-system, sans-serif";
    ctx.fillText(stageLabels[stageId], pillX + 25, pillY + pillH / 2, pillW - 32);
  });
}

/**
 * Menggambar ulang konten wallboard real-time ke canvas LED di dinding utara working area sesuai bahasa aktif.
 */
function renderWallboardCanvas(
  canvas: HTMLCanvasElement,
  data: OfficeWallboardData,
  locale: Locale,
): void {
  const width = WALLBOARD_CANVAS_WIDTH;
  const height = WALLBOARD_CANVAS_HEIGHT;
  if (canvas.width !== width) {
    canvas.width = width;
  }
  if (canvas.height !== height) {
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  const wallboardDict = getDictionary(locale).scene3d.wallboard;

  if (ctx) {
    // Menggambar latar belakang gelap kontras tinggi dengan bingkai aksen status
    ctx.fillStyle = "#0b1220";
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = data.pendingFeedbackActive ? "#f59e0b" : "#0ea5e9";
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, width - 20, height - 20);

    // Menggambar baris header berisi judul wallboard, status koneksi, dan stempel waktu lokal
    ctx.fillStyle = "#111c33";
    ctx.fillRect(14, 14, width - 28, 68);

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = "#38bdf8";
    ctx.font = "700 26px system-ui, -apple-system, sans-serif";
    ctx.fillText(wallboardDict.title, 34, 49, 404);

    const connBadge = resolveConnectionBadgeColor(
      data.connectionStatus,
      wallboardDict.connectionBadges,
    );
    ctx.fillStyle = connBadge.bg;
    ctx.beginPath();
    ctx.roundRect(450, 28, 178, 40, 10);
    ctx.fill();
    ctx.fillStyle = connBadge.text;
    ctx.textAlign = "center";
    ctx.font = "700 20px system-ui, -apple-system, sans-serif";
    ctx.fillText(connBadge.label, 539, 49, 158);

    ctx.textAlign = "right";
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 21px system-ui, -apple-system, sans-serif";
    ctx.fillText(
      truncateLabelText(data.generatedAtLabel || wallboardDict.waitingTime, 26),
      width - 34,
      49,
    );

    const activeWorks = data.activeWorks ?? [];
    const inProgressChecklist = (data.activeChecklist?.items ?? []).filter((item) =>
      isChecklistItemInProgress(item.status),
    );
    const hasOngoingWork = activeWorks.length > 0 || inProgressChecklist.length > 0;

    // Menggambar baris tugas aktif, badge edit manual opsional, dan kartu metrik jumlah agent aktif
    ctx.textAlign = "left";
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 16px system-ui, -apple-system, sans-serif";
    ctx.fillText(wallboardDict.currentWorkHeading, 34, 103);

    const manualFolders = (data.manualActivityFolders ?? []).filter((name) => name.trim().length > 0);
    if (manualFolders.length > 0) {
      const manualText = formatTemplate(wallboardDict.manualEditTemplate, {
        folders: manualFolders.join(", "),
      });
      const manualLabel = truncateLabelText(manualText, 36);
      ctx.font = "700 15px system-ui, -apple-system, sans-serif";
      const badgeWidth = Math.min(460, Math.max(170, Math.ceil(ctx.measureText(manualLabel).width) + 28));
      const badgeX = 732 - badgeWidth;

      ctx.fillStyle = "rgba(245, 158, 11, 0.22)";
      ctx.strokeStyle = "rgba(251, 191, 36, 0.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(badgeX, 90, badgeWidth, 26, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fde047";
      ctx.textAlign = "center";
      ctx.fillText(manualLabel, badgeX + badgeWidth / 2, 103, badgeWidth - 18);
    }

    ctx.textAlign = "left";
    ctx.fillStyle = hasOngoingWork ? "#f8fafc" : "#94a3b8";
    ctx.font = "700 24px system-ui, -apple-system, sans-serif";
    const taskLabel = !hasOngoingWork
      ? wallboardDict.noActiveWork
      : activeWorks.length > 1
        ? truncateLabelText(
            formatTemplate(wallboardDict.multipleActiveWorksTemplate, {
              count: activeWorks.length,
              agents: activeWorks.map((w) => w.agentName).join(", "),
            }),
            56,
          )
        : activeWorks.length === 1
          ? truncateLabelText(
              `${activeWorks[0].agentName}: ${activeWorks[0].activity}`,
              46,
            )
          : truncateLabelText(
              inProgressChecklist[0]?.title ??
                data.activeTaskTitle ??
                wallboardDict.activeWorkFallback,
              46,
            );
    ctx.fillText(taskLabel, 34, 138, 692);

    // Menggambar kartu metrik jumlah agent aktif terhadap total agent di sisi kanan atas
    ctx.fillStyle = "#13223b";
    ctx.beginPath();
    ctx.roundRect(748, 90, 242, 68, 12);
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.4)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 15px system-ui, -apple-system, sans-serif";
    ctx.fillText(wallboardDict.workingAgentsLabel, 869, 109, 220);
    ctx.fillStyle = data.activeAgents > 0 ? "#4ade80" : "#94a3b8";
    ctx.font = "700 26px system-ui, -apple-system, sans-serif";
    ctx.fillText(`${data.activeAgents} / ${data.totalAgents}`, 869, 138);

    // Menggambar baris indikator 5 fase aktivitas runtime
    renderWorkflowCycleStrip(ctx, width, data, wallboardDict.workflowStages);

    // Menggambar panel daftar pekerjaan yang sedang dikerjakan saat ini dalam tata letak multi-kolom
    ctx.fillStyle = "#101b30";
    ctx.beginPath();
    ctx.roundRect(34, 216, width - 68, 174, 12);
    ctx.fill();

    const combinedRows: { label: string; isAgent: boolean }[] = [
      ...activeWorks.map((work) => ({
        label: `${work.agentName}: ${work.activity}`,
        isAgent: true,
      })),
      ...inProgressChecklist.map((item) => ({
        label: formatTemplate(wallboardDict.activeStepTemplate, { title: item.title }),
        isAgent: false,
      })),
    ];

    if (combinedRows.length > 0) {
      ctx.textAlign = "left";
      ctx.fillStyle = "#38bdf8";
      ctx.font = "700 18px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        formatTemplate(wallboardDict.runningActivitiesTemplate, { count: combinedRows.length }),
        54,
        240,
        680,
      );

      // Menghitung kisi kolom dinamis agar seluruh baris aktivitas muat rapi di panel wallboard
      const columns =
        combinedRows.length <= 4
          ? 1
          : combinedRows.length <= 10
            ? 2
            : combinedRows.length <= 18
              ? 3
              : 4;
      const rowsPerCol = Math.ceil(combinedRows.length / columns);
      const rowStep = Math.floor(124 / Math.max(1, rowsPerCol));
      const fontSize = Math.max(11, Math.min(19, Math.floor(rowStep * 0.62)));
      const colGap = columns > 1 ? 18 : 0;
      const colWidth = (width - 108 - colGap * (columns - 1)) / columns;
      const dotRadius = Math.max(3, Math.round(fontSize * 0.28));
      const dotTextGap = Math.max(8, Math.round(fontSize * 0.5));
      const startY = 258 + Math.min(18, Math.floor(rowStep / 2));

      ctx.textAlign = "left";
      ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;

      combinedRows.forEach((row, index) => {
        const col = Math.floor(index / rowsPerCol);
        const rowInCol = index % rowsPerCol;
        const colX = 54 + col * (colWidth + colGap);
        const rowY = startY + rowInCol * rowStep;
        const dotX = colX + dotRadius + 2;
        const textX = dotX + dotRadius + dotTextGap;
        const maxTextWidth = Math.max(40, colX + colWidth - textX);
        const maxChars = Math.max(12, Math.floor(maxTextWidth / (fontSize * 0.54)));

        ctx.fillStyle = row.isAgent ? "#4ade80" : "#38bdf8";
        ctx.beginPath();
        ctx.arc(dotX, rowY, dotRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#f8fafc";
        ctx.fillText(truncateLabelText(row.label, maxChars), textX, rowY, maxTextWidth);
      });
    } else {
      ctx.textAlign = "center";
      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 23px system-ui, -apple-system, sans-serif";
      ctx.fillText(wallboardDict.allAgentsIdle, width / 2, 303, width - 108);
    }
  }
}

/**
 * Membangun satu tanaman pot dalam ruangan prosedural untuk estetika interior kantor.
 */
function createIndoorPlant(x: number, z: number): THREE.Group {
  const plant = tagBlueprintObject(new THREE.Group(), { key: "indoorPlant" });
  plant.position.set(x, FLOOR_SURFACE_Y, z);

  const pot = new THREE.Mesh(
    getSharedCylinderGeometry(0.26, 0.2, 0.42, 12),
    getSharedStandardMaterial({ color: 0xb97a56, roughness: 0.85 }),
  );
  pot.position.y = 0.21;
  pot.castShadow = true;
  plant.add(pot);

  const foliageMat = getSharedStandardMaterial({ color: 0x3f7d45, roughness: 0.8 });
  const baseLeaf = new THREE.Mesh(getSharedDodecahedronGeometry(0.36, 0), foliageMat);
  baseLeaf.position.y = 0.68;
  baseLeaf.castShadow = true;
  plant.add(baseLeaf);

  const topLeaf = new THREE.Mesh(
    getSharedDodecahedronGeometry(0.24, 0),
    getSharedStandardMaterial({ color: 0x529954, roughness: 0.78 }),
  );
  topLeaf.position.set(0.06, 0.98, -0.04);
  topLeaf.castShadow = true;
  plant.add(topLeaf);

  return plant;
}

/**
 * Membangun satu pohon prosedural untuk memperkaya lingkungan outdoor area.
 */
function createOutdoorTree(x: number, z: number, scale = 1): THREE.Group {
  const tree = tagBlueprintObject(new THREE.Group(), { key: "outdoorTree" });
  tree.position.set(x, 0, z);
  tree.scale.setScalar(scale);

  const trunk = new THREE.Mesh(
    getSharedCylinderGeometry(0.22, 0.32, 2.2, 8),
    getSharedStandardMaterial({ color: 0x6f4e37, roughness: 0.9 }),
  );
  trunk.position.y = 1.1;
  trunk.castShadow = true;
  tree.add(trunk);

  const canopyDark = new THREE.Mesh(
    getSharedConeGeometry(1.5, 2.4, 8),
    getSharedStandardMaterial({ color: 0x3b6e3c, roughness: 0.86 }),
  );
  canopyDark.position.y = 2.9;
  canopyDark.castShadow = true;
  tree.add(canopyDark);

  const canopyLight = new THREE.Mesh(
    getSharedConeGeometry(1.15, 1.9, 8),
    getSharedStandardMaterial({ color: 0x4f8a4b, roughness: 0.84 }),
  );
  canopyLight.position.y = 4.1;
  canopyLight.castShadow = true;
  tree.add(canopyLight);

  return tree;
}

/**
 * Membangun satu semak rendah prosedural di sekitar halaman outdoor area.
 */
function createBush(x: number, z: number): THREE.Mesh {
  const bush = tagBlueprintObject(
    new THREE.Mesh(
      getSharedDodecahedronGeometry(0.65, 1),
      getSharedStandardMaterial({ color: 0x4a8247, roughness: 0.9 }),
    ),
    { key: "decorativeBush" },
  );
  bush.position.set(x, 0.36, z);
  bush.scale.set(1.25, 0.72, 1.1);
  bush.castShadow = true;
  bush.receiveShadow = true;
  return bush;
}

/**
 * Membangun satu lampu taman rendah dengan kepala bercahaya lembut di sepanjang jalur outdoor.
 */
function createGardenLamp(x: number, z: number): THREE.Group {
  const lamp = tagBlueprintObject(new THREE.Group(), { key: "gardenLamp" });
  lamp.position.set(x, 0, z);

  const post = new THREE.Mesh(
    getSharedCylinderGeometry(0.06, 0.08, 1.05, 8),
    getSharedStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 }),
  );
  post.position.y = 0.525;
  post.castShadow = true;
  lamp.add(post);

  const bulb = new THREE.Mesh(
    getSharedSphereGeometry(0.13, 10, 10),
    getSharedStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.85,
      roughness: 0.2,
    }),
  );
  bulb.position.y = 1.12;
  lamp.add(bulb);

  return lamp;
}

/**
 * Membangun unit TV dinding ukuran 2x beserta bracket logam tipis pada dinding timur lounge area.
 */
function createLoungeWallTv(wallInnerX: number, z: number): THREE.Group {
  const tv = tagBlueprintObject(new THREE.Group(), { key: "loungeWallTv" });
  tv.position.set(wallInnerX, 0, z);
  tv.rotation.y = -Math.PI / 2;

  const frameWidth = 3.0;
  const frameHeight = 1.36;
  const frameDepth = 0.09;
  const screenWidth = 2.68;
  const screenHeight = 1.08;
  const bracketDepth = 0.05;

  const bracketCenterZ = bracketDepth / 2;
  const frameCenterY = FLOOR_SURFACE_Y + 0.42 + frameHeight / 2;
  const frameCenterZ = bracketDepth + frameDepth / 2;

  const metalMat = getSharedStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.6 });
  const frameMat = getSharedStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.35 });
  const screenMat = getSharedLoungeTvScreenMaterial();

  // Menambahkan dua batang vertikal bracket logam tipis di belakang bingkai TV
  const verticalBarGeom = getSharedBoxGeometry(0.1, 1.2, bracketDepth);
  for (const offsetX of [-0.9, 0.9]) {
    const verticalBar = new THREE.Mesh(verticalBarGeom, metalMat);
    verticalBar.position.set(offsetX, 1.25, bracketCenterZ);
    verticalBar.castShadow = true;
    tv.add(verticalBar);
  }

  // Menambahkan dua palang horizontal bracket logam di belakang bingkai TV
  const horizontalBarGeom = getSharedBoxGeometry(2.1, 0.08, bracketDepth);
  for (const railY of [0.95, 1.65]) {
    const horizontalBar = new THREE.Mesh(horizontalBarGeom, metalMat);
    horizontalBar.position.set(0, railY, bracketCenterZ);
    tv.add(horizontalBar);
  }

  // Menambahkan bingkai utama dan layar TV emissive menghadap ke arah barat (-X) setelah rotasi grup
  const frame = new THREE.Mesh(
    getSharedBoxGeometry(frameWidth, frameHeight, frameDepth),
    frameMat,
  );
  frame.position.set(0, frameCenterY, frameCenterZ);
  frame.castShadow = true;
  tv.add(frame);

  const screen = new THREE.Mesh(getSharedPlaneGeometry(screenWidth, screenHeight), screenMat);
  screen.position.set(0, frameCenterY, frameCenterZ + frameDepth / 2 + 0.008);
  tv.add(screen);

  return tv;
}

/**
 * Membangun LED monitor dinding ukuran 3x beserta tiang penyangga, bracket logam, dan material layar dinamis.
 */
function createWorkingWallLedMonitor(
  x: number,
  wallInnerZ: number,
  wallboardTexture: THREE.CanvasTexture,
): { monitor: THREE.Group; screenMaterial: THREE.MeshBasicMaterial } {
  const monitor = tagBlueprintObject(new THREE.Group(), { key: "workingWallLedMonitor" });

  const frameWidth = 4.5;
  const frameHeight = 2.04;
  const frameDepth = 0.1;
  const screenWidth = 4.02;
  const screenHeight = 1.62;

  const postDepth = 0.08;
  const postHeight = 3.4;
  const postCenterZ = wallInnerZ + postDepth / 2;
  const frameCenterY = FLOOR_SURFACE_Y + 1.51 + frameHeight / 2;
  const frameCenterZ = wallInnerZ + postDepth + frameDepth / 2;

  const metalMat = getSharedStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.6 });
  const frameMat = getSharedStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.35 });
  const screenMaterial = new THREE.MeshBasicMaterial({
    map: wallboardTexture,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // Membuat dua tiang penyangga vertikal dan tapak lantai untuk menopang monitor melewati puncak dinding
  const postGeom = getSharedBoxGeometry(0.14, postHeight, postDepth);
  const basePlateGeom = getSharedBoxGeometry(0.32, 0.04, 0.24);
  for (const offsetX of [-1.35, 1.35]) {
    const post = new THREE.Mesh(postGeom, metalMat);
    post.position.set(x + offsetX, FLOOR_SURFACE_Y + postHeight / 2, postCenterZ);
    post.castShadow = true;
    monitor.add(post);

    const basePlate = new THREE.Mesh(basePlateGeom, metalMat);
    basePlate.position.set(x + offsetX, FLOOR_SURFACE_Y + 0.02, wallInnerZ + 0.12);
    basePlate.receiveShadow = true;
    monitor.add(basePlate);
  }

  // Membangun dua palang bracket horizontal di belakang bingkai LED monitor
  const railGeom = getSharedBoxGeometry(3.2, 0.1, postDepth);
  for (const railY of [2.25, 3.3]) {
    const rail = new THREE.Mesh(railGeom, metalMat);
    rail.position.set(x, railY, postCenterZ);
    monitor.add(rail);
  }

  // Membuat bingkai utama dan panel layar LED monitor dinding 3x
  const frame = new THREE.Mesh(
    getSharedBoxGeometry(frameWidth, frameHeight, frameDepth),
    frameMat,
  );
  frame.position.set(x, frameCenterY, frameCenterZ);
  frame.castShadow = true;
  monitor.add(frame);

  const screen = new THREE.Mesh(
    getSharedPlaneGeometry(screenWidth, screenHeight),
    screenMaterial,
  );
  screen.position.set(x, frameCenterY, frameCenterZ + frameDepth / 2 + 0.008);
  monitor.add(screen);

  return { monitor, screenMaterial };
}

/**
 * Membangun modul Dekorasi kantor 3D meliputi tanaman pot, pohon outdoor, lampu taman, dan LED wallboard real-time.
 */
export function createDekorasi(initialLocale: Locale = DEFAULT_LOCALE): DekorasiSystem {
  const group = new THREE.Group();
  group.name = "Dekorasi";
  let currentLocale: Locale = initialLocale;
  let hasExternalWallboardData = false;

  // Menempatkan tanaman pot dalam ruangan mengikuti batas area terbaru tanpa bertabrakan dengan furnitur
  const indoorPlantCoords: readonly (readonly [number, number])[] = [
    [-9.0, -7.8],
    [7.0, -7.8],
    [7.0, 7.8],
    [15.0, -7.8],
    [15.0, 7.8],
    [31.0, -0.5],
    [8.7, -2.2],
    [13.3, 2.2],
  ];
  for (const [x, z] of indoorPlantCoords) {
    group.add(createIndoorPlant(x, z));
  }

  // Menempatkan pohon di sekeliling outdoor area
  const treeCoords: readonly (readonly [number, number, number])[] = [
    [-27, -16, 1.1],
    [-26, 15, 0.95],
    [-11, -17, 1.0],
    [11, -16, 1.15],
    [37, -15, 1.05],
    [39, 3, 0.9],
    [36, 17, 1.1],
    [-19, 18, 0.95],
  ];
  for (const [x, z, scale] of treeCoords) {
    group.add(createOutdoorTree(x, z, scale));
  }

  // Menempatkan semak hias di sisi luar bangunan dan celah utara koridor
  const bushCoords: readonly (readonly [number, number])[] = [
    [9.4, -6.2],
    [12.6, -6.2],
    [-20.2, -3.2],
    [-20.2, 3.8],
    [34.2, -3.6],
    [34.2, 4.4],
  ];
  for (const [x, z] of bushCoords) {
    group.add(createBush(x, z));
  }

  // Menempatkan lampu taman di sepanjang tepi jalur depan outdoor
  for (const x of [-16, -5, 7, 19, 30]) {
    group.add(createGardenLamp(x, 14.2));
  }

  // Menambahkan LED monitor dinding ukuran 3x di working area dan TV dinding ukuran 2x di sisi timur lounge area
  const workingNorthWallInnerZ = AREA_BOUNDS.working.minZ + 0.11;
  const loungeEastWallInnerX = AREA_BOUNDS.lounge.maxX - 0.11;

  const wallboardCanvas = document.createElement("canvas");
  wallboardCanvas.width = WALLBOARD_CANVAS_WIDTH;
  wallboardCanvas.height = WALLBOARD_CANVAS_HEIGHT;

  const initialWallboardData: OfficeWallboardData = {
    activeTaskTitle: null,
    activeAgents: 0,
    totalAgents: 0,
    connectionStatus: "empty",
    generatedAtLabel: getDictionary(currentLocale).scene3d.wallboard.connecting,
    activeChecklist: null,
    pendingFeedbackActive: false,
  };
  let lastWallboardData: OfficeWallboardData = initialWallboardData;
  renderWallboardCanvas(wallboardCanvas, initialWallboardData, currentLocale);

  const wallboardTexture = new THREE.CanvasTexture(wallboardCanvas);
  wallboardTexture.colorSpace = THREE.SRGBColorSpace;
  wallboardTexture.minFilter = THREE.LinearFilter;
  wallboardTexture.magFilter = THREE.LinearFilter;
  wallboardTexture.generateMipmaps = false;
  wallboardTexture.needsUpdate = true;

  const wallLed = createWorkingWallLedMonitor(
    AREA_BOUNDS.working.centerX,
    workingNorthWallInnerZ,
    wallboardTexture,
  );
  group.add(wallLed.monitor);
  group.add(createLoungeWallTv(loungeEastWallInnerX, 4.2));

  let lastWallboardSignature: string | null = buildWallboardSignature(
    initialWallboardData,
    currentLocale,
  );

  /**
   * Memperbarui tekstur CanvasTexture layar LED dinding working area in-place hanya saat signature konten berubah.
   */
  const updateWallboard = (data: OfficeWallboardData): void => {
    hasExternalWallboardData = true;
    lastWallboardData = data;
    const nextSignature = buildWallboardSignature(data, currentLocale);
    if (nextSignature === lastWallboardSignature) {
      return;
    }
    lastWallboardSignature = nextSignature;

    renderWallboardCanvas(wallboardCanvas, data, currentLocale);
    wallboardTexture.needsUpdate = true;
  };

  /**
   * Memperbarui teks wallboard LED saat bahasa antarmuka berubah tanpa membangun ulang mesh dinding.
   */
  const setLocale = (locale: Locale): void => {
    if (currentLocale === locale) {
      return;
    }
    currentLocale = locale;
    if (!hasExternalWallboardData) {
      lastWallboardData = {
        ...lastWallboardData,
        generatedAtLabel: getDictionary(locale).scene3d.wallboard.connecting,
      };
    }
    const nextSignature = buildWallboardSignature(lastWallboardData, currentLocale);
    if (nextSignature === lastWallboardSignature) {
      return;
    }
    lastWallboardSignature = nextSignature;
    renderWallboardCanvas(wallboardCanvas, lastWallboardData, currentLocale);
    wallboardTexture.needsUpdate = true;
  };

  /**
   * Membebaskan tekstur aktif wallboard dan seluruh geometri serta material modul Dekorasi.
   */
  const dispose = (): void => {
    lastWallboardSignature = null;
    wallboardTexture.dispose();
    wallLed.screenMaterial.map = null;
    clearGroup(group);
  };

  return { group, updateWallboard, setLocale, dispose };
}
