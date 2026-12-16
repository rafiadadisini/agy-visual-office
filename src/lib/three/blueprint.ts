import * as THREE from "three";
import { DEFAULT_LOCALE, getDictionary, type Locale } from "@/lib/i18n";
import { AREA_BOUNDS, FLOOR_SURFACE_Y } from "@/lib/three/area";
import { LOUNGE_STROLL_POINTS } from "@/lib/three/properti";
import {
  getSharedBasicMaterial,
  getSharedCircleGeometry,
  getSharedConeGeometry,
  getSharedLineBasicMaterial,
  getSharedRingGeometry,
} from "@/lib/three/sharedAssets";
import type { AreaBounds, BlueprintAgentRoute, BlueprintAgentRouteKind } from "@/lib/three/types";
import { disposeObject3D } from "@/lib/three/utils";

/**
 * Menetapkan spesifikasi ukuran, batas koordinat, dan elevasi grid Mode Blueprint tepat di bawah kaki avatar agent.
 */
export const BLUEPRINT_GRID_CONFIG = {
  minX: -36,
  maxX: 50,
  minZ: -27,
  maxZ: 27,
  cellSize: 2,
  columns: 43,
  rows: 27,
  width: 86,
  depth: 54,
  centerX: 7,
  centerZ: 0,
  elevationY: FLOOR_SURFACE_Y - 0.01,
} as const;

const TILE_PIXEL_SIZE = 80;
const HIGHLIGHT_ELEVATION_OFFSET = 0.002;
const STATIC_ROUTE_ELEVATION_OFFSET = 0.004;
const DYNAMIC_ROUTE_ELEVATION_OFFSET = 0.006;
const HOVER_FILL_COLOR = 0x38bdf8;
const HOVER_BORDER_COLOR = 0xe0f2fe;
const PINNED_FILL_COLOR = 0xf26b6b;
const PINNED_BORDER_COLOR = 0xffedd5;

/**
 * Menyediakan pemetaan warna garis dan penanda rute dinamis agent berdasarkan kategori pergerakan.
 */
const ROUTE_KIND_COLORS: Record<BlueprintAgentRouteKind, number> = {
  visit: 0xf472b6,
  transition: 0xfacc15,
  lounge_walk: 0x34d399,
};

/**
 * Mendefinisikan hasil pemetaan koordinat dunia ke indeks kolom, baris, dan kode sel blueprint.
 */
export interface BlueprintCellCoord {
  colIndex: number;
  rowIndex: number;
  cellCode: string;
}

/**
 * Mendefinisikan antarmuka kontroler sistem overlay grid dan highlight Mode Blueprint.
 */
export interface BlueprintSystem {
  group: THREE.Group;
  setVisible: (enabled: boolean) => void;
  setHighlight: (colIndex: number, rowIndex: number, isPinned: boolean) => void;
  clearHighlight: () => void;
  updateAgentRoutes: (routes: readonly BlueprintAgentRoute[]) => void;
  getBasePlane: () => THREE.Mesh;
  dispose: () => void;
}

/**
 * Menyimpan buffer garis polyline, marker waypoint, dan cincin tujuan persisten per agentId.
 */
interface AgentRouteEntry {
  group: THREE.Group;
  polyline: THREE.Line;
  lineGeometry: THREE.BufferGeometry;
  positions: Float32Array;
  positionAttr: THREE.BufferAttribute;
  maxPoints: number;
  pointCount: number;
  kind: BlueprintAgentRouteKind;
  waypointSignature: string;
  waypointMarkersGroup: THREE.Group;
  waypointMarkers: THREE.Mesh[];
  goalRing: THREE.Mesh;
}

/**
 * Mengonversi indeks kolom berbasis nol menjadi label alfabet bergaya spreadsheet (A..Z, AA..AQ).
 */
export function columnIndexToLabel(colIndex: number): string {
  if (!Number.isFinite(colIndex) || colIndex < 0) {
    return "";
  }
  let current = Math.floor(colIndex);
  let label = "";
  while (current >= 0) {
    label = String.fromCharCode(65 + (current % 26)) + label;
    current = Math.floor(current / 26) - 1;
  }
  return label;
}

/**
 * Memetakan koordinat dunia X dan Z ke sel grid blueprint yang sesuai secara presisi tanpa off-by-one.
 */
export function worldToBlueprintCell(x: number, z: number): BlueprintCellCoord | null {
  const { minX, maxX, minZ, maxZ, cellSize, columns, rows } = BLUEPRINT_GRID_CONFIG;
  if (x < minX || x > maxX || z < minZ || z > maxZ) {
    return null;
  }
  const colIndex = Math.min(Math.max(Math.floor((x - minX) / cellSize), 0), columns - 1);
  const rowIndex = Math.min(Math.max(Math.floor((z - minZ) / cellSize), 0), rows - 1);
  return {
    colIndex,
    rowIndex,
    cellCode: `${columnIndexToLabel(colIndex)}${rowIndex + 1}`,
  };
}

/**
 * Menghitung titik pusat koordinat dunia X dan Z dari indeks kolom dan baris sel blueprint.
 */
export function blueprintCellToWorldCenter(
  colIndex: number,
  rowIndex: number,
): { x: number; z: number } {
  const { minX, minZ, cellSize } = BLUEPRINT_GRID_CONFIG;
  return {
    x: minX + (colIndex + 0.5) * cellSize,
    z: minZ + (rowIndex + 0.5) * cellSize,
  };
}

/**
 * Memeriksa apakah titik koordinat X dan Z berada di dalam batas persegi panjang suatu area.
 */
function isPointInsideBounds(x: number, z: number, bounds: AreaBounds): boolean {
  return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;
}

/**
 * Menentukan nama area kantor berdasarkan posisi koordinat dunia X dan Z serta kode bahasa aktif.
 */
export function resolveBlueprintAreaName(
  x: number,
  z: number,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const areas = getDictionary(locale).scene3d.areas;
  if (isPointInsideBounds(x, z, AREA_BOUNDS.server)) {
    return areas.server;
  }
  if (isPointInsideBounds(x, z, AREA_BOUNDS.working)) {
    return areas.working;
  }
  if (isPointInsideBounds(x, z, AREA_BOUNDS.coridor)) {
    return areas.coridor;
  }
  if (isPointInsideBounds(x, z, AREA_BOUNDS.lounge)) {
    return areas.lounge;
  }
  return areas.outdoor;
}

/**
 * Membuat satu tekstur canvas beresolusi tinggi dengan pola papan catur blueprint dan label kode tiap kotak.
 */
function createBlueprintGridTexture(): THREE.CanvasTexture {
  const { columns, rows } = BLUEPRINT_GRID_CONFIG;
  const widthPx = columns * TILE_PIXEL_SIZE;
  const heightPx = rows * TILE_PIXEL_SIZE;

  const canvas = document.createElement("canvas");
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, widthPx, heightPx);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "700 24px ui-monospace, SFMono-Regular, Menlo, monospace";

    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < columns; col += 1) {
        const px = col * TILE_PIXEL_SIZE;
        const py = row * TILE_PIXEL_SIZE;
        const isLightTile = (col + row) % 2 === 0;

        ctx.fillStyle = isLightTile ? "rgba(14, 116, 144, 0.24)" : "rgba(8, 51, 68, 0.34)";
        ctx.fillRect(px, py, TILE_PIXEL_SIZE, TILE_PIXEL_SIZE);

        ctx.strokeStyle = "rgba(125, 211, 252, 0.78)";
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 1, py + 1, TILE_PIXEL_SIZE - 2, TILE_PIXEL_SIZE - 2);

        const code = `${columnIndexToLabel(col)}${row + 1}`;
        const centerX = px + TILE_PIXEL_SIZE / 2;
        const centerY = py + TILE_PIXEL_SIZE / 2;
        ctx.lineWidth = 4;
        ctx.strokeStyle = "rgba(2, 6, 23, 0.85)";
        ctx.strokeText(code, centerX, centerY);
        ctx.fillStyle = "rgba(224, 242, 254, 0.96)";
        ctx.fillText(code, centerX, centerY);
      }
    }

    ctx.strokeStyle = "rgba(56, 189, 248, 0.9)";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, widthPx - 4, heightPx - 4);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Mengambil material garis overlay X-ray bersama dari pool agar tidak terjadi alokasi ulang per frame.
 */
function getOverlayLineMaterial(color: number, opacity = 0.92): THREE.LineBasicMaterial {
  return getSharedLineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
}

/**
 * Mengambil material mesh overlay X-ray bersama dari pool agar tidak terjadi alokasi ulang per frame.
 */
function getOverlayMeshMaterial(
  color: number,
  opacity = 0.95,
  doubleSide = false,
): THREE.MeshBasicMaterial {
  return getSharedBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthTest: false,
    depthWrite: false,
    fog: false,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

/**
 * Membuat penanda panah arah sumbu X menggunakan geometri kerucut bersama untuk jalur statis koridor.
 */
function createDirectionArrow(
  x: number,
  y: number,
  z: number,
  directionX: 1 | -1,
  color: number,
): THREE.Mesh {
  const arrow = new THREE.Mesh(
    getSharedConeGeometry(0.14, 0.34, 4),
    getOverlayMeshMaterial(color, 0.95),
  );
  arrow.position.set(x, y, z);
  arrow.rotation.z = directionX > 0 ? -Math.PI / 2 : Math.PI / 2;
  arrow.renderOrder = 916;
  return arrow;
}

/**
 * Membangun satu jalur koridor statis beserta penanda panah arah pergerakannya pada bidang XZ.
 */
function createStaticCorridorLane(
  startX: number,
  endX: number,
  z: number,
  y: number,
  color: number,
  arrows: readonly { x: number; dir: 1 | -1 }[],
): THREE.Group {
  const laneGroup = new THREE.Group();
  const geometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(startX, y, z),
    new THREE.Vector3(endX, y, z),
  ]);
  const line = new THREE.Line(geometry, getOverlayLineMaterial(color, 0.88));
  line.renderOrder = 915;
  laneGroup.add(line);

  for (const arrowSpec of arrows) {
    laneGroup.add(createDirectionArrow(arrowSpec.x, y, z, arrowSpec.dir, color));
  }
  return laneGroup;
}

/**
 * Membuat penanda lingkaran berpinggir warna hijau semi-transparan untuk satu titik jelajah fleksibel lounge.
 */
function createStrollPointMarker(x: number, y: number, z: number): THREE.Group {
  const markerGroup = new THREE.Group();

  const innerDot = new THREE.Mesh(
    getSharedCircleGeometry(0.14, 14),
    getOverlayMeshMaterial(0x34d399, 0.42, true),
  );
  innerDot.rotation.x = -Math.PI / 2;
  innerDot.position.set(x, y, z);
  innerDot.renderOrder = 915;

  const outerRing = new THREE.Mesh(
    getSharedRingGeometry(0.2, 0.27, 16),
    getOverlayMeshMaterial(0x34d399, 0.82, true),
  );
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.set(x, y, z);
  outerRing.renderOrder = 916;

  markerGroup.add(innerDot, outerRing);
  return markerGroup;
}

/**
 * Membangun grup rute statis blueprint yang memuat penanda titik jelajah fleksibel lounge dan jalur koridor dua arah.
 */
function buildStaticRoutesGroup(routeY: number): THREE.Group {
  const staticGroup = new THREE.Group();
  staticGroup.name = "BlueprintRouteStatic";

  for (const point of LOUNGE_STROLL_POINTS) {
    staticGroup.add(createStrollPointMarker(point.x, routeY, point.z));
  }

  staticGroup.add(
    createStaticCorridorLane(6.0, 16.0, 1.1, routeY, 0x38bdf8, [
      { x: 9.0, dir: 1 },
      { x: 13.5, dir: 1 },
    ]),
  );
  staticGroup.add(
    createStaticCorridorLane(16.0, 6.0, -1.1, routeY, 0xfbbf24, [
      { x: 13.0, dir: -1 },
      { x: 8.5, dir: -1 },
    ]),
  );
  staticGroup.add(
    createStaticCorridorLane(-12.0, -8.0, 0, routeY, 0x818cf8, [
      { x: -11.5, dir: -1 },
      { x: -8.5, dir: 1 },
    ]),
  );

  return staticGroup;
}

/**
 * Menghitung signature waypoint tujuan (titik indeks >= 1) agar pergerakan posisi awal avatar tidak memicu rebuild marker.
 */
function buildWaypointSignature(points: readonly { x: number; z: number }[]): string {
  let signature = `${points.length}`;
  for (let i = 1; i < points.length; i += 1) {
    signature += `|${points[i].x.toFixed(2)},${points[i].z.toFixed(2)}`;
  }
  return signature;
}

/**
 * Menulis koordinat titik lintasan rute ke array posisi Float32Array secara in-place.
 */
function writeRoutePositions(
  positions: Float32Array,
  points: readonly { x: number; z: number }[],
  routeY: number,
): void {
  for (let i = 0; i < points.length; i += 1) {
    const offset = i * 3;
    positions[offset] = points[i].x;
    positions[offset + 1] = routeY;
    positions[offset + 2] = points[i].z;
  }
}

/**
 * Membangun sistem overlay grid blueprint berbasis satu tekstur canvas, tile highlight, dan rute agent X-ray.
 */
export function createBlueprintSystem(): BlueprintSystem {
  const group = new THREE.Group();
  group.name = "BlueprintSystem";
  group.visible = false;

  const { width, depth, centerX, centerZ, cellSize, elevationY } = BLUEPRINT_GRID_CONFIG;

  let gridTexture: THREE.CanvasTexture | null = null;
  const routeEntries = new Map<string, AgentRouteEntry>();
  const activeRouteAgentIds = new Set<string>();

  const waypointCircleGeometry = getSharedCircleGeometry(0.11, 10);
  const goalRingGeometry = getSharedRingGeometry(0.22, 0.36, 18);
  const routeLineMaterials: Record<BlueprintAgentRouteKind, THREE.LineBasicMaterial> = {
    visit: getOverlayLineMaterial(ROUTE_KIND_COLORS.visit, 0.94),
    transition: getOverlayLineMaterial(ROUTE_KIND_COLORS.transition, 0.94),
    lounge_walk: getOverlayLineMaterial(ROUTE_KIND_COLORS.lounge_walk, 0.94),
  };
  const routeMeshMaterials: Record<BlueprintAgentRouteKind, THREE.MeshBasicMaterial> = {
    visit: getOverlayMeshMaterial(ROUTE_KIND_COLORS.visit, 0.95, true),
    transition: getOverlayMeshMaterial(ROUTE_KIND_COLORS.transition, 0.95, true),
    lounge_walk: getOverlayMeshMaterial(ROUTE_KIND_COLORS.lounge_walk, 0.95, true),
  };

  const basePlaneMaterial = new THREE.MeshBasicMaterial({
    map: null,
    transparent: true,
    opacity: 0.78,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const basePlane = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), basePlaneMaterial);
  basePlane.name = "BlueprintGridPlane";
  basePlane.rotation.x = -Math.PI / 2;
  basePlane.position.set(centerX, elevationY, centerZ);
  basePlane.renderOrder = 900;
  group.add(basePlane);

  const highlightMaterial = new THREE.MeshBasicMaterial({
    color: HOVER_FILL_COLOR,
    transparent: true,
    opacity: 0.36,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const highlightGeometry = new THREE.PlaneGeometry(cellSize - 0.08, cellSize - 0.08);
  const highlightMesh = new THREE.Mesh(highlightGeometry, highlightMaterial);
  highlightMesh.name = "BlueprintHighlight";
  highlightMesh.rotation.x = -Math.PI / 2;
  highlightMesh.position.set(centerX, elevationY + HIGHLIGHT_ELEVATION_OFFSET, centerZ);
  highlightMesh.renderOrder = 910;
  highlightMesh.visible = false;

  const highlightBorderMaterial = new THREE.LineBasicMaterial({
    color: HOVER_BORDER_COLOR,
    transparent: true,
    opacity: 0.95,
    depthTest: false,
    depthWrite: false,
    fog: false,
  });
  const highlightBorder = new THREE.LineSegments(
    new THREE.EdgesGeometry(highlightGeometry),
    highlightBorderMaterial,
  );
  highlightBorder.name = "BlueprintHighlightBorder";
  highlightBorder.position.z = 0.002;
  highlightBorder.renderOrder = 911;
  highlightMesh.add(highlightBorder);
  group.add(highlightMesh);

  const routesGroup = new THREE.Group();
  routesGroup.name = "BlueprintAgentRoutes";
  const staticRoutesGroup = buildStaticRoutesGroup(elevationY + STATIC_ROUTE_ELEVATION_OFFSET);
  const dynamicRoutesGroup = new THREE.Group();
  dynamicRoutesGroup.name = "BlueprintRouteDynamic";
  routesGroup.add(staticRoutesGroup);
  routesGroup.add(dynamicRoutesGroup);
  group.add(routesGroup);

  /**
   * Menampilkan atau menyembunyikan seluruh lapisan visual grid Mode Blueprint sekaligus memuat tekstur secara lazy.
   */
  const setVisible = (enabled: boolean): void => {
    if (enabled && !gridTexture) {
      gridTexture = createBlueprintGridTexture();
      basePlaneMaterial.map = gridTexture;
      basePlaneMaterial.needsUpdate = true;
    }
    group.visible = enabled;
    if (!enabled) {
      highlightMesh.visible = false;
    }
  };

  /**
   * Memindahkan dan mewarnai tile highlight pada sel aktif sesuai status hover atau terkunci.
   */
  const setHighlight = (colIndex: number, rowIndex: number, isPinned: boolean): void => {
    const center = blueprintCellToWorldCenter(colIndex, rowIndex);
    highlightMesh.position.set(center.x, elevationY + HIGHLIGHT_ELEVATION_OFFSET, center.z);
    highlightMaterial.color.setHex(isPinned ? PINNED_FILL_COLOR : HOVER_FILL_COLOR);
    highlightMaterial.opacity = isPinned ? 0.44 : 0.36;
    highlightBorderMaterial.color.setHex(isPinned ? PINNED_BORDER_COLOR : HOVER_BORDER_COLOR);
    highlightMesh.visible = true;
  };

  /**
   * Menyembunyikan tile highlight sel aktif saat kursor keluar dari grid atau pin dilepas.
   */
  const clearHighlight = (): void => {
    highlightMesh.visible = false;
  };

  /**
   * Menyelaraskan jumlah, material, dan posisi marker waypoint milik satu entry rute secara in-place.
   */
  const syncRouteMarkers = (
    entry: AgentRouteEntry,
    points: readonly { x: number; z: number }[],
    routeY: number,
    meshMaterial: THREE.MeshBasicMaterial,
  ): void => {
    while (entry.waypointMarkers.length < points.length) {
      const marker = new THREE.Mesh(waypointCircleGeometry, meshMaterial);
      marker.rotation.x = -Math.PI / 2;
      marker.renderOrder = 919;
      entry.waypointMarkers.push(marker);
      entry.waypointMarkersGroup.add(marker);
    }

    for (let i = 0; i < entry.waypointMarkers.length; i += 1) {
      const marker = entry.waypointMarkers[i];
      if (i < points.length) {
        marker.visible = true;
        marker.material = meshMaterial;
        marker.position.set(points[i].x, routeY, points[i].z);
      } else {
        marker.visible = false;
      }
    }

    const lastPoint = points[points.length - 1];
    entry.goalRing.material = meshMaterial;
    entry.goalRing.position.set(lastPoint.x, routeY, lastPoint.z);
  };

  /**
   * Membuat entry rute persisten baru untuk satu agentId beserta buffer polyline dan pool marker waypoint.
   */
  const createRouteEntry = (
    route: BlueprintAgentRoute,
    waypointSignature: string,
    routeY: number,
  ): AgentRouteEntry => {
    const entryGroup = new THREE.Group();
    const maxPoints = Math.max(route.points.length, 8);
    const positions = new Float32Array(maxPoints * 3);
    writeRoutePositions(positions, route.points, routeY);

    const positionAttr = new THREE.BufferAttribute(positions, 3);
    positionAttr.setUsage(THREE.DynamicDrawUsage);
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute("position", positionAttr);
    lineGeometry.setDrawRange(0, route.points.length);

    const lineMaterial = routeLineMaterials[route.kind];
    const meshMaterial = routeMeshMaterials[route.kind];

    const polyline = new THREE.Line(lineGeometry, lineMaterial);
    polyline.renderOrder = 918;
    polyline.frustumCulled = false;

    const waypointMarkersGroup = new THREE.Group();
    const goalRing = new THREE.Mesh(goalRingGeometry, meshMaterial);
    goalRing.rotation.x = -Math.PI / 2;
    goalRing.renderOrder = 920;

    entryGroup.add(polyline, waypointMarkersGroup, goalRing);
    dynamicRoutesGroup.add(entryGroup);

    const entry: AgentRouteEntry = {
      group: entryGroup,
      polyline,
      lineGeometry,
      positions,
      positionAttr,
      maxPoints,
      pointCount: route.points.length,
      kind: route.kind,
      waypointSignature,
      waypointMarkersGroup,
      waypointMarkers: [],
      goalRing,
    };
    syncRouteMarkers(entry, route.points, routeY, meshMaterial);
    return entry;
  };

  /**
   * Memperbarui visualisasi rute dinamis agent secara in-place tanpa rekonstruksi GPU berulang tiap frame.
   */
  const updateAgentRoutes = (routes: readonly BlueprintAgentRoute[]): void => {
    if (routes.length === 0 && routeEntries.size === 0) {
      return;
    }

    activeRouteAgentIds.clear();
    const routeY = elevationY + DYNAMIC_ROUTE_ELEVATION_OFFSET;

    for (const route of routes) {
      if (route.points.length < 2) {
        continue;
      }

      activeRouteAgentIds.add(route.agentId);
      const waypointSignature = buildWaypointSignature(route.points);
      const existing = routeEntries.get(route.agentId);

      if (!existing) {
        routeEntries.set(route.agentId, createRouteEntry(route, waypointSignature, routeY));
        continue;
      }

      const lineMaterial = routeLineMaterials[route.kind];
      const meshMaterial = routeMeshMaterials[route.kind];
      if (existing.kind !== route.kind) {
        existing.kind = route.kind;
        existing.polyline.material = lineMaterial;
        existing.goalRing.material = meshMaterial;
        for (const marker of existing.waypointMarkers) {
          marker.material = meshMaterial;
        }
      }

      if (
        existing.waypointSignature === waypointSignature &&
        existing.pointCount === route.points.length
      ) {
        const startPt = route.points[0];
        if (
          existing.positions[0] !== startPt.x ||
          existing.positions[1] !== routeY ||
          existing.positions[2] !== startPt.z
        ) {
          existing.positions[0] = startPt.x;
          existing.positions[1] = routeY;
          existing.positions[2] = startPt.z;
          existing.positionAttr.needsUpdate = true;
          const startMarker = existing.waypointMarkers[0];
          if (startMarker) {
            startMarker.position.set(startPt.x, routeY, startPt.z);
          }
        }
        continue;
      }

      if (route.points.length > existing.maxPoints) {
        existing.maxPoints = Math.max(route.points.length, existing.maxPoints * 2);
        existing.positions = new Float32Array(existing.maxPoints * 3);
        existing.positionAttr = new THREE.BufferAttribute(existing.positions, 3);
        existing.positionAttr.setUsage(THREE.DynamicDrawUsage);
        existing.lineGeometry.setAttribute("position", existing.positionAttr);
      }

      writeRoutePositions(existing.positions, route.points, routeY);
      existing.lineGeometry.setDrawRange(0, route.points.length);
      existing.positionAttr.needsUpdate = true;
      existing.pointCount = route.points.length;
      existing.waypointSignature = waypointSignature;
      syncRouteMarkers(existing, route.points, routeY, meshMaterial);
    }

    for (const [agentId, entry] of routeEntries.entries()) {
      if (activeRouteAgentIds.has(agentId)) {
        continue;
      }
      dynamicRoutesGroup.remove(entry.group);
      entry.lineGeometry.dispose();
      routeEntries.delete(agentId);
    }
    activeRouteAgentIds.clear();
  };

  /**
   * Mengembalikan mesh bidang grid dasar sebagai target raycasting Mode Blueprint.
   */
  const getBasePlane = (): THREE.Mesh => basePlane;

  /**
   * Membebaskan seluruh memori geometri, material, dan tekstur GPU milik sistem blueprint.
   */
  const dispose = (): void => {
    for (const entry of routeEntries.values()) {
      entry.lineGeometry.dispose();
    }
    routeEntries.clear();
    activeRouteAgentIds.clear();
    gridTexture = null;
    disposeObject3D(group);
    group.clear();
  };

  return {
    group,
    setVisible,
    setHighlight,
    clearHighlight,
    updateAgentRoutes,
    getBasePlane,
    dispose,
  };
}
