import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME, getAuthConfig, isHttpsRequest, revokeSessionToken } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Menangani permintaan POST /api/auth/logout untuk mencabut token sesi aktif dan menghapus cookie sesi.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const config = getAuthConfig();
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (token && config.secret) {
    await revokeSessionToken(token, config.secret);
  }

  const response = NextResponse.json(
    { authenticated: false },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );

  response.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isHttpsRequest(request),
    maxAge: 0,
  });

  return response;
}
