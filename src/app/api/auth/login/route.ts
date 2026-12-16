import { NextResponse, type NextRequest } from "next/server";
import {
  AUTH_COOKIE_NAME,
  checkLoginRateLimit,
  createSessionToken,
  getAuthConfig,
  getClientIdentifier,
  isHttpsRequest,
  recordLoginFailure,
  resetLoginRateLimit,
} from "@/lib/auth";
import { verifyPassword, verifyUsernameConstantTime } from "@/lib/auth/password";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_USERNAME_LENGTH = 128;
const MAX_PASSWORD_LENGTH = 1024;

/**
 * Mendefinisikan kode error terstruktur untuk endpoint autentikasi login.
 */
type LoginErrorCode =
  | "AUTH_NOT_CONFIGURED"
  | "RATE_LIMITED"
  | "MISSING_CREDENTIALS"
  | "INVALID_CREDENTIALS"
  | "SESSION_TOKEN_FAILED";

/**
 * Membangun respons error JSON standar berbahasa Inggris beserta errorCode untuk pemetaan i18n di klien.
 */
function buildLoginErrorResponse(
  error: string,
  errorCode: LoginErrorCode,
  status: number,
  extraHeaders: Record<string, string> = {},
): NextResponse {
  return buildJsonResponse({ error, errorCode }, status, extraHeaders);
}

/**
 * Mengembalikan respons JSON tanpa cache untuk endpoint login.
 */
function buildJsonResponse(
  body: Record<string, unknown>,
  status: number,
  extraHeaders: Record<string, string> = {},
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

/**
 * Memparsing body JSON permintaan login menjadi pasangan username dan password yang valid.
 */
async function parseLoginBody(
  request: NextRequest,
): Promise<{ username: string; password: string } | null> {
  try {
    const raw = (await request.json()) as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const record = raw as Record<string, unknown>;
    if (typeof record.username !== "string" || typeof record.password !== "string") {
      return null;
    }
    const username = record.username.trim();
    const password = record.password;
    if (!username || !password) return null;
    if (username.length > MAX_USERNAME_LENGTH || password.length > MAX_PASSWORD_LENGTH) {
      return null;
    }
    return { username, password };
  } catch {
    return null;
  }
}

/**
 * Menangani permintaan POST /api/auth/login dengan validasi fail-closed, pembatasan laju, dan penerbitan cookie sesi.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const config = getAuthConfig();
  if (!config.enabled) {
    return buildJsonResponse({ authEnabled: false, authenticated: true, username: null }, 200);
  }

  if (!config.isConfigured) {
    return buildLoginErrorResponse(
      "Server authentication configuration is incomplete.",
      "AUTH_NOT_CONFIGURED",
      503,
    );
  }

  const clientKey = getClientIdentifier(request);
  const rateLimit = checkLoginRateLimit(clientKey);
  if (!rateLimit.allowed) {
    return buildLoginErrorResponse(
      "Too many failed login attempts. Please try again later.",
      "RATE_LIMITED",
      429,
      { "Retry-After": String(rateLimit.retryAfterSeconds) },
    );
  }

  const credentials = await parseLoginBody(request);
  if (!credentials) {
    return buildLoginErrorResponse(
      "Username and password are required.",
      "MISSING_CREDENTIALS",
      400,
    );
  }

  const isUsernameValid = verifyUsernameConstantTime(credentials.username, config.username);
  const isPasswordValid = await verifyPassword(credentials.password, config.passwordHash);
  if (!isUsernameValid || !isPasswordValid) {
    const updatedLimit = recordLoginFailure(clientKey);
    if (!updatedLimit.allowed) {
      return buildLoginErrorResponse(
        "Too many failed login attempts. Please try again later.",
        "RATE_LIMITED",
        429,
        { "Retry-After": String(updatedLimit.retryAfterSeconds) },
      );
    }
    return buildLoginErrorResponse(
      "Invalid username or password.",
      "INVALID_CREDENTIALS",
      401,
    );
  }

  resetLoginRateLimit(clientKey);
  const token = await createSessionToken(config.username, config.secret, config.ttlSeconds);
  if (!token) {
    return buildLoginErrorResponse(
      "Failed to issue session token.",
      "SESSION_TOKEN_FAILED",
      503,
    );
  }

  const response = buildJsonResponse(
    {
      authEnabled: true,
      authenticated: true,
      username: config.username,
    },
    200,
  );
  response.cookies.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isHttpsRequest(request),
    maxAge: config.ttlSeconds,
  });

  return response;
}
