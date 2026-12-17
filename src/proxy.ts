import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME, getAuthConfig, verifySessionToken } from "@/lib/auth";

const PUBLIC_PATHS = new Set<string>(["/login", "/api/health", "/icon.svg", "/favicon.ico"]);

/**
 * Memeriksa apakah path permintaan termasuk rute publik atau aset internal yang dikecualikan dari proteksi sesi.
 */
function isPublicRoute(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  if (pathname.startsWith("/_next/")) return true;
  if (pathname.startsWith("/login/")) return true;
  if (pathname === "/api/auth" || pathname.startsWith("/api/auth/")) return true;
  return false;
}

/**
 * Memeriksa apakah path permintaan menargetkan endpoint API backend.
 */
function isApiRoute(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

/**
 * Menerapkan proteksi sesi autentikasi pada seluruh halaman dan endpoint API Next.js saat AUTH_ENABLED aktif.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const config = getAuthConfig();
  if (!config.enabled) {
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;
  if (isPublicRoute(pathname)) {
    return NextResponse.next();
  }

  if (!config.isConfigured) {
    if (isApiRoute(pathname)) {
      return NextResponse.json(
        { error: "Konfigurasi autentikasi server belum lengkap." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token, config.secret, config.username);
  if (session) {
    return NextResponse.next();
  }

  if (isApiRoute(pathname)) {
    return NextResponse.json(
      { error: "Autentikasi diperlukan." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const loginUrl = new URL("/login", request.url);
  if (pathname !== "/") {
    loginUrl.searchParams.set("next", `${pathname}${search}`);
  }
  return NextResponse.redirect(loginUrl);
}

/**
 * Menentukan pola rute yang diproses oleh proxy autentikasi dengan mengecualikan aset statis Next.js.
 */
export const config = {
  matcher: ["/((?!_next/static/|_next/image/|(?:icon\\.svg|favicon\\.ico)$).*)"],
};
