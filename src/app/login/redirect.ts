const SAFE_ORIGIN = "http://localhost";
const CONTROL_CHAR_PATTERN = /[\u0000-\u001F\u007F]/;

/**
 * Memvalidasi parameter redirect internal agar tetap berada pada origin lokal, bebas karakter kontrol, dan bukan rute login.
 */
export function resolveSafeRedirectPath(rawNext: string | null): string {
  const trimmed = rawNext?.trim() ?? "";
  if (
    !trimmed ||
    !trimmed.startsWith("/") ||
    trimmed.includes("\\") ||
    CONTROL_CHAR_PATTERN.test(trimmed)
  ) {
    return "/";
  }

  try {
    const parsed = new URL(trimmed, SAFE_ORIGIN);
    const isInvalidDestination =
      parsed.origin !== SAFE_ORIGIN ||
      parsed.pathname === "/login" ||
      parsed.pathname.startsWith("/login/");

    return isInvalidDestination
      ? "/"
      : `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}
