import * as THREE from "three";

/**
 * Mendefinisikan opsi gaya untuk pembuatan tekstur label berbasis canvas.
 */
export interface LabelTextureOptions {
  width?: number;
  height?: number;
  backgroundColor?: string;
  borderColor?: string;
  textColor?: string;
  fontSize?: number;
  subtitle?: string;
  statusColor?: string;
}

/**
 * Menghasilkan nilai hash numerik deterministik dari string untuk pemetaan warna dan aktivitas.
 */
export function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Memotong teks yang melebihi batas karakter agar tetap proporsional dan mudah dibaca pada tekstur 3D.
 */
export function truncateLabelText(value: string, maxLength: number): string {
  const clean = value.trim();
  if (maxLength <= 0) {
    return "";
  }
  if (maxLength < 3) {
    return clean.slice(0, maxLength);
  }
  return clean.length > maxLength ? `${clean.slice(0, maxLength - 3).trimEnd()}...` : clean;
}

/**
 * Membuat tekstur canvas beresolusi tinggi untuk papan nama area, label rak server, dan badge 2 baris avatar.
 */
export function createLabelTexture(
  text: string,
  options: LabelTextureOptions = {},
): THREE.CanvasTexture {
  const width = options.width ?? 512;
  const height = options.height ?? 128;
  const bg = options.backgroundColor ?? "rgba(15, 23, 42, 0.88)";
  const border = options.borderColor ?? "rgba(148, 163, 184, 0.45)";
  const textColor = options.textColor ?? "#f8fafc";
  const fontSize = options.fontSize ?? 42;
  const hasSubtitle = Boolean(options.subtitle?.trim());

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, width, height);

    const radius = Math.min(20, height / 4);
    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(4, 4, width - 8, height - 8, radius);
    ctx.fill();
    ctx.stroke();

    const primaryY = hasSubtitle ? height * 0.35 : height * 0.52;
    ctx.textBaseline = "middle";
    ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;

    if (options.statusColor && hasSubtitle) {
      // Baris 1: titik indikator status sejajar dengan nama agent dan terpusat secara horizontal
      const dotRadius = Math.max(8, Math.round(fontSize * 0.3));
      const dotGap = 12;
      const maxNameWidth = width - 48 - dotRadius * 2 - dotGap;
      const measuredNameWidth = Math.min(ctx.measureText(text).width, maxNameWidth);
      const rowWidth = dotRadius * 2 + dotGap + measuredNameWidth;
      const startX = (width - rowWidth) / 2;

      ctx.fillStyle = options.statusColor;
      ctx.beginPath();
      ctx.arc(startX + dotRadius, primaryY, dotRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = textColor;
      ctx.textAlign = "left";
      ctx.fillText(text, startX + dotRadius * 2 + dotGap, primaryY, maxNameWidth);
    } else {
      const textOffsetX = options.statusColor ? 22 : 0;
      if (options.statusColor) {
        ctx.fillStyle = options.statusColor;
        ctx.beginPath();
        ctx.arc(38, primaryY, 13, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = textColor;
      ctx.textAlign = "center";
      const centerX = width / 2 + textOffsetX * 0.5;
      const maxTextWidth = width - (options.statusColor ? 84 : 36);
      ctx.fillText(text, centerX, primaryY, maxTextWidth);
    }

    if (hasSubtitle && options.subtitle) {
      const subtitleText = truncateLabelText(options.subtitle, 34);
      ctx.fillStyle = "#e2e8f0";
      ctx.textAlign = "center";
      ctx.font = `500 ${Math.round(fontSize * 0.62)}px system-ui, -apple-system, sans-serif`;
      ctx.fillText(subtitleText, width / 2, height * 0.72, width - 36);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Membersihkan seluruh tekstur yang melekat pada sebuah material Three.js.
 */
function disposeMaterialTextures(material: THREE.Material): void {
  const matRecord = material as unknown as Record<string, unknown>;
  for (const key of Object.keys(matRecord)) {
    const prop = matRecord[key];
    if (prop instanceof THREE.Texture) {
      prop.dispose();
    }
  }
}

/**
 * Membersihkan sebuah material Three.js beserta seluruh tekstur yang melekat padanya.
 */
export function disposeMaterial(material: THREE.Material | null | undefined): void {
  if (!material || material.userData?.sharedAsset === true) {
    return;
  }
  disposeMaterialTextures(material);
  material.dispose();
}

/**
 * Memeriksa apakah objek 3D beserta seluruh leluhurnya berstatus terlihat (visible).
 */
export function isObjectChainVisible(target: THREE.Object3D): boolean {
  let current: THREE.Object3D | null = target;
  while (current) {
    if (!current.visible) {
      return false;
    }
    current = current.parent;
  }
  return true;
}

/**
 * Membebaskan seluruh memori geometri, material, tekstur, dan shadow map lampu dari sebuah subtree Object3D.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.Points) {
      if (node.geometry && node.geometry.userData?.sharedAsset !== true) {
        node.geometry.dispose();
      }
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        disposeMaterial(material);
      }
      return;
    }

    if (node instanceof THREE.Sprite) {
      disposeMaterial(node.material);
      return;
    }

    if (
      node instanceof THREE.DirectionalLight ||
      node instanceof THREE.SpotLight ||
      node instanceof THREE.PointLight
    ) {
      node.shadow.map?.dispose();
      node.dispose();
      return;
    }

    if (node instanceof THREE.Light) {
      node.dispose();
    }
  });
}

/**
 * Menghapus seluruh anak objek dari sebuah grup sekaligus membebaskan memori GPU terkait.
 */
export function clearGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    disposeObject3D(child);
    group.remove(child);
  }
}
