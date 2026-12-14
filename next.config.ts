import type { NextConfig } from "next";

/**
 * Menentukan batas jumlah worker build Next.js dari variabel lingkungan NEXT_BUILD_WORKERS.
 */
const parsedWorkers = Number(process.env.NEXT_BUILD_WORKERS);
const buildWorkers = Number.isInteger(parsedWorkers) && parsedWorkers > 0 ? parsedWorkers : 2;
const isDevelopment = process.env.NODE_ENV !== "production";

/**
 * Menyusun direktif Content-Security-Policy yang ketat serta kompatibel dengan Next.js 16, Three.js/WebGL, dan SSE.
 * Mempertahankan 'unsafe-inline' pada script-src produksi untuk inline script __next_f dan THEME_INIT_SCRIPT di layout.tsx,
 * sembari menonaktifkan 'unsafe-eval' produksi serta memblokir inline event handler melalui script-src-attr 'none'.
 */
function buildContentSecurityPolicy(): string {
  const scriptSrc = isDevelopment ? "'self' 'unsafe-inline' 'unsafe-eval'" : "'self' 'unsafe-inline'";
  const connectSrc = isDevelopment ? "'self' ws: wss:" : "'self'";

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${connectSrc}`,
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "media-src 'none'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * Menghasilkan daftar header keamanan HTTP standar untuk seluruh rute aplikasi.
 */
function createSecurityHeaders(): Array<{ key: string; value: string }> {
  return [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "no-referrer" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    { key: "Content-Security-Policy", value: buildContentSecurityPolicy() },
  ];
}

/**
 * Mengonfigurasi Next.js dengan mode keluaran standalone, penonaktifan header X-Powered-By, batas worker build, dan header keamanan HTTP.
 */
const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  experimental: {
    cpus: buildWorkers,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: createSecurityHeaders(),
      },
    ];
  },
};

export default nextConfig;
