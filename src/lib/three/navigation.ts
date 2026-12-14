import { AREA_BOUNDS } from "@/lib/three/area";
import { LOUNGE_ACTIVITY_SLOTS } from "@/lib/three/properti";
import type { ObstacleRect } from "@/lib/three/types";

/**
 * Mendefinisikan titik koordinat 2D pada bidang XZ untuk rute navigasi avatar.
 */
export interface NavPoint2D {
  x: number;
  z: number;
}

const CELL_SIZE = 0.5;
const AVATAR_RADIUS = 0.28;
const GRID_MIN_X = -20;
const GRID_MAX_X = 32;
const GRID_MIN_Z = -9;
const GRID_MAX_Z = 9;
const GRID_COLS = Math.round((GRID_MAX_X - GRID_MIN_X) / CELL_SIZE);
const GRID_ROWS = Math.round((GRID_MAX_Z - GRID_MIN_Z) / CELL_SIZE);

/**
 * Membangun daftar halangan statis dari partisi ruangan, furnitur lounge, dan pot tanaman.
 */
function buildStaticObstacles(): ObstacleRect[] {
  const obstacles: ObstacleRect[] = [
    // Partisi kaca antara server dan working (x = -10) dengan pintu terbuka di z: [-2.2, 2.2]
    { minX: -10.15, maxX: -9.85, minZ: -9.0, maxZ: -2.2 },
    { minX: -10.15, maxX: -9.85, minZ: 2.2, maxZ: 9.0 },
    // Dinding pemisah working-coridor (x = 8) dengan bukaan lorong di z: [-3, 3]
    { minX: 7.85, maxX: 8.15, minZ: -9.0, maxZ: -3.0 },
    { minX: 7.85, maxX: 8.15, minZ: 3.0, maxZ: 9.0 },
    // Dinding pemisah coridor-lounge (x = 14) dengan bukaan lorong di z: [-3, 3]
    { minX: 13.85, maxX: 14.15, minZ: -9.0, maxZ: -3.0 },
    { minX: 13.85, maxX: 14.15, minZ: 3.0, maxZ: 9.0 },
    // Menempatkan halangan sofa lounge dan meja kopi pada zona timur selatan lounge
    { minX: 25.85, maxX: 26.95, minZ: 2.4, maxZ: 6.0 },
    { minX: 28.05, maxX: 29.25, minZ: 3.05, maxZ: 5.35 },
    // Rak buku utara lounge
    { minX: 26.3, maxX: 28.9, minZ: -8.9, maxZ: -8.3 },
    // Menempatkan halangan kabinet TV dan TV game pada zona barat utara lounge
    { minX: 17.85, maxX: 20.55, minZ: -8.85, maxZ: -8.1 },
    // Menempatkan halangan beanbag game pada zona barat utara lounge
    { minX: 18.12, maxX: 18.88, minZ: -5.83, maxZ: -5.07 },
    { minX: 19.52, maxX: 20.28, minZ: -5.83, maxZ: -5.07 },
    // Pantry barat daya lounge
    { minX: 14.11, maxX: 14.9, minZ: 3.15, maxZ: 6.45 },
    // Meja makan lounge
    { minX: 17.5, maxX: 20.1, minZ: 3.75, maxZ: 5.05 },
  ];

  // 4 tempat duduk area baca
  for (const seat of LOUNGE_ACTIVITY_SLOTS.reading_book) {
    obstacles.push({
      minX: seat.x - 0.4,
      maxX: seat.x + 0.4,
      minZ: seat.z - 0.32,
      maxZ: seat.z + 0.32,
    });
  }

  // 6 kursi makan lounge
  for (const chair of LOUNGE_ACTIVITY_SLOTS.eating) {
    obstacles.push({
      minX: chair.x - 0.25,
      maxX: chair.x + 0.25,
      minZ: chair.z - 0.25,
      maxZ: chair.z + 0.25,
    });
  }

  // Tanaman pot indoor (dekorasi.ts)
  const indoorPlants: readonly (readonly [number, number])[] = [
    [-9.0, -7.8],
    [7.0, -7.8],
    [7.0, 7.8],
    [15.0, -7.8],
    [15.0, 7.8],
    [31.0, -0.5],
    [8.7, -2.2],
    [13.3, 2.2],
  ];
  for (const [px, pz] of indoorPlants) {
    obstacles.push({
      minX: px - 0.36,
      maxX: px + 0.36,
      minZ: pz - 0.36,
      maxZ: pz + 0.36,
    });
  }

  return obstacles;
}

const STATIC_OBSTACLES: readonly ObstacleRect[] = buildStaticObstacles();

/**
 * Memeriksa apakah titik dunia (x, z) berada di dalam salah satu area interior kantor yang dapat dilalui.
 */
function isInsideInteriorRoom(x: number, z: number): boolean {
  const margin = AVATAR_RADIUS;
  const { server, working, coridor, lounge } = AREA_BOUNDS;
  const inServer =
    x >= server.minX + margin &&
    x <= server.maxX + 0.1 &&
    z >= server.minZ + margin &&
    z <= server.maxZ - margin;
  const inWorking =
    x >= working.minX - 0.1 &&
    x <= working.maxX + 0.1 &&
    z >= working.minZ + margin &&
    z <= working.maxZ - margin;
  const inCoridor =
    x >= coridor.minX - 0.1 &&
    x <= coridor.maxX + 0.1 &&
    z >= coridor.minZ + margin &&
    z <= coridor.maxZ - margin;
  const inLounge =
    x >= lounge.minX - 0.1 &&
    x <= lounge.maxX - margin &&
    z >= lounge.minZ + margin &&
    z <= lounge.maxZ - margin;
  return inServer || inWorking || inCoridor || inLounge;
}

/**
 * Membatasi indeks kolom agar tetap berada dalam rentang grid navigasi yang valid.
 */
function clampCol(col: number): number {
  return Math.max(0, Math.min(GRID_COLS - 1, col));
}

/**
 * Membatasi indeks baris agar tetap berada dalam rentang grid navigasi yang valid.
 */
function clampRow(row: number): number {
  return Math.max(0, Math.min(GRID_ROWS - 1, row));
}

/**
 * Mengonversi koordinat dunia X menjadi indeks kolom grid navigasi terdekat.
 */
function worldToCol(worldX: number): number {
  if (!Number.isFinite(worldX)) {
    return 0;
  }
  return clampCol(Math.floor((worldX - GRID_MIN_X) / CELL_SIZE));
}

/**
 * Mengonversi koordinat dunia Z menjadi indeks baris grid navigasi terdekat.
 */
function worldToRow(worldZ: number): number {
  if (!Number.isFinite(worldZ)) {
    return 0;
  }
  return clampRow(Math.floor((worldZ - GRID_MIN_Z) / CELL_SIZE));
}

/**
 * Menghitung titik tengah koordinat dunia X dari indeks kolom grid navigasi.
 */
function colToWorldX(col: number): number {
  return GRID_MIN_X + (col + 0.5) * CELL_SIZE;
}

/**
 * Menghitung titik tengah koordinat dunia Z dari indeks baris grid navigasi.
 */
function rowToWorldZ(row: number): number {
  return GRID_MIN_Z + (row + 0.5) * CELL_SIZE;
}

/**
 * Menyediakan grid navigasi 2D dengan pathfinding A* dan pembagian jalur dua arah agar avatar tidak menembus objek maupun bertabrakan.
 */
export class OfficeNavigationGrid {
  private readonly blocked = new Uint8Array(GRID_COLS * GRID_ROWS);

  /**
   * Menginisialisasi grid navigasi 2D sekaligus membangun peta halangan awal dari daftar halangan dinamis.
   */
  constructor(dynamicObstacles: readonly ObstacleRect[] = []) {
    this.rebuildObstacles(dynamicObstacles);
  }

  /**
   * Membangun ulang peta sel terblokir dari gabungan halangan statis dan dinamis (workstation & rak server).
   */
  rebuildObstacles(dynamicObstacles: readonly ObstacleRect[]): void {
    this.blocked.fill(0);
    const allObstacles = [...STATIC_OBSTACLES, ...dynamicObstacles];

    for (let row = 0; row < GRID_ROWS; row += 1) {
      const wz = rowToWorldZ(row);
      for (let col = 0; col < GRID_COLS; col += 1) {
        const wx = colToWorldX(col);
        const idx = row * GRID_COLS + col;
        if (!isInsideInteriorRoom(wx, wz)) {
          this.blocked[idx] = 1;
          continue;
        }
        for (const obs of allObstacles) {
          if (
            wx >= obs.minX - AVATAR_RADIUS &&
            wx <= obs.maxX + AVATAR_RADIUS &&
            wz >= obs.minZ - AVATAR_RADIUS &&
            wz <= obs.maxZ + AVATAR_RADIUS
          ) {
            this.blocked[idx] = 1;
            break;
          }
        }
      }
    }
  }

  /**
   * Memeriksa apakah indeks sel kolom dan baris valid serta bebas dari halangan.
   */
  private isCellWalkable(col: number, row: number): boolean {
    if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) {
      return false;
    }
    return this.blocked[row * GRID_COLS + col] === 0;
  }

  /**
   * Memeriksa apakah koordinat dunia (x, z) aman dilalui tanpa menabrak dinding atau furnitur.
   */
  isWalkablePoint(x: number, z: number): boolean {
    return this.isCellWalkable(worldToCol(x), worldToRow(z));
  }

  /**
   * Mencari koordinat sel terdekat yang bebas halangan di sekitar sel awal menggunakan pencarian cincin.
   */
  private findNearestWalkableCell(startCol: number, startRow: number): [number, number] | null {
    if (this.isCellWalkable(startCol, startRow)) {
      return [startCol, startRow];
    }
    const maxRadius = 12;
    let bestCol = -1;
    let bestRow = -1;
    let bestDistSq = Number.POSITIVE_INFINITY;

    for (let r = 1; r <= maxRadius; r += 1) {
      for (let dr = -r; dr <= r; dr += 1) {
        for (let dc = -r; dc <= r; dc += 1) {
          if (Math.abs(dr) !== r && Math.abs(dc) !== r) {
            continue;
          }
          const c = startCol + dc;
          const rr = startRow + dr;
          if (!this.isCellWalkable(c, rr)) {
            continue;
          }
          const dSq = dc * dc + dr * dr;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestCol = c;
            bestRow = rr;
          }
        }
      }
      if (bestCol !== -1) {
        return [bestCol, bestRow];
      }
    }
    return null;
  }

  /**
   * Mencari titik dunia terdekat yang bebas halangan dari koordinat target.
   */
  findNearestWalkablePoint(x: number, z: number): NavPoint2D {
    const cell = this.findNearestWalkableCell(worldToCol(x), worldToRow(z));
    if (!cell) {
      return { x, z };
    }
    return { x: colToWorldX(cell[0]), z: rowToWorldZ(cell[1]) };
  }

  /**
   * Memeriksa apakah segmen lurus antara dua titik bebas dari sel terblokir.
   */
  private hasLineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    const dist = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(2, Math.ceil(dist / (CELL_SIZE * 0.45)));
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps;
      const sx = ax + (bx - ax) * t;
      const sz = az + (bz - az) * t;
      if (!this.isWalkablePoint(sx, sz)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Menghitung penalti jalur dua arah (lajur kanan) agar arus berlawanan terpisah di koridor dan lorong utama.
   */
  private computeTwoWayLanePenalty(
    wx: number,
    wz: number,
    travelDx: number,
    travelDz: number,
  ): number {
    const horizontalPrimary = Math.abs(travelDx) >= Math.abs(travelDz);
    const inCorridor = wx >= 7.5 && wx <= 14.5;

    if (horizontalPrimary && Math.abs(travelDx) > 1.5) {
      // Arah Timur (+X) memakai lajur selatan (z > 0), arah Barat (-X) memakai lajur utara (z < 0)
      const movingEast = travelDx > 0;
      const wrongSide = movingEast ? wz < 0.15 : wz > -0.15;
      if (wrongSide) {
        return inCorridor ? 1.8 : 0.45;
      }
      return 0;
    }

    if (!horizontalPrimary && Math.abs(travelDz) > 1.5) {
      // Lalu lintas vertikal condong ke sisi kanan arah hadap
      const movingSouth = travelDz > 0;
      const wrongSide = movingSouth ? wx > 0 : wx < 0;
      return wrongSide ? 0.25 : 0;
    }

    return 0;
  }

  /**
   * Mencari rute bebas halangan menggunakan A* dengan bias jalur dua arah dan penyederhanaan titik belok.
   */
  findPath(fromX: number, fromZ: number, toX: number, toZ: number): NavPoint2D[] {
    const startCell = this.findNearestWalkableCell(worldToCol(fromX), worldToRow(fromZ));
    const goalCell = this.findNearestWalkableCell(worldToCol(toX), worldToRow(toZ));
    if (!startCell || !goalCell) {
      return [{ x: toX, z: toZ }];
    }

    const [startCol, startRow] = startCell;
    const [goalCol, goalRow] = goalCell;
    const totalCells = GRID_COLS * GRID_ROWS;

    if (startCol === goalCol && startRow === goalRow) {
      return [{ x: toX, z: toZ }];
    }

    const gScore = new Float32Array(totalCells);
    const fScore = new Float32Array(totalCells);
    const cameFrom = new Int32Array(totalCells);
    const closed = new Uint8Array(totalCells);
    gScore.fill(Number.POSITIVE_INFINITY);
    fScore.fill(Number.POSITIVE_INFINITY);
    cameFrom.fill(-1);

    const startIdx = startRow * GRID_COLS + startCol;
    const goalIdx = goalRow * GRID_COLS + goalCol;
    const travelDx = toX - fromX;
    const travelDz = toZ - fromZ;

    gScore[startIdx] = 0;
    fScore[startIdx] = Math.hypot(goalCol - startCol, goalRow - startRow);

    const open: number[] = [startIdx];
    const inOpen = new Uint8Array(totalCells);
    inOpen[startIdx] = 1;

    const dirs: readonly (readonly [number, number, number])[] = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, Math.SQRT2],
      [1, -1, Math.SQRT2],
      [-1, 1, Math.SQRT2],
      [-1, -1, Math.SQRT2],
    ];

    let found = false;
    while (open.length > 0) {
      let bestPos = 0;
      let current = open[0];
      let bestF = fScore[current];
      for (let i = 1; i < open.length; i += 1) {
        const candidate = open[i];
        if (fScore[candidate] < bestF) {
          bestF = fScore[candidate];
          current = candidate;
          bestPos = i;
        }
      }

      if (current === goalIdx) {
        found = true;
        break;
      }

      open[bestPos] = open[open.length - 1];
      open.pop();
      inOpen[current] = 0;
      closed[current] = 1;

      const cRow = Math.floor(current / GRID_COLS);
      const cCol = current % GRID_COLS;

      for (const [dc, dr, baseCost] of dirs) {
        const nCol = cCol + dc;
        const nRow = cRow + dr;
        if (!this.isCellWalkable(nCol, nRow)) {
          continue;
        }
        // Mencegah memotong sudut furnitur secara diagonal
        if (dc !== 0 && dr !== 0) {
          if (!this.isCellWalkable(cCol + dc, cRow) || !this.isCellWalkable(cCol, cRow + dr)) {
            continue;
          }
        }

        const neighbor = nRow * GRID_COLS + nCol;
        if (closed[neighbor]) {
          continue;
        }

        const lanePenalty = this.computeTwoWayLanePenalty(
          colToWorldX(nCol),
          rowToWorldZ(nRow),
          travelDx,
          travelDz,
        );
        const tentativeG = gScore[current] + baseCost + lanePenalty;
        if (tentativeG < gScore[neighbor]) {
          cameFrom[neighbor] = current;
          gScore[neighbor] = tentativeG;
          fScore[neighbor] = tentativeG + Math.hypot(goalCol - nCol, goalRow - nRow);
          if (!inOpen[neighbor]) {
            open.push(neighbor);
            inOpen[neighbor] = 1;
          }
        }
      }
    }

    if (!found) {
      return [{ x: toX, z: toZ }];
    }

    const rawPoints: NavPoint2D[] = [];
    let trace = goalIdx;
    while (trace !== -1 && trace !== startIdx) {
      const r = Math.floor(trace / GRID_COLS);
      const c = trace % GRID_COLS;
      rawPoints.push({ x: colToWorldX(c), z: rowToWorldZ(r) });
      trace = cameFrom[trace];
    }
    rawPoints.reverse();

    if (rawPoints.length === 0) {
      return [{ x: toX, z: toZ }];
    }

    // Menyederhanakan titik lurus tanpa menembus halangan sambil mempertahankan pemisahan koridor dua arah
    const smoothed: NavPoint2D[] = [];
    let anchorX = colToWorldX(startCol);
    let anchorZ = rowToWorldZ(startRow);
    let cursor = 0;

    while (cursor < rawPoints.length) {
      let furthest = cursor;
      for (let probe = rawPoints.length - 1; probe > cursor; probe -= 1) {
        const pt = rawPoints[probe];
        const crossesCorridorBoundary =
          (anchorX < 8 && pt.x > 14) || (anchorX > 14 && pt.x < 8);
        if (crossesCorridorBoundary) {
          continue;
        }
        if (this.hasLineOfSight(anchorX, anchorZ, pt.x, pt.z)) {
          furthest = probe;
          break;
        }
      }
      const chosen = rawPoints[furthest];
      smoothed.push(chosen);
      anchorX = chosen.x;
      anchorZ = chosen.z;
      cursor = furthest + 1;
    }

    // Menambahkan koordinat kursi atau slot presisi setelah pendekatan aman goalCell agar avatar tidak memotong sudut furnitur
    const lastPoint = smoothed[smoothed.length - 1];
    if (Math.hypot(toX - lastPoint.x, toZ - lastPoint.z) > 1e-3) {
      smoothed.push({ x: toX, z: toZ });
    } else {
      smoothed[smoothed.length - 1] = { x: toX, z: toZ };
    }
    return smoothed;
  }
}
