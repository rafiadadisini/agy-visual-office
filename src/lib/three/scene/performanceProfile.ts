import { MAX_PIXEL_RATIO } from "./constants";

/**
 * Mendefinisikan tingkatan profil performa perenderan 3D di sisi klien.
 */
export type ClientRenderTier = "low" | "balanced" | "high";

/**
 * Mendefinisikan opsi input untuk menentukan profil perenderan WebGL klien.
 */
export interface ClientRenderProfileOptions {
  hardwareConcurrency?: number | null;
  deviceMemory?: number | null;
  isSoftwareRenderer?: boolean;
}

/**
 * Mendefinisikan parameter profil perenderan adaptif untuk renderer WebGL Three.js.
 */
export interface ClientRenderProfile {
  tier: ClientRenderTier;
  maxPixelRatio: number;
  targetFps: number;
  antialias: boolean;
  isSoftwareRenderer: boolean;
}

type NavigatorWithDeviceMemory = Navigator & {
  deviceMemory?: number;
};

const SOFTWARE_RENDERER_PATTERN = /swiftshader|llvmpipe|microsoft basic render/i;

/**
 * Memeriksa apakah nilai spesifikasi perangkat keras merupakan angka berhingga positif yang valid.
 */
function isPositiveFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Mendeteksi nama renderer WebGL berbasis perangkat lunak secara murni tanpa ketergantungan DOM.
 */
export function isSoftwareWebGLRenderer(rendererName: string | null | undefined): boolean {
  return typeof rendererName === "string" && SOFTWARE_RENDERER_PATTERN.test(rendererName);
}

/**
 * Membaca informasi renderer WebGL untuk mendeteksi penggunaan software renderer secara aman.
 */
export function detectSoftwareWebGLRenderer(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null | undefined,
): boolean {
  if (!gl) {
    return false;
  }
  try {
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const unmasked = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : null;
    if (typeof unmasked === "string" && isSoftwareWebGLRenderer(unmasked)) {
      return true;
    }
    const renderer = gl.getParameter(gl.RENDERER);
    return typeof renderer === "string" ? isSoftwareWebGLRenderer(renderer) : false;
  } catch {
    return false;
  }
}

/**
 * Menentukan profil perenderan klien berdasarkan kemampuan perangkat keras dan status software renderer.
 */
export function resolveClientRenderProfile(
  options: ClientRenderProfileOptions = {},
): ClientRenderProfile {
  const isSoftwareRenderer = Boolean(options.isSoftwareRenderer);
  const cores = isPositiveFiniteNumber(options.hardwareConcurrency)
    ? options.hardwareConcurrency
    : 0;
  const hasLowMemory =
    isPositiveFiniteNumber(options.deviceMemory) && options.deviceMemory <= 4;

  if (isSoftwareRenderer || cores <= 4 || hasLowMemory) {
    return {
      tier: "low",
      maxPixelRatio: 1,
      targetFps: 30,
      antialias: !isSoftwareRenderer,
      isSoftwareRenderer,
    };
  }

  return cores <= 8
    ? {
        tier: "balanced",
        maxPixelRatio: 1.5,
        targetFps: 45,
        antialias: true,
        isSoftwareRenderer: false,
      }
    : {
        tier: "high",
        maxPixelRatio: MAX_PIXEL_RATIO,
        targetFps: 60,
        antialias: true,
        isSoftwareRenderer: false,
      };
}

/**
 * Mendeteksi profil perenderan adaptif dari kapabilitas browser dan konteks WebGL aktif.
 */
export function detectClientRenderProfile(
  gl?: WebGLRenderingContext | WebGL2RenderingContext | null,
): ClientRenderProfile {
  const nav = typeof navigator !== "undefined" ? (navigator as NavigatorWithDeviceMemory) : null;
  return resolveClientRenderProfile({
    hardwareConcurrency: nav?.hardwareConcurrency,
    deviceMemory: nav?.deviceMemory,
    isSoftwareRenderer: detectSoftwareWebGLRenderer(gl),
  });
}
