import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME, getAuthConfig } from "./config";
import { verifySessionToken } from "./session";

/**
 * Memeriksa apakah permintaan masuk menggunakan protokol HTTPS dengan mencegah efek samping header x-forwarded-proto pada nextUrl.protocol saat TRUST_PROXY tidak aktif.
 */
export function isHttpsRequest(request: NextRequest): boolean {
  const rawForwardedProto = request.headers.get("x-forwarded-proto")?.toLowerCase() ?? "";
  if (process.env.TRUST_PROXY !== "true") {
    // Menolak kenaikan status HTTPS dari nextUrl.protocol yang dipicu oleh header x-forwarded-proto internal Next.js.
    return !rawForwardedProto.includes("https") && request.nextUrl.protocol === "https:";
  }

  const forwardedProto = rawForwardedProto.split(",")[0]?.trim();
  return request.nextUrl.protocol === "https:" || forwardedProto === "https";
}

/**
 * Memvalidasi cookie sesi untuk endpoint API terproteksi dan mengembalikan respons error HTTP 401 atau 503 apabila tidak sah.
 */
export async function requireApiSession(request: NextRequest): Promise<NextResponse | null> {
  const config = getAuthConfig();
  if (!config.enabled) return null;

  if (!config.isConfigured) {
    return NextResponse.json(
      { error: "Konfigurasi autentikasi server belum lengkap." },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token, config.secret, config.username);
  if (!session) {
    return NextResponse.json(
      { error: "Autentikasi diperlukan." },
      {
        status: 401,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  return null;
}
