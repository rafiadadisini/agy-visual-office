import { AUTH_SESSION_TTL_SECONDS } from "./config";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * Mendefinisikan struktur payload terverifikasi yang tersimpan di dalam token sesi HMAC-SHA256.
 */
export interface SessionPayload {
  u: string;
  iat: number;
  exp: number;
}

/**
 * Mengenkode array byte menjadi string Base64URL tanpa padding agar aman dipakai pada nilai cookie.
 */
function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

/**
 * Mendekode string Base64URL menjadi Uint8Array atau mengembalikan null apabila format tidak valid.
 */
function fromBase64Url(value: string): Uint8Array | null {
  if (!value || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Mengimpor kunci rahasia string menjadi CryptoKey HMAC-SHA256 menggunakan Web Crypto API.
 */
async function importHmacKey(secret: string, usages: KeyUsage[]): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usages,
  );
}

/**
 * Menandatangani payload sesi baru menjadi token HMAC-SHA256 atau mengembalikan null apabila parameter tidak valid.
 */
export async function createSessionToken(
  username: string,
  secret: string,
  ttlSeconds: number = AUTH_SESSION_TTL_SECONDS,
): Promise<string | null> {
  if (!username || !secret || !Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
    return null;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    u: username,
    iat: nowSeconds,
    exp: nowSeconds + Math.floor(ttlSeconds),
  };

  const payloadEncoded = toBase64Url(textEncoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret, ["sign"]);
  const signatureBuffer = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    textEncoder.encode(payloadEncoded),
  );
  const signatureEncoded = toBase64Url(new Uint8Array(signatureBuffer));
  return `${payloadEncoded}.${signatureEncoded}`;
}

/**
 * Memverifikasi tanda tangan HMAC-SHA256 dan masa berlaku token sesi dengan mode fail-closed apabila secret kosong atau token tidak sah.
 */
export async function verifySessionToken(
  token: string | null | undefined,
  secret: string,
): Promise<SessionPayload | null> {
  if (!token || !secret) return null;

  const dotIndex = token.indexOf(".");
  if (dotIndex <= 0 || dotIndex === token.length - 1) return null;
  if (token.indexOf(".", dotIndex + 1) !== -1) return null;

  const payloadPart = token.slice(0, dotIndex);
  const signaturePart = token.slice(dotIndex + 1);
  const signatureBytes = fromBase64Url(signaturePart);
  const payloadBytes = fromBase64Url(payloadPart);
  if (!signatureBytes || !payloadBytes) return null;

  try {
    const key = await importHmacKey(secret, ["verify"]);
    const signatureCopy = new Uint8Array(signatureBytes.length);
    signatureCopy.set(signatureBytes);
    const isValid = await globalThis.crypto.subtle.verify(
      "HMAC",
      key,
      signatureCopy.buffer,
      textEncoder.encode(payloadPart),
    );
    if (!isValid) return null;

    const parsed = JSON.parse(textDecoder.decode(payloadBytes)) as Partial<SessionPayload>;
    if (
      !parsed ||
      typeof parsed.u !== "string" ||
      parsed.u.length === 0 ||
      typeof parsed.iat !== "number" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSeconds) return null;

    return {
      u: parsed.u,
      iat: parsed.iat,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}
