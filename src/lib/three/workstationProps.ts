import * as THREE from "three";
import { DESK_SURFACE_Y, makeSharedDeskMat } from "@/lib/three/props/deskPropHelpers";
import { createSpecialtyDeskProps } from "@/lib/three/props/specialtyDeskProps";
import { tagBlueprintObject } from "@/lib/three/scene/blueprintNames";
import {
  getSharedBoxGeometry,
  getSharedCylinderGeometry,
  getSharedPlaneGeometry,
  getSharedSphereGeometry,
} from "@/lib/three/sharedAssets";
import type { OfficeAgentActivityKind } from "@/lib/three/types";
import { createLabelTexture } from "@/lib/three/utils";

/**
 * Menetapkan posisi horizontal tengah keyboard mekanikal pada ruang lokal meja kerja agar bebas tabrakan.
 */
export const DESK_KEYBOARD_LOCAL_X = -0.05;

/**
 * Menetapkan posisi horizontal pusat mousepad dan mouse ergonomis di sisi kanan keyboard pada ruang lokal meja kerja.
 */
export const DESK_MOUSE_LOCAL_X = 0.29;

/**
 * Menetapkan jarak offset kedalaman keyboard dan mouse dari pusat daun meja mendekati posisi tangan avatar.
 */
export const DESK_INPUT_OFFSET_Z = 0.32;

/**
 * Mendefinisikan kategori aktivitas aktif yang memiliki tampilan antarmuka layar monitor khusus.
 */
export type ActiveMonitorKind = Exclude<OfficeAgentActivityKind, "idle">;

/**
 * Menyediakan pengelola cache tekstur layar monitor dan keyboard shared agar aman terhadap clearGroup.
 */
export interface WorkstationPropsCache {
  getScreenTexture: (kind: ActiveMonitorKind) => THREE.CanvasTexture;
  getKeyboardTexture: () => THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Mendefinisikan hasil perakitan monitor meja kerja beserta referensi material layar dan LED daya.
 */
export interface WorkstationMonitorParts {
  monitorGroup: THREE.Group;
  screenMaterial: THREE.MeshStandardMaterial;
  powerLedMaterial: THREE.MeshStandardMaterial;
}

/**
 * Mendefinisikan hasil perakitan set mouse meja kerja beserta referensi grup mouse dan posisi istirahat awalnya.
 */
export interface WorkstationMouseParts {
  mouseSet: THREE.Group;
  mouseGroup: THREE.Group;
  restX: number;
  restY: number;
  restZ: number;
}

/**
 * Menggambar tekstur antarmuka layar monitor yang realistis sesuai kategori aktivitas teknis agent.
 */
function renderMonitorScreenTexture(kind: ActiveMonitorKind): THREE.CanvasTexture {
  const width = 320;
  const height = 180;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    if (kind === "coding") {
      ctx.fillStyle = "#0d1117";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#161b22";
      ctx.fillRect(0, 0, 62, height);
      ctx.fillRect(0, 0, width, 18);
      ctx.fillStyle = "#0891b2";
      ctx.fillRect(68, 3, 66, 12);
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(140, 3, 54, 12);

      for (let i = 0; i < 8; i += 1) {
        ctx.fillStyle = i === 2 ? "#38bdf8" : "#475569";
        ctx.fillRect(10, 28 + i * 14, 34 + ((i * 7) % 14), 5);
      }

      const lineSpecs: readonly { indent: number; segments: readonly [number, string][] }[] = [
        { indent: 0, segments: [[36, "#c084fc"], [48, "#38bdf8"], [28, "#f59e0b"]] },
        { indent: 14, segments: [[28, "#4ade80"], [62, "#e2e8f0"], [32, "#38bdf8"]] },
        { indent: 14, segments: [[44, "#38bdf8"], [34, "#f472b6"], [54, "#e2e8f0"]] },
        { indent: 26, segments: [[58, "#facc15"], [40, "#4ade80"]] },
        { indent: 26, segments: [[36, "#e2e8f0"], [68, "#22d3ee"], [24, "#c084fc"]] },
        { indent: 14, segments: [[20, "#94a3b8"], [48, "#4ade80"]] },
        { indent: 0, segments: [[42, "#c084fc"], [54, "#38bdf8"]] },
        { indent: 14, segments: [[64, "#e2e8f0"], [36, "#f59e0b"]] },
        { indent: 14, segments: [[30, "#22d3ee"], [48, "#4ade80"]] },
      ];
      lineSpecs.forEach((line, row) => {
        const y = 30 + row * 15;
        ctx.fillStyle = "#334155";
        ctx.fillRect(72, y, 10, 5);
        let x = 90 + line.indent;
        for (const [segW, color] of line.segments) {
          ctx.fillStyle = color;
          ctx.fillRect(x, y, segW, 5);
          x += segW + 6;
        }
      });
    } else if (kind === "terminal") {
      ctx.fillStyle = "#040b08";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, width, 18);
      for (const [i, col] of ["#ef4444", "#f59e0b", "#22c55e"].entries()) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(14 + i * 12, 9, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const logs: readonly { badge: string; widthA: number; widthB: number; color: string }[] = [
        { badge: "#22d3ee", widthA: 88, widthB: 48, color: "#e2e8f0" },
        { badge: "#22c55e", widthA: 42, widthB: 120, color: "#4ade80" },
        { badge: "#22c55e", widthA: 56, widthB: 96, color: "#86efac" },
        { badge: "#38bdf8", widthA: 72, widthB: 84, color: "#bae6fd" },
        { badge: "#22c55e", widthA: 44, widthB: 132, color: "#4ade80" },
        { badge: "#facc15", widthA: 64, widthB: 72, color: "#fde047" },
        { badge: "#22c55e", widthA: 48, widthB: 112, color: "#4ade80" },
        { badge: "#22d3ee", widthA: 68, widthB: 16, color: "#22d3ee" },
      ];
      logs.forEach((row, i) => {
        const y = 30 + i * 17;
        ctx.fillStyle = row.badge;
        ctx.fillRect(14, y, 14, 6);
        ctx.fillStyle = row.color;
        ctx.fillRect(34, y, row.widthA, 6);
        ctx.fillStyle = "#16a34a";
        ctx.fillRect(34 + row.widthA + 8, y, row.widthB, 6);
      });
    } else if (kind === "orchestrating") {
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#581c87";
      ctx.fillRect(0, 0, width, 22);
      ctx.fillStyle = "#e9d5ff";
      ctx.fillRect(14, 8, 96, 6);

      const cols: readonly { x: number; accent: string; cards: number }[] = [
        { x: 14, accent: "#6366f1", cards: 3 },
        { x: 116, accent: "#38bdf8", cards: 3 },
        { x: 218, accent: "#22c55e", cards: 2 },
      ];
      cols.forEach((col) => {
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(col.x, 32, 88, 134);
        ctx.fillStyle = col.accent;
        ctx.fillRect(col.x, 32, 88, 5);
        for (let c = 0; c < col.cards; c += 1) {
          const cy = 46 + c * 38;
          ctx.fillStyle = "#0b1220";
          ctx.fillRect(col.x + 7, cy, 74, 30);
          ctx.fillStyle = col.accent;
          ctx.fillRect(col.x + 12, cy + 7, 26, 4);
          ctx.fillStyle = "#cbd5e1";
          ctx.fillRect(col.x + 12, cy + 16, 54, 4);
        }
      });
    } else if (kind === "reading" || kind === "researching") {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, width, 20);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(0, 20, 74, height - 20);
      ctx.fillStyle = kind === "researching" ? "#0284c7" : "#ca8a04";
      ctx.fillRect(90, 32, 130, 10);
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(90, 52, 195, 16);
      for (let i = 0; i < 6; i += 1) {
        ctx.fillStyle = i % 3 === 0 ? "#475569" : "#94a3b8";
        ctx.fillRect(90, 78 + i * 14, i % 2 === 0 ? 196 : 168, 5);
        ctx.fillStyle = "#94a3b8";
        ctx.fillRect(10, 32 + i * 16, 48, 5);
      }
    } else {
      ctx.fillStyle = "#0b1220";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#1d4ed8";
      ctx.fillRect(0, 0, width, 20);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(64, 58);
      ctx.lineTo(128, 96);
      ctx.lineTo(64, 132);
      ctx.moveTo(128, 96);
      ctx.lineTo(188, 64);
      ctx.stroke();

      for (const [bx, by, col] of [
        [34, 44, "#60a5fa"],
        [98, 82, "#38bdf8"],
        [34, 118, "#818cf8"],
        [158, 50, "#22d3ee"],
      ] as const) {
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(bx, by, 60, 26);
        ctx.fillStyle = col;
        ctx.fillRect(bx + 6, by + 8, 42, 6);
      }

      ctx.fillStyle = "#13223b";
      ctx.fillRect(232, 32, 74, 132);
      for (let i = 0; i < 6; i += 1) {
        ctx.fillStyle = i === 0 ? "#60a5fa" : "#cbd5e1";
        ctx.fillRect(240, 44 + i * 18, 54, 5);
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Menggambar tekstur layout tombol QWERTY mekanikal lengkap dengan spacebar, tombol fungsi, dan tombol aksen.
 */
function renderKeyboardLayoutTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 192;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#090d16";
    ctx.fillRect(0, 0, width, height);

    /**
     * Menggambar satu tombol keyboard beserta garis tepi dan legenda aksen opsional.
     */
    const drawKey = (
      x: number,
      y: number,
      w: number,
      h: number,
      fill: string,
      legend?: string,
    ): void => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 3);
      ctx.fill();
      ctx.strokeStyle = "#020617";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (legend) {
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(x + 4, y + 6, Math.min(w - 8, legend.length * 4), 2.5);
      }
    };

    const padX = 12;
    const rowH = 24;
    const rowGap = 5;

    // Menggambar baris 0 berisi tombol Esc aksen merah dan deretan tombol fungsi F1 hingga F12
    drawKey(padX, 10, 28, 20, "#ef4444", "ESC");
    for (let i = 0; i < 12; i += 1) {
      const groupGap = Math.floor(i / 4) * 10;
      drawKey(padX + 44 + i * 33 + groupGap, 10, 28, 20, "#1e293b", "F");
    }

    // Menggambar baris 1 berisi tombol angka dan backspace
    const row1Y = 38;
    for (let i = 0; i < 13; i += 1) {
      drawKey(padX + i * 31, row1Y, 27, rowH, "#273449", "K");
    }
    drawKey(padX + 13 * 31, row1Y, 85, rowH, "#334155", "BKSP");

    // Menggambar baris 2 berisi tombol Tab dan deret QWERTY
    const row2Y = row1Y + rowH + rowGap;
    drawKey(padX, row2Y, 44, rowH, "#334155", "TAB");
    for (let i = 0; i < 12; i += 1) {
      drawKey(padX + 48 + i * 31, row2Y, 27, rowH, "#273449", "Q");
    }
    drawKey(padX + 48 + 12 * 31, row2Y, 68, rowH, "#334155", "SL");

    // Menggambar baris 3 berisi tombol Caps Lock, home row, dan Enter aksen cyan
    const row3Y = row2Y + rowH + rowGap;
    drawKey(padX, row3Y, 54, rowH, "#334155", "CAPS");
    for (let i = 0; i < 11; i += 1) {
      drawKey(padX + 58 + i * 31, row3Y, 27, rowH, "#273449", "A");
    }
    drawKey(padX + 58 + 11 * 31, row3Y, 89, rowH, "#0284c7", "ENTER");

    // Menggambar baris 4 berisi tombol Shift kiri, baris bawah huruf, Shift kanan, dan panah atas
    const row4Y = row3Y + rowH + rowGap;
    drawKey(padX, row4Y, 68, rowH, "#334155", "SHF");
    for (let i = 0; i < 10; i += 1) {
      drawKey(padX + 72 + i * 31, row4Y, 27, rowH, "#273449", "Z");
    }
    drawKey(padX + 72 + 10 * 31, row4Y, 70, rowH, "#334155", "SHF");
    drawKey(padX + 456, row4Y, 28, rowH, "#1e293b", "^");

    // Menggambar baris 5 berisi tombol modifier, spacebar panjang, dan tiga tombol panah bawah
    const row5Y = row4Y + rowH + rowGap;
    drawKey(padX, row5Y, 38, rowH, "#334155", "CTL");
    drawKey(padX + 42, row5Y, 36, rowH, "#334155", "WIN");
    drawKey(padX + 82, row5Y, 38, rowH, "#334155", "ALT");
    drawKey(padX + 124, row5Y, 178, rowH, "#334155");
    drawKey(padX + 306, row5Y, 38, rowH, "#334155", "ALT");
    drawKey(padX + 348, row5Y, 38, rowH, "#334155", "CTL");
    drawKey(padX + 424, row5Y, 28, rowH, "#1e293b", "<");
    drawKey(padX + 456, row5Y, 28, rowH, "#1e293b", "v");
    drawKey(padX + 488, row5Y, 28, rowH, "#1e293b", ">");
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Membangun cache tekstur bersama untuk layar monitor dan layout keyboard agar tidak didispose ulang saat rebuild meja kerja.
 */
export function createWorkstationPropsCache(): WorkstationPropsCache {
  const screenTextures = new Map<ActiveMonitorKind, THREE.CanvasTexture>();
  let keyboardTexture: THREE.CanvasTexture | null = null;

  /**
   * Mengambil tekstur layar monitor dari cache atau merender tekstur baru sesuai kategori aktivitas aktif.
   */
  const getScreenTexture = (kind: ActiveMonitorKind): THREE.CanvasTexture => {
    const cached = screenTextures.get(kind);
    if (cached) {
      return cached;
    }
    const created = renderMonitorScreenTexture(kind);
    screenTextures.set(kind, created);
    return created;
  };

  /**
   * Mengambil tekstur layout tombol keyboard bersama dari cache atau merender satu kali saat pemakaian awal.
   */
  const getKeyboardTexture = (): THREE.CanvasTexture => {
    if (!keyboardTexture) {
      keyboardTexture = renderKeyboardLayoutTexture();
    }
    return keyboardTexture;
  };

  /**
   * Membebaskan seluruh tekstur layar monitor dan tekstur keyboard yang tersimpan di dalam cache.
   */
  const dispose = (): void => {
    for (const texture of screenTextures.values()) {
      texture.dispose();
    }
    screenTextures.clear();
    keyboardTexture?.dispose();
    keyboardTexture = null;
  };

  return { getScreenTexture, getKeyboardTexture, dispose };
}

/**
 * Membangun perangkat monitor modern dengan V-stand metalik, tiang miring ergonomis, bezel 3-sisi ultra-tipis, dan layar kaca gelap.
 */
export function createWorkstationMonitor(
  monitorWidth: number,
  monitorHeight: number,
  deskZ: number,
  darkMetalMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial | null,
): WorkstationMonitorParts {
  const monitorGroup = tagBlueprintObject(new THREE.Group(), { key: "workstationMonitor" });

  const bezelMat = makeSharedDeskMat(0x0f172a, 0.52, 0.25);
  const rearMat = makeSharedDeskMat(0x1e293b, 0.48, 0.32);
  const chinMat = makeSharedDeskMat(0x263142, 0.32, 0.68);
  const standMetalMat = makeSharedDeskMat(0x475569, 0.32, 0.72);

  // Membuat dudukan V-stand ramping metalik dengan kaki menyebar ke depan
  const rearHub = new THREE.Mesh(getSharedBoxGeometry(0.11, 0.012, 0.06), standMetalMat);
  rearHub.position.set(0, 0.806, deskZ - 0.245);
  rearHub.castShadow = true;
  rearHub.receiveShadow = true;
  monitorGroup.add(rearHub);

  const legGeom = getSharedBoxGeometry(0.024, 0.011, 0.18);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(legGeom, standMetalMat);
    leg.position.set(side * 0.072, 0.8055, deskZ - 0.178);
    leg.rotation.y = -side * 0.62;
    leg.castShadow = true;
    leg.receiveShadow = true;
    monitorGroup.add(leg);
  }

  // Membuat tiang penyangga miring ergonomis sekitar 8 derajat dan engsel VESA
  const neck = new THREE.Mesh(getSharedBoxGeometry(0.044, 0.28, 0.028), standMetalMat);
  neck.position.set(0, 0.95, deskZ - 0.238);
  neck.rotation.x = -THREE.MathUtils.degToRad(8);
  neck.castShadow = true;
  monitorGroup.add(neck);

  const vesaHinge = new THREE.Mesh(getSharedBoxGeometry(0.12, 0.08, 0.032), darkMetalMat);
  vesaHinge.position.set(0, 1.1, deskZ - 0.228);
  vesaHinge.castShadow = true;
  monitorGroup.add(vesaHinge);

  // Memiringkan panel layar monitor 4 derajat ke atas menghadap pandangan avatar
  const panelPivot = new THREE.Group();
  panelPivot.position.set(0, 1.15, deskZ - 0.195);
  panelPivot.rotation.x = -THREE.MathUtils.degToRad(4);
  monitorGroup.add(panelPivot);

  const rearBody = new THREE.Mesh(
    getSharedBoxGeometry(monitorWidth * 0.68, monitorHeight * 0.6, 0.022),
    rearMat,
  );
  rearBody.position.set(0, 0, -0.02);
  rearBody.castShadow = true;
  panelPivot.add(rearBody);

  const backing = new THREE.Mesh(
    getSharedBoxGeometry(monitorWidth, monitorHeight, 0.014),
    bezelMat,
  );
  backing.position.set(0, 0, -0.007);
  backing.castShadow = true;
  panelPivot.add(backing);

  const slimBorder = 0.011;
  const chinHeight = 0.028;

  const topFrame = new THREE.Mesh(
    getSharedBoxGeometry(monitorWidth, slimBorder, 0.004),
    bezelMat,
  );
  topFrame.position.set(0, monitorHeight / 2 - slimBorder / 2, 0.002);
  panelPivot.add(topFrame);

  const sideFrameGeom = getSharedBoxGeometry(slimBorder, monitorHeight, 0.004);
  for (const side of [-1, 1]) {
    const sideFrame = new THREE.Mesh(sideFrameGeom, bezelMat);
    sideFrame.position.set(side * (monitorWidth / 2 - slimBorder / 2), 0, 0.002);
    panelPivot.add(sideFrame);
  }

  const chinBar = new THREE.Mesh(
    getSharedBoxGeometry(monitorWidth, chinHeight, 0.006),
    chinMat,
  );
  chinBar.position.set(0, -monitorHeight / 2 + chinHeight / 2, 0.0025);
  panelPivot.add(chinBar);

  if (accentMat) {
    const chinAccent = new THREE.Mesh(
      getSharedBoxGeometry(monitorWidth - 0.04, 0.006, 0.007),
      accentMat,
    );
    chinAccent.position.set(0, -monitorHeight / 2 + 0.004, 0.003);
    panelPivot.add(chinAccent);

    const rearAccent = new THREE.Mesh(
      getSharedBoxGeometry(monitorWidth * 0.42, 0.01, 0.005),
      accentMat,
    );
    rearAccent.position.set(0, monitorHeight * 0.16, -0.032);
    panelPivot.add(rearAccent);
  }

  // Membuat material LED daya dan material layar unik per meja karena keduanya dimutasi dinamis
  const powerLedMaterial = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.3,
    metalness: 0.1,
    emissive: 0x000000,
    emissiveIntensity: 0,
  });
  const powerLed = new THREE.Mesh(getSharedBoxGeometry(0.012, 0.004, 0.003), powerLedMaterial);
  powerLed.position.set(monitorWidth / 2 - 0.034, -monitorHeight / 2 + chinHeight / 2, 0.006);
  panelPivot.add(powerLed);

  const screenMaterial = new THREE.MeshStandardMaterial({
    color: 0x070b14,
    roughness: 0.14,
    metalness: 0.18,
    emissive: 0x000000,
    emissiveIntensity: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  screenMaterial.userData.usesSharedTexture = true;

  const screenPanel = new THREE.Mesh(
    getSharedPlaneGeometry(monitorWidth - slimBorder * 2.2, monitorHeight - chinHeight - slimBorder),
    screenMaterial,
  );
  screenPanel.position.set(0, (chinHeight - slimBorder) / 2, 0.002);
  panelPivot.add(screenPanel);

  return { monitorGroup, screenMaterial, powerLedMaterial };
}

/**
 * Membangun keyboard mekanikal ergonomis miring 6 derajat lengkap dengan kaki belakang dan tekstur layout tombol QWERTY.
 */
export function createDeskKeyboard(
  deskZ: number,
  darkMetalMat: THREE.MeshStandardMaterial,
  propsCache: WorkstationPropsCache,
): THREE.Group {
  const keyboard = tagBlueprintObject(new THREE.Group(), { key: "deskKeyboard" });
  keyboard.position.set(DESK_KEYBOARD_LOCAL_X, DESK_SURFACE_Y, deskZ + DESK_INPUT_OFFSET_Z);

  // Memasang kaki penyangga belakang tipis untuk kemiringan ergonomis
  const footGeom = getSharedBoxGeometry(0.024, 0.012, 0.016);
  for (const footX of [-0.15, 0.15]) {
    const foot = new THREE.Mesh(footGeom, darkMetalMat);
    foot.position.set(footX, 0.006, -0.056);
    keyboard.add(foot);
  }

  const chassisGroup = new THREE.Group();
  chassisGroup.position.set(0, 0.013, 0);
  chassisGroup.rotation.x = THREE.MathUtils.degToRad(6);
  keyboard.add(chassisGroup);

  const frameMat = makeSharedDeskMat(0x1e293b, 0.58, 0.22);
  const deckMat = makeSharedDeskMat(0x0f172a, 0.65, 0.15);
  const keycapTexture = propsCache.getKeyboardTexture();
  const keyTopMat = new THREE.MeshStandardMaterial({
    map: keycapTexture,
    roughness: 0.65,
    metalness: 0.08,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  keyTopMat.userData.usesSharedTexture = true;

  const outerCase = new THREE.Mesh(getSharedBoxGeometry(0.42, 0.014, 0.15), frameMat);
  outerCase.castShadow = true;
  outerCase.receiveShadow = true;
  chassisGroup.add(outerCase);

  const innerDeck = new THREE.Mesh(getSharedBoxGeometry(0.398, 0.006, 0.132), deckMat);
  innerDeck.position.set(0, 0.007, 0);
  chassisGroup.add(innerDeck);

  const keyBlock = new THREE.Mesh(getSharedBoxGeometry(0.388, 0.008, 0.122), frameMat);
  keyBlock.position.set(0, 0.011, 0);
  chassisGroup.add(keyBlock);

  const keyLayoutPlane = new THREE.Mesh(getSharedPlaneGeometry(0.386, 0.12), keyTopMat);
  keyLayoutPlane.rotation.x = -Math.PI / 2;
  keyLayoutPlane.position.set(0, 0.0155, 0);
  chassisGroup.add(keyLayoutPlane);

  // Menambahkan tonjolan mikro 3D untuk tombol Esc, Enter, dan Spacebar agar profil keyboard lebih berdimensi
  const escCap = new THREE.Mesh(
    getSharedBoxGeometry(0.02, 0.004, 0.013),
    makeSharedDeskMat(0xef4444, 0.55, 0.1),
  );
  escCap.position.set(-0.174, 0.0165, -0.047);
  chassisGroup.add(escCap);

  const enterCap = new THREE.Mesh(
    getSharedBoxGeometry(0.056, 0.004, 0.015),
    makeSharedDeskMat(0x0284c7, 0.55, 0.1),
  );
  enterCap.position.set(0.145, 0.0165, 0.009);
  chassisGroup.add(enterCap);

  const spaceCap = new THREE.Mesh(
    getSharedBoxGeometry(0.134, 0.004, 0.015),
    makeSharedDeskMat(0x334155, 0.58, 0.15),
  );
  spaceCap.position.set(-0.026, 0.0165, 0.048);
  chassisGroup.add(spaceCap);

  return keyboard;
}

/**
 * Membangun set mousepad kain terang dingin bertepi biru kontras dan mouse ergonomis berkontur organik di sisi kanan keyboard.
 */
export function createDeskMouseSet(
  deskZ: number,
  darkMetalMat: THREE.MeshStandardMaterial,
): WorkstationMouseParts {
  const mouseSet = tagBlueprintObject(new THREE.Group(), { key: "deskMouseSet" });

  const restX = DESK_MOUSE_LOCAL_X;
  const restY = DESK_SURFACE_Y + 0.005;
  const restZ = deskZ + DESK_INPUT_OFFSET_Z;

  const padMat = makeSharedDeskMat(0xdbeafe, 0.92, 0.04);
  const padEdgeMat = makeSharedDeskMat(0x0284c7, 0.85, 0.08);
  const shellMat = makeSharedDeskMat(0x1e293b, 0.38, 0.22);
  const grooveMat = makeSharedDeskMat(0x090d16, 0.5, 0.1);
  const wheelMat = makeSharedDeskMat(0x0f172a, 0.65, 0.15);
  const metallicAccentMat = makeSharedDeskMat(0x94a3b8, 0.3, 0.72);

  const mousepad = new THREE.Mesh(getSharedBoxGeometry(0.22, 0.005, 0.2), padMat);
  mousepad.position.set(restX, DESK_SURFACE_Y + 0.0025, restZ);
  mousepad.receiveShadow = true;
  mouseSet.add(mousepad);

  const padTrim = new THREE.Mesh(getSharedBoxGeometry(0.224, 0.003, 0.204), padEdgeMat);
  padTrim.position.set(restX, DESK_SURFACE_Y + 0.0015, restZ);
  mouseSet.add(padTrim);

  const mouseGroup = new THREE.Group();
  mouseGroup.position.set(restX, restY, restZ);
  mouseSet.add(mouseGroup);

  const glideBase = new THREE.Mesh(
    getSharedCylinderGeometry(0.028, 0.03, 0.004, 16),
    darkMetalMat,
  );
  glideBase.scale.set(1, 1, 1.56);
  glideBase.position.set(0, 0.002, 0);
  mouseGroup.add(glideBase);

  const ergonomicShell = new THREE.Mesh(getSharedSphereGeometry(0.032, 18, 12), shellMat);
  ergonomicShell.scale.set(0.95, 0.66, 1.54);
  ergonomicShell.position.set(0, 0.011, 0.004);
  ergonomicShell.rotation.x = 0.09;
  ergonomicShell.castShadow = true;
  mouseGroup.add(ergonomicShell);

  const buttonGap = new THREE.Mesh(getSharedBoxGeometry(0.0025, 0.005, 0.042), grooveMat);
  buttonGap.position.set(0, 0.0235, -0.022);
  mouseGroup.add(buttonGap);

  const scrollWheel = new THREE.Mesh(
    getSharedCylinderGeometry(0.006, 0.006, 0.006, 12),
    wheelMat,
  );
  scrollWheel.rotation.z = Math.PI / 2;
  scrollWheel.position.set(0, 0.025, -0.024);
  mouseGroup.add(scrollWheel);

  const rimGeom = getSharedCylinderGeometry(0.0056, 0.0056, 0.0014, 12);
  for (const rimX of [-0.0034, 0.0034]) {
    const rim = new THREE.Mesh(rimGeom, metallicAccentMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(rimX, 0.025, -0.024);
    mouseGroup.add(rim);
  }

  const dpiButton = new THREE.Mesh(
    getSharedBoxGeometry(0.0045, 0.0035, 0.008),
    metallicAccentMat,
  );
  dpiButton.position.set(0, 0.0265, -0.009);
  mouseGroup.add(dpiButton);

  return { mouseSet, mouseGroup, restX, restY, restZ };
}

/**
 * Membangun papan nama meja 3D miring di pojok depan meja dengan arah wajah menghadap kamera selatan dunia.
 */
export function createDeskNameplate(
  label: string,
  accentColor: number,
  deskZ: number,
  deskWidth: number,
  deskDepth: number,
  facingSouth: boolean,
): THREE.Group {
  const nameplateGroup = tagBlueprintObject(new THREE.Group(), { key: "deskNameplate" });
  nameplateGroup.position.set(
    -deskWidth / 2 + 0.34,
    DESK_SURFACE_Y,
    deskZ + (facingSouth ? -(deskDepth / 2 - 0.13) : deskDepth / 2 - 0.13),
  );
  nameplateGroup.rotation.y = facingSouth ? Math.PI : 0;

  const r = (accentColor >> 16) & 0xff;
  const g = (accentColor >> 8) & 0xff;
  const b = accentColor & 0xff;
  const labelTexture = createLabelTexture(label, {
    width: 320,
    height: 72,
    backgroundColor: "rgba(15, 23, 42, 0.92)",
    borderColor: `rgba(${r}, ${g}, ${b}, 0.88)`,
    fontSize: 26,
  });

  const standMat = makeSharedDeskMat(0x1e293b, 0.45, 0.45);
  const accentTrimMat = makeSharedDeskMat(accentColor, 0.38, 0.4);

  const footBase = new THREE.Mesh(getSharedBoxGeometry(0.36, 0.01, 0.065), standMat);
  footBase.position.set(0, 0.005, 0);
  footBase.castShadow = true;
  nameplateGroup.add(footBase);

  const frontAccent = new THREE.Mesh(getSharedBoxGeometry(0.36, 0.006, 0.012), accentTrimMat);
  frontAccent.position.set(0, 0.008, 0.028);
  nameplateGroup.add(frontAccent);

  // Memiringkan wadah label sebesar 35 derajat ke atas agar terbaca jelas dari sudut kamera overview
  const tiltedFace = new THREE.Group();
  tiltedFace.position.set(0, 0.038, 0);
  tiltedFace.rotation.x = -THREE.MathUtils.degToRad(35);

  const backing = new THREE.Mesh(getSharedBoxGeometry(0.36, 0.081, 0.012), standMat);
  backing.position.set(0, 0, -0.006);
  backing.castShadow = true;
  tiltedFace.add(backing);

  const facePlane = new THREE.Mesh(
    getSharedPlaneGeometry(0.35, 0.078),
    new THREE.MeshBasicMaterial({
      map: labelTexture,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  facePlane.position.set(0, 0, 0.001);
  tiltedFace.add(facePlane);

  nameplateGroup.add(tiltedFace);
  return nameplateGroup;
}

export { createSpecialtyDeskProps };
