import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME, isHttpsRequest } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Menangani permintaan POST /api/auth/logout untuk menghapus cookie sesi aktif dan mengembalikan status HTTP 200.
 */
export function POST(request: NextRequest): NextResponse {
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
