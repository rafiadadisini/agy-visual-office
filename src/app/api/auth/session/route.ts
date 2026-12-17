import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME, getAuthConfig, verifySessionToken } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Menangani permintaan GET /api/auth/session untuk mengembalikan status sesi autentikasi saat ini tanpa cache.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const config = getAuthConfig();
  if (!config.enabled) {
    return NextResponse.json(
      {
        authEnabled: false,
        authenticated: false,
        username: null,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  if (!config.isConfigured) {
    return NextResponse.json(
      {
        authEnabled: true,
        authenticated: false,
        username: null,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token, config.secret, config.username);

  return NextResponse.json(
    {
      authEnabled: true,
      authenticated: Boolean(session),
      username: session?.u ?? null,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
