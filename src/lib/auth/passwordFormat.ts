const HEX_PATTERN = /^[0-9a-f]+$/i;
const MIN_SALT_HEX_LENGTH = 32;
const DERIVED_KEY_HEX_LENGTH = 128;

/**
 * Memvalidasi format hash kata sandi scrypt$<saltHex>$<derivedHex> agar memiliki panjang salt minimal 16 byte dan kunci 64 byte yang valid.
 */
export function isValidPasswordHashFormat(hash: string): boolean {
  if (typeof hash !== "string") return false;
  const trimmed = hash.trim();
  if (!trimmed) return false;

  const parts = trimmed.split("$");
  if (parts.length !== 3) return false;

  const [prefix, saltHex, derivedHex] = parts;
  if (prefix !== "scrypt") return false;
  if (saltHex.length < MIN_SALT_HEX_LENGTH || saltHex.length % 2 !== 0 || !HEX_PATTERN.test(saltHex)) {
    return false;
  }

  return derivedHex.length === DERIVED_KEY_HEX_LENGTH && HEX_PATTERN.test(derivedHex);
}
