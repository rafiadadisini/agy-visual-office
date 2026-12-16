import * as THREE from "three";
import { AREA_BOUNDS, FLOOR_SURFACE_Y } from "@/lib/three/area";
import { tagBlueprintObject } from "@/lib/three/scene/blueprintNames";
import {
  getSharedBoxGeometry,
  getSharedCylinderGeometry,
  getSharedPlaneGeometry,
  getSharedStandardMaterial,
} from "@/lib/three/sharedAssets";
import type { IdleActivityType, SceneSlot } from "@/lib/three/types";

/**
 * Menyediakan daftar slot berdiri tambahan pada ruang lantai bebas furnitur di working area untuk avatar aktif fallback.
 */
export const WORKING_OVERFLOW_SLOTS: readonly SceneSlot[] = [
  { x: -6.4, y: FLOOR_SURFACE_Y, z: -0.2, rotationY: Math.PI },
  { x: -2.8, y: FLOOR_SURFACE_Y, z: -0.2, rotationY: Math.PI },
  { x: 0.8, y: FLOOR_SURFACE_Y, z: -0.2, rotationY: Math.PI },
  { x: 4.4, y: FLOOR_SURFACE_Y, z: -0.2, rotationY: Math.PI },
  { x: -6.4, y: FLOOR_SURFACE_Y, z: 6.0, rotationY: Math.PI },
  { x: -2.8, y: FLOOR_SURFACE_Y, z: 6.0, rotationY: Math.PI },
  { x: 0.8, y: FLOOR_SURFACE_Y, z: 6.0, rotationY: Math.PI },
  { x: 4.4, y: FLOOR_SURFACE_Y, z: 6.0, rotationY: Math.PI },
  { x: -6.4, y: FLOOR_SURFACE_Y, z: -6.4, rotationY: 0 },
  { x: -2.8, y: FLOOR_SURFACE_Y, z: -6.4, rotationY: 0 },
  { x: 0.8, y: FLOOR_SURFACE_Y, z: -6.4, rotationY: 0 },
  { x: 4.4, y: FLOOR_SURFACE_Y, z: -6.4, rotationY: 0 },
];

/**
 * Menyediakan daftar slot aktivitas santai di lounge area untuk avatar berstatus idle.
 */
export const LOUNGE_ACTIVITY_SLOTS: Record<
  Exclude<IdleActivityType, "walking_lounge">,
  readonly SceneSlot[]
> = {
  sitting_sofa: [
    { x: 26.61, y: FLOOR_SURFACE_Y, z: 3.4, rotationY: Math.PI / 2 },
    { x: 26.61, y: FLOOR_SURFACE_Y, z: 5.0, rotationY: Math.PI / 2 },
  ],
  drinking_coffee: [
    { x: 28.65, y: FLOOR_SURFACE_Y, z: 2.2, rotationY: 0 },
    { x: 28.65, y: FLOOR_SURFACE_Y, z: 6.2, rotationY: Math.PI },
  ],
  reading_book: [
    { x: 25.8, y: FLOOR_SURFACE_Y, z: -4.4, rotationY: Math.PI / 5 },
    { x: 27.6, y: FLOOR_SURFACE_Y, z: -4.0, rotationY: -Math.PI / 8 },
    { x: 29.4, y: FLOOR_SURFACE_Y, z: -4.6, rotationY: -Math.PI / 4 },
    { x: 27.6, y: FLOOR_SURFACE_Y, z: -5.8, rotationY: Math.PI / 10 },
  ],
  playing_game: [
    { x: 18.5, y: FLOOR_SURFACE_Y, z: -5.59, rotationY: Math.PI },
    { x: 19.9, y: FLOOR_SURFACE_Y, z: -5.59, rotationY: Math.PI },
  ],
  eating: [
    { x: 18.0, y: FLOOR_SURFACE_Y, z: 3.4, rotationY: 0 },
    { x: 18.8, y: FLOOR_SURFACE_Y, z: 3.4, rotationY: 0 },
    { x: 19.6, y: FLOOR_SURFACE_Y, z: 3.4, rotationY: 0 },
    { x: 18.0, y: FLOOR_SURFACE_Y, z: 5.4, rotationY: Math.PI },
    { x: 18.8, y: FLOOR_SURFACE_Y, z: 5.4, rotationY: Math.PI },
    { x: 19.6, y: FLOOR_SURFACE_Y, z: 5.4, rotationY: Math.PI },
  ],
  using_pantry: [
    { x: 15.55, y: FLOOR_SURFACE_Y, z: 3.85, rotationY: -Math.PI / 2 },
    { x: 15.55, y: FLOOR_SURFACE_Y, z: 4.95, rotationY: -Math.PI / 2 },
    { x: 15.55, y: FLOOR_SURFACE_Y, z: 5.85, rotationY: -Math.PI / 2 },
  ],
};

/**
 * Mendefinisikan satu titik tujuan jalan santai di lounge area beserta arah hadap dan label lokasinya.
 */
export interface LoungeStrollPoint {
  x: number;
  z: number;
  rotationY: number;
  label: string;
}

/**
 * Menyediakan daftar 14 titik walkable di seluruh penjuru lounge area untuk rute jalan santai fleksibel berbasis A*.
 */
export const LOUNGE_STROLL_POINTS: readonly LoungeStrollPoint[] = [
  { x: 27.6, z: -7.2, rotationY: Math.PI, label: "Near North Bookshelf" },
  { x: 16.0, z: -5.8, rotationY: Math.PI / 2, label: "West Game Area Side" },
  { x: 22.8, z: -5.8, rotationY: -Math.PI / 2, label: "East Game Area Side" },
  { x: 15.6, z: -1.5, rotationY: Math.PI / 2, label: "Near North Corridor" },
  { x: 15.6, z: 1.5, rotationY: Math.PI / 2, label: "Near South Corridor" },
  { x: 19.2, z: -1.0, rotationY: 0, label: "Center West Zone" },
  { x: 23.4, z: 0.8, rotationY: -Math.PI / 4, label: "Center East Zone" },
  { x: 30.2, z: -2.0, rotationY: -Math.PI / 2, label: "Near Northeast Window" },
  { x: 30.2, z: 0.8, rotationY: -Math.PI / 2, label: "Near Southeast Window" },
  { x: 25.0, z: -2.2, rotationY: Math.PI / 4, label: "South Reading Zone" },
  { x: 24.8, z: 2.4, rotationY: Math.PI / 3, label: "Near North Sofa" },
  { x: 24.8, z: 6.8, rotationY: Math.PI * 0.75, label: "Near South Sofa" },
  { x: 22.2, z: 6.8, rotationY: -Math.PI * 0.75, label: "Near South Dining Table" },
  { x: 15.8, z: 2.6, rotationY: -Math.PI / 3, label: "Near West Pantry" },
];

/**
 * Membangun unit pantry minimalis di dinding barat lounge area dekat meja makan.
 */
function createLoungePantry(
  westWallInnerX: number,
  woodMat: THREE.MeshStandardMaterial,
  ceramicMat: THREE.MeshStandardMaterial,
  darkMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const pantry = tagBlueprintObject(new THREE.Group(), { key: "loungePantry" });

  const centerZ = 4.8;
  const cabinetDepth = 0.7;
  const cabinetHeight = 0.86;
  const cabinetWidthZ = 3.2;
  const cabinetCenterX = westWallInnerX + cabinetDepth / 2;

  const counterMat = getSharedStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 });
  const steelMat = getSharedStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.75 });
  const sinkBasinMat = getSharedStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.6 });
  const waterMat = getSharedStandardMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.72,
    roughness: 0.15,
  });

  // Membuat kabinet bawah dan permukaan countertop menempel presisi pada dinding dalam barat
  const cabinet = new THREE.Mesh(
    getSharedBoxGeometry(cabinetDepth, cabinetHeight, cabinetWidthZ),
    woodMat,
  );
  cabinet.position.set(cabinetCenterX, FLOOR_SURFACE_Y + cabinetHeight / 2, centerZ);
  cabinet.castShadow = true;
  cabinet.receiveShadow = true;
  pantry.add(cabinet);

  const doorGeom = getSharedBoxGeometry(0.02, 0.72, 0.92);
  for (const doorZ of [3.75, 4.8, 5.85]) {
    const doorPanel = new THREE.Mesh(doorGeom, counterMat);
    doorPanel.position.set(westWallInnerX + cabinetDepth + 0.01, FLOOR_SURFACE_Y + 0.43, doorZ);
    pantry.add(doorPanel);
  }

  const counterTopY = FLOOR_SURFACE_Y + cabinetHeight + 0.06;
  const countertop = new THREE.Mesh(getSharedBoxGeometry(0.74, 0.06, 3.24), counterMat);
  countertop.position.set(westWallInnerX + 0.37, counterTopY - 0.03, centerZ);
  countertop.castShadow = true;
  countertop.receiveShadow = true;
  pantry.add(countertop);

  // Membuat wastafel cekung beserta pipa kran air di sisi utara countertop
  const sinkZ = 3.85;
  const sinkRim = new THREE.Mesh(getSharedBoxGeometry(0.46, 0.025, 0.64), steelMat);
  sinkRim.position.set(westWallInnerX + 0.37, counterTopY + 0.0125, sinkZ);
  pantry.add(sinkRim);

  const sinkBasin = new THREE.Mesh(getSharedBoxGeometry(0.38, 0.02, 0.56), sinkBasinMat);
  sinkBasin.position.set(westWallInnerX + 0.37, counterTopY + 0.02, sinkZ);
  pantry.add(sinkBasin);

  const faucetPost = new THREE.Mesh(getSharedCylinderGeometry(0.02, 0.02, 0.24, 8), steelMat);
  faucetPost.position.set(westWallInnerX + 0.12, counterTopY + 0.12, sinkZ);
  pantry.add(faucetPost);

  const faucetSpout = new THREE.Mesh(getSharedBoxGeometry(0.16, 0.03, 0.03), steelMat);
  faucetSpout.position.set(westWallInnerX + 0.2, counterTopY + 0.23, sinkZ);
  pantry.add(faucetSpout);

  // Membuat unit microwave di bagian tengah countertop
  const microwaveZ = 4.95;
  const microwaveBody = new THREE.Mesh(getSharedBoxGeometry(0.42, 0.32, 0.56), counterMat);
  microwaveBody.position.set(westWallInnerX + 0.27, counterTopY + 0.16, microwaveZ);
  microwaveBody.castShadow = true;
  pantry.add(microwaveBody);

  const microwaveDoor = new THREE.Mesh(getSharedBoxGeometry(0.02, 0.22, 0.36), darkMat);
  microwaveDoor.position.set(westWallInnerX + 0.485, counterTopY + 0.16, microwaveZ - 0.05);
  pantry.add(microwaveDoor);

  const microwavePanel = new THREE.Mesh(getSharedBoxGeometry(0.02, 0.22, 0.1), steelMat);
  microwavePanel.position.set(westWallInnerX + 0.485, counterTopY + 0.16, microwaveZ + 0.2);
  pantry.add(microwavePanel);

  // Membuat dispenser air kompak di sisi selatan countertop
  const dispenserZ = 5.85;
  const dispenserBody = new THREE.Mesh(getSharedBoxGeometry(0.32, 0.36, 0.32), ceramicMat);
  dispenserBody.position.set(westWallInnerX + 0.26, counterTopY + 0.18, dispenserZ);
  dispenserBody.castShadow = true;
  pantry.add(dispenserBody);

  const dispenserTank = new THREE.Mesh(getSharedCylinderGeometry(0.1, 0.11, 0.2, 12), waterMat);
  dispenserTank.position.set(westWallInnerX + 0.26, counterTopY + 0.46, dispenserZ);
  pantry.add(dispenserTank);

  // Membuat rak cangkir dinding menempel di dinding barat bagian atas wastafel
  const wallShelf = new THREE.Mesh(getSharedBoxGeometry(0.24, 0.04, 1.15), woodMat);
  wallShelf.position.set(westWallInnerX + 0.12, FLOOR_SURFACE_Y + 1.38, 4.25);
  wallShelf.castShadow = true;
  pantry.add(wallShelf);

  const wallMugGeom = getSharedCylinderGeometry(0.055, 0.045, 0.11, 10);
  for (const mugZ of [3.9, 4.25, 4.6]) {
    const mug = new THREE.Mesh(wallMugGeom, ceramicMat);
    mug.position.set(westWallInnerX + 0.13, FLOOR_SURFACE_Y + 1.455, mugZ);
    pantry.add(mug);
  }

  return pantry;
}

/**
 * Membangun seluruh properti santai di lounge area (sofa, meja kopi, rak buku, area game, pantry, meja makan).
 */
export function createLoungeFurniture(gameScreenTexture: THREE.Texture): {
  group: THREE.Group;
  gameTvMaterial: THREE.MeshStandardMaterial;
} {
  const lounge = new THREE.Group();
  const fabricMat = getSharedStandardMaterial({ color: 0x5c7c72, roughness: 0.88 });
  const woodMat = getSharedStandardMaterial({ color: 0xa67c52, roughness: 0.7 });
  const ceramicMat = getSharedStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
  const darkMat = getSharedStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.4 });

  const northWallInnerZ = AREA_BOUNDS.lounge.minZ + 0.11;
  const westWallInnerX = AREA_BOUNDS.lounge.minX + 0.11;

  // Menempatkan sofa panjang di sisi barat meja kopi menghadap ke arah timur (+X) menuju TV dinding
  const sofaBase = tagBlueprintObject(
    new THREE.Mesh(getSharedBoxGeometry(0.86, 0.45, 3.4), fabricMat),
    { key: "loungeSofa" },
  );
  sofaBase.position.set(26.4, FLOOR_SURFACE_Y + 0.225, 4.2);
  sofaBase.castShadow = true;
  lounge.add(sofaBase);

  const sofaBack = tagBlueprintObject(
    new THREE.Mesh(getSharedBoxGeometry(0.24, 0.62, 3.4), fabricMat),
    { key: "loungeSofa" },
  );
  sofaBack.position.set(26.07, FLOOR_SURFACE_Y + 0.66, 4.2);
  sofaBack.castShadow = true;
  lounge.add(sofaBack);

  const armGeom = getSharedBoxGeometry(0.86, 0.42, 0.24);
  for (const armZ of [2.62, 5.78]) {
    const armrest = tagBlueprintObject(new THREE.Mesh(armGeom, fabricMat), { key: "loungeSofa" });
    armrest.position.set(26.4, FLOOR_SURFACE_Y + 0.5, armZ);
    lounge.add(armrest);
  }

  // Menempatkan meja kopi dan dua cangkir di zona timur selatan lounge area
  const coffeeTable = tagBlueprintObject(
    new THREE.Mesh(getSharedBoxGeometry(1.0, 0.08, 2.1), woodMat),
    { key: "loungeCoffeeTable" },
  );
  coffeeTable.position.set(28.65, FLOOR_SURFACE_Y + 0.42, 4.2);
  coffeeTable.castShadow = true;
  lounge.add(coffeeTable);

  const coffeeLegGeom = getSharedBoxGeometry(0.06, 0.4, 0.06);
  for (const [lx, lz] of [
    [-0.38, -0.85],
    [0.38, -0.85],
    [-0.38, 0.85],
    [0.38, 0.85],
  ]) {
    const leg = tagBlueprintObject(new THREE.Mesh(coffeeLegGeom, darkMat), {
      key: "loungeCoffeeTable",
    });
    leg.position.set(28.65 + lx, FLOOR_SURFACE_Y + 0.2, 4.2 + lz);
    lounge.add(leg);
  }

  const coffeeMugGeom = getSharedCylinderGeometry(0.07, 0.06, 0.14, 10);
  for (const mugZ of [3.7, 4.65]) {
    const mug = tagBlueprintObject(new THREE.Mesh(coffeeMugGeom, ceramicMat), { key: "coffeeMug" });
    mug.position.set(28.65, FLOOR_SURFACE_Y + 0.53, mugZ);
    lounge.add(mug);
  }

  // Membuat rak buku menempel presisi pada dinding dalam utara lounge area beserta koleksi buku
  const shelfDepth = 0.45;
  const shelfCenterZ = northWallInnerZ + shelfDepth / 2;
  const shelf = tagBlueprintObject(
    new THREE.Mesh(getSharedBoxGeometry(2.4, 2.0, shelfDepth), woodMat),
    { key: "loungeBookshelf" },
  );
  shelf.position.set(27.6, FLOOR_SURFACE_Y + 1.0, shelfCenterZ);
  shelf.castShadow = true;
  lounge.add(shelf);

  const bookColors = [0xb45309, 0x0f766e, 0x1d4ed8, 0x9f1239, 0x4d7c0f, 0x6d28d9];
  const bookGeom = getSharedBoxGeometry(0.28, 0.36, 0.3);
  for (let i = 0; i < 6; i += 1) {
    const book = tagBlueprintObject(
      new THREE.Mesh(
        bookGeom,
        getSharedStandardMaterial({ color: bookColors[i], roughness: 0.7 }),
      ),
      { key: "loungeBookshelf" },
    );
    book.position.set(26.75 + i * 0.34, FLOOR_SURFACE_Y + 1.4, shelfCenterZ + 0.09);
    lounge.add(book);
  }

  // Membuat 4 tempat duduk santai di area baca lengkap dengan sandaran punggung rendah
  const readingSeatGeom = getSharedBoxGeometry(0.76, 0.42, 0.56);
  const readingBackGeom = getSharedBoxGeometry(0.76, 0.38, 0.12);
  for (const seatSlot of LOUNGE_ACTIVITY_SLOTS.reading_book) {
    const readingChair = tagBlueprintObject(new THREE.Group(), { key: "loungeReadingChair" });
    readingChair.position.set(seatSlot.x, FLOOR_SURFACE_Y, seatSlot.z);
    readingChair.rotation.y = seatSlot.rotationY;

    const readingSeat = tagBlueprintObject(new THREE.Mesh(readingSeatGeom, fabricMat), {
      key: "loungeReadingChair",
    });
    readingSeat.position.set(0, 0.21, 0);
    readingSeat.castShadow = true;
    readingSeat.receiveShadow = true;
    readingChair.add(readingSeat);

    const readingBack = tagBlueprintObject(new THREE.Mesh(readingBackGeom, fabricMat), {
      key: "loungeReadingChair",
    });
    readingBack.position.set(0, 0.56, -0.22);
    readingBack.castShadow = true;
    readingBack.receiveShadow = true;
    readingChair.add(readingBack);

    lounge.add(readingChair);
  }

  // Menempatkan TV video game, kabinet, konsol, dan beanbag bermain game di sisi barat utara lounge area
  const tvCabinet = tagBlueprintObject(
    new THREE.Mesh(getSharedBoxGeometry(2.5, 0.52, 0.55), woodMat),
    { key: "gameTvCabinet" },
  );
  tvCabinet.position.set(19.2, FLOOR_SURFACE_Y + 0.26, -8.45);
  tvCabinet.castShadow = true;
  tvCabinet.receiveShadow = true;
  lounge.add(tvCabinet);

  const consoleBox = tagBlueprintObject(
    new THREE.Mesh(getSharedBoxGeometry(0.42, 0.1, 0.32), darkMat),
    { key: "gameConsole" },
  );
  consoleBox.position.set(19.2, FLOOR_SURFACE_Y + 0.57, -8.41);
  lounge.add(consoleBox);

  const tvFrame = tagBlueprintObject(
    new THREE.Mesh(getSharedBoxGeometry(2.0, 1.15, 0.1), darkMat),
    { key: "loungeGameTv" },
  );
  tvFrame.position.set(19.2, FLOOR_SURFACE_Y + 1.18, -8.5);
  tvFrame.castShadow = true;
  lounge.add(tvFrame);

  // Menjaga material layar TV game tetap unik karena intensitas emissive dimutasi per frame saat bermain
  const gameTvMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 0.35,
    map: gameScreenTexture,
    emissiveMap: gameScreenTexture,
    roughness: 0.2,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const tvDisplay = tagBlueprintObject(
    new THREE.Mesh(getSharedPlaneGeometry(1.84, 1.0), gameTvMaterial),
    { key: "loungeGameTv" },
  );
  tvDisplay.position.set(19.2, FLOOR_SURFACE_Y + 1.18, -8.44);
  lounge.add(tvDisplay);

  const beanbagGeom = getSharedCylinderGeometry(0.32, 0.38, 0.34, 12);
  const beanbagMat = getSharedStandardMaterial({ color: 0xc27849, roughness: 0.9 });
  for (const xSeat of [18.5, 19.9]) {
    const beanbag = tagBlueprintObject(new THREE.Mesh(beanbagGeom, beanbagMat), {
      key: "gameBeanbag",
    });
    beanbag.position.set(xSeat, FLOOR_SURFACE_Y + 0.17, -5.45);
    beanbag.castShadow = true;
    lounge.add(beanbag);
  }

  // Menambahkan pantry minimalis di dinding barat bagian selatan dekat meja makan
  lounge.add(createLoungePantry(westWallInnerX, woodMat, ceramicMat, darkMat));

  // Membuat sudut makan santai terdiri atas meja makan, 6 kursi makan, dan 6 piring
  const diningTable = tagBlueprintObject(
    new THREE.Mesh(getSharedBoxGeometry(2.6, 0.08, 1.25), woodMat),
    { key: "loungeDiningTable" },
  );
  diningTable.position.set(18.8, FLOOR_SURFACE_Y + 0.74, 4.4);
  diningTable.castShadow = true;
  lounge.add(diningTable);

  const diningLegGeom = getSharedBoxGeometry(0.07, 0.72, 0.07);
  for (const [lx, lz] of [
    [-1.15, -0.5],
    [1.15, -0.5],
    [-1.15, 0.5],
    [1.15, 0.5],
  ]) {
    const leg = tagBlueprintObject(new THREE.Mesh(diningLegGeom, darkMat), {
      key: "loungeDiningTable",
    });
    leg.position.set(18.8 + lx, FLOOR_SURFACE_Y + 0.36, 4.4 + lz);
    lounge.add(leg);
  }

  const diningSeatGeom = getSharedBoxGeometry(0.46, 0.06, 0.46);
  const diningBackGeom = getSharedBoxGeometry(0.46, 0.42, 0.06);
  const diningChairLegGeom = getSharedBoxGeometry(0.05, 0.42, 0.05);
  for (const chairSlot of LOUNGE_ACTIVITY_SLOTS.eating) {
    const chairGroup = tagBlueprintObject(new THREE.Group(), { key: "loungeDiningChair" });
    chairGroup.position.set(chairSlot.x, FLOOR_SURFACE_Y, chairSlot.z);
    chairGroup.rotation.y = chairSlot.rotationY;

    const chairSeat = tagBlueprintObject(new THREE.Mesh(diningSeatGeom, fabricMat), {
      key: "loungeDiningChair",
    });
    chairSeat.position.set(0, 0.43, 0);
    chairSeat.castShadow = true;
    chairGroup.add(chairSeat);

    const chairBack = tagBlueprintObject(new THREE.Mesh(diningBackGeom, woodMat), {
      key: "loungeDiningChair",
    });
    chairBack.position.set(0, 0.65, -0.2);
    chairBack.castShadow = true;
    chairGroup.add(chairBack);

    for (const [clx, clz] of [
      [-0.18, -0.18],
      [0.18, -0.18],
      [-0.18, 0.18],
      [0.18, 0.18],
    ]) {
      const chairLeg = tagBlueprintObject(new THREE.Mesh(diningChairLegGeom, darkMat), {
        key: "loungeDiningChair",
      });
      chairLeg.position.set(clx, 0.21, clz);
      chairGroup.add(chairLeg);
    }

    lounge.add(chairGroup);
  }

  const plateGeom = getSharedCylinderGeometry(0.2, 0.18, 0.03, 14);
  for (const [px, pz] of [
    [18.0, 4.1],
    [18.8, 4.1],
    [19.6, 4.1],
    [18.0, 4.7],
    [18.8, 4.7],
    [19.6, 4.7],
  ]) {
    const plate = tagBlueprintObject(new THREE.Mesh(plateGeom, ceramicMat), {
      key: "diningPlate",
    });
    plate.position.set(px, FLOOR_SURFACE_Y + 0.8, pz);
    lounge.add(plate);
  }

  return {
    group: lounge,
    gameTvMaterial,
  };
}
