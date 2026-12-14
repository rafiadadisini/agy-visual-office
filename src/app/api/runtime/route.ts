import { NextResponse } from "next/server";
import { getRuntimeSnapshot } from "@/lib/runtime/runtimeService";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Menangani permintaan GET /api/runtime untuk mengembalikan snapshot data workspace dan runtime secara langsung.
 */
export async function GET(): Promise<NextResponse> {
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
