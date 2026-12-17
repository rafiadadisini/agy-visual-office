import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  buildIpRateLimitKey,
  buildUserRateLimitKey,
  checkLoginRateLimit,
  getClientIdentifier,
  releaseScryptSlot,
  reserveLoginAttempt,
  resetLoginRateLimit,
  tryAcquireScryptSlot,
} from "@/lib/auth/rateLimit";

const MAX_RATE_LIMIT_ENTRIES = 1024;
const allocatedRateLimitKeys = new Set<string>();
const allocatedScryptKeys: string[] = [];

/**
 * Mendaftarkan kunci rate limit pengujian agar otomatis dibersihkan setelah setiap skenario selesai.
 */
function trackKey(key: string): string {
  allocatedRateLimitKeys.add(key);
  return key;
}

/**
 * Mengambil slot scrypt dan mencatat kunci agar selalu dilepas pada tahap pembersihan pengujian.
 */
function acquireTrackedScryptSlot(key: string): ReturnType<typeof tryAcquireScryptSlot> {
  const status = tryAcquireScryptSlot(key);
  if (status.allowed) {
    allocatedScryptKeys.push(key);
  }
  return status;
}

/**
 * Menguji pembatasan laju login anti-TOCTOU, isolasi bucket, konkurensi scrypt, dan eviksi terkendali.
 */
describe("auth rateLimit", () => {
  afterEach(() => {
    for (const key of allocatedRateLimitKeys) {
      resetLoginRateLimit(key);
    }
    allocatedRateLimitKeys.clear();

    while (allocatedScryptKeys.length > 0) {
      const key = allocatedScryptKeys.pop();
      if (key) releaseScryptSlot(key);
    }
  });

  it("mereservasikan slot percobaan secara sinkron anti-TOCTOU dan membuka ulang setelah jendela kedaluwarsa", () => {
    const key = trackKey("bucket:10.0.0.1:toctou");
    const baseMs = 1_000_000;

    for (let i = 0; i < 5; i += 1) {
      const reservation = reserveLoginAttempt(key, baseMs + i);
      assert.equal(reservation.allowed, true);
    }

    const blocked = reserveLoginAttempt(key, baseMs + 10);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSeconds > 0);
    assert.equal(checkLoginRateLimit(key, baseMs + 10).allowed, false);

    const afterWindow = reserveLoginAttempt(key, baseMs + 60_000);
    assert.equal(afterWindow.allowed, true);
  });

  it("mengisolasi bucket pembatasan berdasarkan kombinasi IP dan username serta mereset saat login berhasil", () => {
    const ipKey = trackKey(buildIpRateLimitKey("192.0.2.10"));
    const aliceKey = trackKey(buildUserRateLimitKey("192.0.2.10", "  Alice  "));
    const bobKey = trackKey(buildUserRateLimitKey("192.0.2.10", "bob"));
    const otherIpAliceKey = trackKey(buildUserRateLimitKey("192.0.2.11", "alice"));
    const nowMs = 2_000_000;

    assert.equal(aliceKey, "bucket:192.0.2.10:alice");
    assert.equal(ipKey, "ip:192.0.2.10");

    for (let i = 0; i < 5; i += 1) {
      assert.equal(reserveLoginAttempt(aliceKey, nowMs).allowed, true);
    }
    assert.equal(reserveLoginAttempt(aliceKey, nowMs).allowed, false);
    assert.equal(checkLoginRateLimit(bobKey, nowMs).allowed, true);
    assert.equal(checkLoginRateLimit(otherIpAliceKey, nowMs).allowed, true);
    assert.equal(checkLoginRateLimit(ipKey, nowMs).allowed, true);

    resetLoginRateLimit(aliceKey);
    assert.equal(checkLoginRateLimit(aliceKey, nowMs).allowed, true);
  });

  it("membatasi konkurensi scrypt per kunci dan global serta membebaskan slot saat dilepas", () => {
    const key1 = "scrypt:198.51.100.1:u1";
    const key2 = "scrypt:198.51.100.2:u2";
    const key3 = "scrypt:198.51.100.3:u3";
    const key4 = "scrypt:198.51.100.4:u4";
    const key5 = "scrypt:198.51.100.5:u5";

    assert.equal(acquireTrackedScryptSlot(key1).allowed, true);
    const sameKeyBlocked = tryAcquireScryptSlot(key1);
    assert.equal(sameKeyBlocked.allowed, false);
    assert.equal(sameKeyBlocked.retryAfterSeconds, 1);

    assert.equal(acquireTrackedScryptSlot(key2).allowed, true);
    assert.equal(acquireTrackedScryptSlot(key3).allowed, true);
    assert.equal(acquireTrackedScryptSlot(key4).allowed, true);

    const globalBlocked = tryAcquireScryptSlot(key5);
    assert.equal(globalBlocked.allowed, false);
    assert.equal(globalBlocked.retryAfterSeconds, 1);

    releaseScryptSlot(key1);
    const firstKeyIndex = allocatedScryptKeys.indexOf(key1);
    if (firstKeyIndex !== -1) allocatedScryptKeys.splice(firstKeyIndex, 1);

    assert.equal(acquireTrackedScryptSlot(key5).allowed, true);
  });

  it("melakukan eviksi terkendali saat mencapai 1024 entri tanpa memicu global lockout bagi klien sah baru", () => {
    const baseMs = 5_000_000;
    const oldestNonLockout = trackKey("bucket:198.51.100.1:non-lockout");
    assert.equal(reserveLoginAttempt(oldestNonLockout, baseMs, 5).allowed, true);

    const oldestLockout = trackKey("bucket:198.51.100.2:lockout-first");
    for (let attempt = 0; attempt < 5; attempt += 1) {
      assert.equal(reserveLoginAttempt(oldestLockout, baseMs, 5).allowed, true);
    }

    for (let i = 2; i < MAX_RATE_LIMIT_ENTRIES; i += 1) {
      const fillerKey = trackKey(`bucket:198.51.100.${(i % 200) + 10}:attacker-${i}`);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        assert.equal(reserveLoginAttempt(fillerKey, baseMs, 5).allowed, true);
      }
    }

    const legitimateKey = trackKey("bucket:203.0.113.50:legit-user");
    const legitimateAttempt = reserveLoginAttempt(legitimateKey, baseMs, 5);
    assert.equal(legitimateAttempt.allowed, true);
    assert.equal(checkLoginRateLimit(oldestLockout, baseMs, 5).allowed, false);

    // Mengisi ulang satu slot lockout agar seluruh 1024 entri berstatus lockout lalu memverifikasi klien sah baru tetap dilayani.
    for (let attempt = 1; attempt < 5; attempt += 1) {
      assert.equal(reserveLoginAttempt(legitimateKey, baseMs, 5).allowed, true);
    }
    const secondLegitimateKey = trackKey("bucket:203.0.113.51:legit-user-2");
    assert.equal(reserveLoginAttempt(secondLegitimateKey, baseMs, 5).allowed, true);
    assert.equal(checkLoginRateLimit(oldestLockout, baseMs, 5).allowed, true);
  });

  it("menentukan pengenal klien sesuai mode TRUST_PROXY dan validasi header IP", () => {
    const previousTrustProxy = process.env.TRUST_PROXY;
    try {
      process.env.TRUST_PROXY = "false";
      const directReq = new Request("http://localhost/api/auth/login", {
        headers: { "x-forwarded-for": "203.0.113.99" },
      });
      assert.equal(getClientIdentifier(directReq), "direct");

      process.env.TRUST_PROXY = "true";
      const proxiedReq = new Request("http://localhost/api/auth/login", {
        headers: { "x-forwarded-for": "198.51.100.1, invalid-ip, 203.0.113.88" },
      });
      assert.equal(getClientIdentifier(proxiedReq), "203.0.113.88");

      const realIpReq = new Request("http://localhost/api/auth/login", {
        headers: { "x-real-ip": "2001:db8::1" },
      });
      assert.equal(getClientIdentifier(realIpReq), "2001:db8::1");

      const unknownReq = new Request("http://localhost/api/auth/login");
      assert.equal(getClientIdentifier(unknownReq), "unknown");
    } finally {
      if (previousTrustProxy === undefined) {
        delete process.env.TRUST_PROXY;
      } else {
        process.env.TRUST_PROXY = previousTrustProxy;
      }
    }
  });
});
