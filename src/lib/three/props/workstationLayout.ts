import { FLOOR_SURFACE_Y } from "@/lib/three/area";
import type {
  OfficeAgentInput,
  OfficeAgentTier,
  OfficeServerFolderInput,
  SceneSlot,
} from "@/lib/three/types";
import { DESK_INPUT_OFFSET_Z } from "@/lib/three/workstationProps";

/**
 * Menetapkan zona koordinat aman di working area yang bebas dari dinding, LED monitor utara, dan pot tanaman sudut.
 */
export const WORKSTATION_SAFE_BOUNDS = {
  minX: -8.4,
  maxX: 6.2,
  minZ: -6.8,
  maxZ: 7.0,
} as const;

/**
 * Menyediakan label tampilan ringkas untuk setiap kategori hirarki agent pada penamaan objek 3D.
 */
export const AGENT_TIER_LABELS: Record<OfficeAgentTier, string> = {
  utama: "Utama",
  orkestrator: "Orkestrator",
  pengawas: "Pengawas",
  spesialis: "Spesialis",
  otomatis: "Otomatis",
};

/**
 * Mendefinisikan spesifikasi geometri dasar unit meja kerja dan kursi pada skala 1.0.
 */
export interface WorkstationGeometrySpec {
  deskWidth: number;
  deskDepth: number;
  deskOffset: number;
  chairBackDepth: number;
  totalDepth: number;
}

/**
 * Menetapkan dimensi dasar unit meja pimpinan pada skala penuh.
 */
export const EXECUTIVE_DESK_SPEC: WorkstationGeometrySpec = {
  deskWidth: 2.15,
  deskDepth: 1.0,
  deskOffset: 0.86,
  chairBackDepth: 0.28,
  totalDepth: 1.64,
};

/**
 * Menetapkan dimensi dasar unit meja standar pada skala penuh.
 */
export const STANDARD_DESK_SPEC: WorkstationGeometrySpec = {
  deskWidth: 1.9,
  deskDepth: 0.95,
  deskOffset: 0.83,
  chairBackDepth: 0.28,
  totalDepth: 1.60,
};

const MIN_UNIT_SCALE = 0.62;
const MIN_ALLOWED_UNIT_SCALE = 0.35;
const MAX_UNIT_SCALE = 1.0;
const MIN_COL_GAP_BASE = 0.36;
const MAX_COL_GAP_BASE = 1.15;
const MIN_ROW_GAP_BASE = 0.34;
const MAX_ROW_GAP = 1.35;

/**
 * Mendefinisikan satu baris rencana tata letak meja kerja sebelum proyeksi koordinat dunia.
 */
interface WorkstationRowPlan {
  zone: "utama" | "komando" | "spesialis" | "otomatis";
  facingSouth: boolean;
  spec: WorkstationGeometrySpec;
  agents: readonly OfficeAgentInput[];
}

/**
 * Mendefinisikan hasil perencanaan posisi, skala, dan batas spasial satu unit meja kerja dalam layout hirarki.
 */
export interface WorkstationLayoutItem {
  agentId: string;
  agentName: string;
  nickname?: string | null;
  tier: OfficeAgentTier;
  tierLabel: string;
  slot: SceneSlot;
  facingSouth: boolean;
  unitScale: number;
  deskWidth: number;
  deskDepth: number;
  bounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
}

/**
 * Menetapkan urutan prioritas tier agent saat kapasitas meja kerja mencapai batas skala minimum.
 */
const TIER_PRIORITY_ORDER: Record<OfficeAgentTier, number> = {
  utama: 0,
  orkestrator: 1,
  pengawas: 2,
  spesialis: 3,
  otomatis: 4,
};

/**
 * Menetapkan data agent utama cadangan agar scene selalu memiliki minimal satu meja kerja.
 */
const FALLBACK_PRIMARY_AGENT: OfficeAgentInput = {
  id: "coordinator-agent",
  name: "coordinator-agent",
  nickname: null,
  status: "idle",
  tier: "utama",
};

/**
 * Menormalisasi nama atau path folder target menjadi kunci nama folder root berhuruf kecil.
 */
export function normalizeFolderKey(raw: string): string {
  const cleaned = raw.trim().replace(/^\.?\//, "");
  const rootSegment = cleaned.split("/")[0] ?? "";
  return rootSegment.trim().toLowerCase();
}

/**
 * Mengembalikan kategori hirarki tervalidasi untuk agent dengan nilai default spesialis.
 */
export function resolveAgentTier(agent: OfficeAgentInput): OfficeAgentTier {
  return agent.tier ?? "spesialis";
}

/**
 * Memecah daftar agent menjadi beberapa baris seimbang berdasarkan jumlah kolom maksimum.
 */
function chunkAgentsBalanced(
  items: readonly OfficeAgentInput[],
  maxColumns: number,
): OfficeAgentInput[][] {
  if (items.length === 0) {
    return [];
  }
  const safeMaxCols = Math.max(1, maxColumns);
  const rowCount = Math.ceil(items.length / safeMaxCols);
  const baseSize = Math.floor(items.length / rowCount);
  const remainder = items.length % rowCount;
  const rows: OfficeAgentInput[][] = [];
  let cursor = 0;

  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const size = baseSize + (rowIndex < remainder ? 1 : 0);
    rows.push(items.slice(cursor, cursor + size));
    cursor += size;
  }
  return rows;
}

/**
 * Menghitung skala unit maksimum agar seluruh rencana baris muat presisi di dalam batas aman working area.
 */
function computeFitScaleForRows(rows: readonly WorkstationRowPlan[]): number {
  const safeWidth = WORKSTATION_SAFE_BOUNDS.maxX - WORKSTATION_SAFE_BOUNDS.minX;
  const safeDepth = WORKSTATION_SAFE_BOUNDS.maxZ - WORKSTATION_SAFE_BOUNDS.minZ;

  let maxScaleX = MAX_UNIT_SCALE;
  for (const row of rows) {
    const colCount = row.agents.length;
    const requiredWidth =
      colCount * row.spec.deskWidth + Math.max(0, colCount - 1) * MIN_COL_GAP_BASE;
    if (requiredWidth > 0) {
      maxScaleX = Math.min(maxScaleX, safeWidth / requiredWidth);
    }
  }

  let totalDepthBase = 0;
  let totalGapWeight = 0;
  for (let i = 0; i < rows.length; i += 1) {
    totalDepthBase += rows[i].spec.totalDepth;
    if (i > 0) {
      totalGapWeight += rows[i].zone !== rows[i - 1].zone ? 1.45 : 1.0;
    }
  }

  const requiredDepth = totalDepthBase + totalGapWeight * MIN_ROW_GAP_BASE;
  const maxScaleZ = requiredDepth > 0 ? safeDepth / requiredDepth : MAX_UNIT_SCALE;
  return Math.min(MAX_UNIT_SCALE, maxScaleX, maxScaleZ);
}

/**
 * Mencari konfigurasi rencana baris dan skala terbaik untuk daftar agent pada batas aman working area.
 */
function planBestWorkstationRows(agents: readonly OfficeAgentInput[]): {
  rows: WorkstationRowPlan[];
  bestFitScale: number;
} {
  const utamaAgents: OfficeAgentInput[] = [];
  const orkestratorAgents: OfficeAgentInput[] = [];
  const pengawasAgents: OfficeAgentInput[] = [];
  const spesialisAgents: OfficeAgentInput[] = [];
  const otomatisAgents: OfficeAgentInput[] = [];

  for (const agent of agents) {
    const tier = resolveAgentTier(agent);
    if (tier === "utama") {
      utamaAgents.push(agent);
    } else if (tier === "orkestrator") {
      orkestratorAgents.push(agent);
    } else if (tier === "pengawas") {
      pengawasAgents.push(agent);
    } else if (tier === "otomatis") {
      otomatisAgents.push(agent);
    } else {
      spesialisAgents.push(agent);
    }
  }

  const komandoAgents = [...orkestratorAgents, ...pengawasAgents];
  const fixedNonSpecMaxCols = 6;

  /**
   * Menyusun daftar rencana baris lengkap untuk satu kandidat jumlah kolom pada zona spesialis.
   */
  const buildRowPlans = (specColumns: number): WorkstationRowPlan[] => {
    const plans: WorkstationRowPlan[] = [];
    for (const chunk of chunkAgentsBalanced(utamaAgents, fixedNonSpecMaxCols)) {
      plans.push({ zone: "utama", facingSouth: true, spec: EXECUTIVE_DESK_SPEC, agents: chunk });
    }
    for (const chunk of chunkAgentsBalanced(komandoAgents, fixedNonSpecMaxCols)) {
      plans.push({ zone: "komando", facingSouth: true, spec: EXECUTIVE_DESK_SPEC, agents: chunk });
    }
    for (const chunk of chunkAgentsBalanced(spesialisAgents, specColumns)) {
      plans.push({ zone: "spesialis", facingSouth: false, spec: STANDARD_DESK_SPEC, agents: chunk });
    }
    for (const chunk of chunkAgentsBalanced(otomatisAgents, fixedNonSpecMaxCols)) {
      plans.push({ zone: "otomatis", facingSouth: false, spec: STANDARD_DESK_SPEC, agents: chunk });
    }
    return plans;
  };

  let bestRows = buildRowPlans(Math.max(1, Math.min(spesialisAgents.length, 6)));
  let bestFitScale = computeFitScaleForRows(bestRows);

  if (spesialisAgents.length > 1) {
    const maxCandidateCols = Math.min(spesialisAgents.length, 10);
    let bestScore = -1;
    for (let cols = 1; cols <= maxCandidateCols; cols += 1) {
      const candidateRows = buildRowPlans(cols);
      const fitScale = computeFitScaleForRows(candidateRows);
      const specRowCount = Math.ceil(spesialisAgents.length / cols);
      const balancePenalty = cols === 1 && spesialisAgents.length > 2 ? 0.08 : 0;
      const densityBonus = fitScale >= MIN_UNIT_SCALE ? 0.02 / specRowCount : 0;
      const score = fitScale + densityBonus - balancePenalty;

      if (score > bestScore) {
        bestScore = score;
        bestRows = candidateRows;
        bestFitScale = fitScale;
      }
    }
  }

  return { rows: bestRows, bestFitScale };
}

/**
 * Menghitung tata letak meja kerja 3D berbasis hirarki agent dan menyediakan fallback satu meja agent utama saat daftar kosong.
 */
export function computeHierarchicalWorkstationLayout(
  agents: readonly OfficeAgentInput[],
): WorkstationLayoutItem[] {
  // Menggunakan agent utama cadangan saat daftar agent kosong agar satu meja kerja tetap terpasang
  const effectiveAgents = agents.length === 0 ? [FALLBACK_PRIMARY_AGENT] : agents;

  let planned = planBestWorkstationRows(effectiveAgents);

  // Membatasi jumlah meja kerja saat kepadatan ekstrem membuat skala turun di bawah batas minimum 0.35
  if (planned.bestFitScale < MIN_ALLOWED_UNIT_SCALE && effectiveAgents.length > 1) {
    const prioritized = [...effectiveAgents].sort(
      (a, b) => TIER_PRIORITY_ORDER[resolveAgentTier(a)] - TIER_PRIORITY_ORDER[resolveAgentTier(b)],
    );
    let low = 1;
    let high = prioritized.length - 1;
    let bestFittingPlan = planBestWorkstationRows(prioritized.slice(0, 1));

    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const candidate = planBestWorkstationRows(prioritized.slice(0, mid));
      if (candidate.bestFitScale >= MIN_ALLOWED_UNIT_SCALE) {
        bestFittingPlan = candidate;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    planned = bestFittingPlan;
  }

  const { rows: bestRows, bestFitScale } = planned;

  // Menjaga skala di rentang nyaman [0.62, 1.0] dan tetap >= 0.35 tanpa melampaui batas ruangan
  const unitScale =
    bestFitScale >= MIN_UNIT_SCALE
      ? Math.min(MAX_UNIT_SCALE, bestFitScale)
      : Math.max(MIN_ALLOWED_UNIT_SCALE, bestFitScale);

  const safeWidth = WORKSTATION_SAFE_BOUNDS.maxX - WORKSTATION_SAFE_BOUNDS.minX;
  const safeDepth = WORKSTATION_SAFE_BOUNDS.maxZ - WORKSTATION_SAFE_BOUNDS.minZ;
  const safeCenterX = (WORKSTATION_SAFE_BOUNDS.minX + WORKSTATION_SAFE_BOUNDS.maxX) / 2;
  const safeCenterZ = (WORKSTATION_SAFE_BOUNDS.minZ + WORKSTATION_SAFE_BOUNDS.maxZ) / 2;

  // Menghitung distribusi posisi Z tiap baris dengan jarak antar zona yang lebih lega
  const rowDepths = bestRows.map((row) => row.spec.totalDepth * unitScale);
  const gapWeights: number[] = [];
  for (let i = 1; i < bestRows.length; i += 1) {
    gapWeights.push(bestRows[i].zone !== bestRows[i - 1].zone ? 1.45 : 1.0);
  }

  const totalRowsDepth = rowDepths.reduce((sum, depth) => sum + depth, 0);
  const totalGapWeight = gapWeights.reduce((sum, weight) => sum + weight, 0);
  const remainingZ = Math.max(0, safeDepth - totalRowsDepth);
  const gapUnit =
    totalGapWeight > 0 ? Math.min(remainingZ / totalGapWeight, MAX_ROW_GAP) : 0;
  const usedDepth = totalRowsDepth + totalGapWeight * gapUnit;
  let currentZ = safeCenterZ - usedDepth / 2;

  const layoutItems: WorkstationLayoutItem[] = [];

  bestRows.forEach((row, rowIndex) => {
    const rowDepth = rowDepths[rowIndex];
    const rowMinZ = currentZ;
    const rowMaxZ = currentZ + rowDepth;
    const itemWidth = row.spec.deskWidth * unitScale;
    const itemDeskDepth = row.spec.deskDepth * unitScale;
    const count = row.agents.length;

    const remainingX = Math.max(0, safeWidth - count * itemWidth);
    const gapX =
      count > 1
        ? Math.min(remainingX / (count - 1), MAX_COL_GAP_BASE * unitScale)
        : 0;
    const rowUsedWidth = count * itemWidth + Math.max(0, count - 1) * gapX;
    const startX = safeCenterX - rowUsedWidth / 2 + itemWidth / 2;

    const chairBack = row.spec.chairBackDepth * unitScale;
    const slotZ = row.facingSouth ? rowMinZ + chairBack : rowMaxZ - chairBack;
    const rotationY = row.facingSouth ? 0 : Math.PI;
    const deskInputZ = (row.spec.deskOffset - DESK_INPUT_OFFSET_Z) * unitScale;

    row.agents.forEach((agent, colIndex) => {
      const tier = resolveAgentTier(agent);
      const x = startX + colIndex * (itemWidth + gapX);
      layoutItems.push({
        agentId: agent.id,
        agentName: agent.name,
        nickname: agent.nickname ?? null,
        tier,
        tierLabel: AGENT_TIER_LABELS[tier],
        slot: { x, y: FLOOR_SURFACE_Y, z: slotZ, rotationY, deskScale: unitScale, deskInputZ },
        facingSouth: row.facingSouth,
        unitScale,
        deskWidth: itemWidth,
        deskDepth: itemDeskDepth,
        bounds: {
          minX: x - itemWidth / 2,
          maxX: x + itemWidth / 2,
          minZ: rowMinZ,
          maxZ: rowMaxZ,
        },
      });
    });

    const nextGap = rowIndex < gapWeights.length ? gapWeights[rowIndex] * gapUnit : 0;
    currentZ = rowMaxZ + nextGap;
  });

  return layoutItems;
}

/**
 * Membentuk tanda tangan ringkas daftar agent beserta fallback satu meja utama untuk mencegah rebuild tanpa perubahan data.
 */
export function buildWorkstationsSignature(agents: readonly OfficeAgentInput[]): string {
  if (agents.length === 0) {
    return "__fallback_primary__";
  }
  return agents
    .map((agent) => `${agent.id}|${resolveAgentTier(agent)}|${agent.name}|${agent.nickname ?? ""}`)
    .join(";");
}

/**
 * Membentuk tanda tangan ringkas daftar folder workspace beserta kategori, status Git, dan edit manual untuk mencegah rebuild tanpa perubahan data.
 */
export function buildFoldersSignature(folders: readonly OfficeServerFolderInput[]): string {
  return folders
    .map((folder) =>
      [
        folder.name,
        folder.itemCount ?? "",
        folder.kind ?? "",
        folder.git?.isRepo ? "1" : "0",
        folder.git?.branch ?? "",
        folder.git?.isDirty ? "1" : "0",
        folder.git?.dirtyCount ?? 0,
        folder.manualActivityActive ? "1" : "0",
      ].join("|"),
    )
    .join(";");
}
