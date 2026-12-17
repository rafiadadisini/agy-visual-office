import type { NextRequest } from "next/server";
import { AUTH_COOKIE_NAME, getAuthConfig, requireApiSession, verifySessionToken } from "@/lib/auth";
import {
  hasRuntimeStreamCapacity,
  subscribeRuntimeStream,
} from "@/lib/runtime/runtimeStreamBroadcaster";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Memeriksa apakah token sesi klien masih sah terhadap konfigurasi autentikasi server saat ini.
 */
async function isStreamSessionValid(sessionToken: string | undefined): Promise<boolean> {
  const config = getAuthConfig();
  if (!config.enabled) return true;
  if (!config.isConfigured) return false;
  const session = await verifySessionToken(sessionToken, config.secret, config.username);
  return session !== null;
}

/**
 * Mengembalikan respons HTTP 429 dengan header Retry-After saat batas koneksi SSE simultan tercapai.
 */
function buildRateLimitResponse(): Response {
  return new Response(
    JSON.stringify({ error: "Batas maksimum koneksi SSE simultan telah tercapai." }),
    {
      status: 429,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Retry-After": "5",
      },
    },
  );
}

/**
 * Menangani permintaan GET /api/runtime/stream menggunakan broadcaster SSE terpusat dengan batas koneksi simultan.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const authError = await requireApiSession(request);
  if (authError) return authError;

  if (!hasRuntimeStreamCapacity()) {
    return buildRateLimitResponse();
  }

  const sessionToken = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  let releaseSubscription = (): void => {};
  let rateLimited = false;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      if (request.signal.aborted) {
        try {
          controller.close();
        } catch {
          return;
        }
        return;
      }

      const handleAbort = (): void => {
        releaseSubscription();
        try {
          controller.close();
        } catch {
          return;
        }
      };

      const unsubscribe = subscribeRuntimeStream(
        controller,
        () => {
          request.signal.removeEventListener("abort", handleAbort);
        },
        () => isStreamSessionValid(sessionToken),
      );

      if (!unsubscribe) {
        rateLimited = true;
        try {
          controller.close();
        } catch {
          return;
        }
        return;
      }

      releaseSubscription = unsubscribe;
      request.signal.addEventListener("abort", handleAbort);
    },
    cancel() {
      releaseSubscription();
    },
  });

  if (rateLimited) {
    return buildRateLimitResponse();
  }

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
