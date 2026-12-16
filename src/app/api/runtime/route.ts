import { NextResponse, type NextRequest } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getRuntimeSnapshot } from "@/lib/runtime/runtimeService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Menangani permintaan GET /api/runtime untuk mengembalikan snapshot data workspace dan runtime secara langsung.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authError = await requireApiSession(request);
  if (authError) return authError;

  try {
    const snapshot = await getRuntimeSnapshot();
    return NextResponse.json(snapshot, {
      status: 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal membaca snapshot runtime." },
      {
        status: 500,
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      },
    );
  }
}
