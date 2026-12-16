import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { isValidPasswordHashFormat } from "./passwordFormat";

export { isValidPasswordHashFormat } from "./passwordFormat";

const SCRYPT_SALT_BYTES = 16;
const SCRYPT_KEY_BYTES = 64;
const SCRYPT_OPTIONS: ScryptOptions = {
  N: 65536,
  r: 8,
  p: 1,
  maxmem: 128 * 1024 * 1024,
};

/**
 * Menurunkan kunci biner dari kata sandi dan salt hex menggunakan parameter scrypt standar aplikasi.
 */
function deriveScryptKey(password: string, saltHex: string, keyLength: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, saltHex, keyLength, SCRYPT_OPTIONS, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });
}

/**
 * Menghasilkan hash kata sandi baru menggunakan algoritma scrypt dengan salt acak dalam format scrypt$<saltHex>$<derivedKeyHex>.
 */
export async function hashPassword(password: string): Promise<string> {
  const saltHex = randomBytes(SCRYPT_SALT_BYTES).toString("hex");
  const derivedKey = await deriveScryptKey(password, saltHex, SCRYPT_KEY_BYTES);
  return `scrypt$${saltHex}$${derivedKey.toString("hex")}`;
}

/**
 * Memverifikasi kecocokan kata sandi terhadap hash scrypt secara constant-time dan mengembalikan false apabila hash kosong atau rusak.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (typeof password !== "string" || typeof storedHash !== "string") return false;
  if (password.length === 0 || !isValidPasswordHashFormat(storedHash)) return false;

  const [, saltHex, derivedKeyHex] = storedHash.trim().split("$");

  try {
    const expectedBuffer = Buffer.from(derivedKeyHex, "hex");
    if (expectedBuffer.length !== SCRYPT_KEY_BYTES) return false;
    const derivedBuffer = await deriveScryptKey(password, saltHex, expectedBuffer.length);
    return (
      derivedBuffer.length === expectedBuffer.length &&
      timingSafeEqual(derivedBuffer, expectedBuffer)
    );
  } catch {
    return false;
  }
}

/**
 * Membandingkan input username dengan username konfigurasi secara constant-time menggunakan digest panjang tetap.
 */
export function verifyUsernameConstantTime(input: string, expected: string): boolean {
  if (typeof input !== "string" || typeof expected !== "string") return false;
  if (!input || !expected) return false;

  const inputDigest = createHash("sha256").update(input, "utf8").digest();
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(inputDigest, expectedDigest);
}
