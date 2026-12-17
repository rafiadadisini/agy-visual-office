import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  hashPassword,
  verifyPassword,
  verifyUsernameConstantTime,
} from "@/lib/auth/password";
import { isValidPasswordHashFormat } from "@/lib/auth/passwordFormat";

/**
 * Menguji modul hashing kata sandi scrypt, validasi format hash, serta perbandingan username constant-time.
 */
describe("auth password dan format hash", () => {
  it("menghasilkan hash scrypt yang valid serta menerima kata sandi benar dan menolak kata sandi salah", async () => {
    const password = "Correct-Horse-Battery-Staple-2026!";
    const hashed = await hashPassword(password);

    assert.equal(isValidPasswordHashFormat(hashed), true);
    assert.ok(hashed.startsWith("scrypt$"));
    assert.equal(await verifyPassword(password, hashed), true);
    assert.equal(await verifyPassword("wrong-password", hashed), false);
    assert.equal(await verifyPassword("", hashed), false);
  });

  it("menolak format hash kata sandi yang rusak atau tidak memenuhi panjang salt dan kunci", async () => {
    const validSalt = "a".repeat(32);
    const validKey = "b".repeat(128);
    assert.equal(isValidPasswordHashFormat(`  scrypt$${validSalt}$${validKey}  `), true);

    const invalidHashes = [
      "",
      "   ",
      "bcrypt$2a$12$abcdef",
      `scrypt$${validSalt}`,
      `scrypt$${validSalt}$${validKey}$extra`,
      `scrypt$${"a".repeat(30)}$${validKey}`,
      `scrypt$${"a".repeat(33)}$${validKey}`,
      `scrypt$${"z".repeat(32)}$${validKey}`,
      `scrypt$${validSalt}$${"b".repeat(126)}`,
      `scrypt$${validSalt}$${"g".repeat(128)}`,
    ];

    for (const invalidHash of invalidHashes) {
      assert.equal(isValidPasswordHashFormat(invalidHash), false);
      assert.equal(await verifyPassword("any-password", invalidHash), false);
    }
  });

  it("membandingkan username secara constant-time untuk nilai cocok, berbeda, maupun kosong", () => {
    assert.equal(verifyUsernameConstantTime("admin", "admin"), true);
    assert.equal(verifyUsernameConstantTime("pengguna-utama", "pengguna-utama"), true);
    assert.equal(verifyUsernameConstantTime("admin", "admix"), false);
    assert.equal(verifyUsernameConstantTime("admin", "administrator"), false);
    assert.equal(verifyUsernameConstantTime("", "admin"), false);
    assert.equal(verifyUsernameConstantTime("admin", ""), false);
    assert.equal(verifyUsernameConstantTime("", ""), false);
  });
});
