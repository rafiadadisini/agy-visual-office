import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createSessionToken,
  revokeSessionToken,
  verifySessionToken,
} from "@/lib/auth/session";

const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";

/**
 * Menguji pembuatan, verifikasi, pencabutan jti, kedaluwarsa, dan ketahanan fail-closed token sesi.
 */
describe("auth session token", () => {
  it("membuat dan memverifikasi token sesi valid dengan payload dan jti lengkap", async () => {
    const token = await createSessionToken("admin", TEST_SECRET, 300);
    assert.ok(token !== null);
    assert.equal(token.split(".").length, 2);

    const payload = await verifySessionToken(token, TEST_SECRET, "admin");
    assert.ok(payload !== null);
    assert.equal(payload.u, "admin");
    assert.ok(payload.jti.length > 0);
    assert.equal(payload.exp - payload.iat, 300);

    const payloadNoExpected = await verifySessionToken(token, TEST_SECRET);
    assert.equal(payloadNoExpected?.jti, payload.jti);
  });

  it("mencabut jti token melalui revokeSessionToken sehingga token tidak dapat dipakai ulang", async () => {
    const token = await createSessionToken("operator", TEST_SECRET, 600);
    assert.ok(token !== null);

    const revoked = await revokeSessionToken(token, TEST_SECRET);
    assert.equal(revoked, true);

    const afterRevoke = await verifySessionToken(token, TEST_SECRET, "operator");
    assert.equal(afterRevoke, null);

    const revokeAgain = await revokeSessionToken(token, TEST_SECRET);
    assert.equal(revokeAgain, false);
  });

  it("menolak token apabila expectedUsername berbeda atau secret salah", async () => {
    const token = await createSessionToken("alice", TEST_SECRET, 300);
    assert.ok(token !== null);

    assert.equal(await verifySessionToken(token, TEST_SECRET, "bob"), null);
    assert.equal(await verifySessionToken(token, `${TEST_SECRET}x`, "alice"), null);
  });

  it("menolak token yang telah kedaluwarsa berdasarkan waktu sekarang", async (t) => {
    const baseMs = 1_750_000_000_000;
    const nowMock = t.mock.method(Date, "now", () => baseMs);

    const token = await createSessionToken("admin", TEST_SECRET, 60);
    assert.ok(token !== null);
    assert.ok((await verifySessionToken(token, TEST_SECRET, "admin")) !== null);

    nowMock.mock.mockImplementation(() => baseMs + 60_000);
    assert.equal(await verifySessionToken(token, TEST_SECRET, "admin"), null);
  });

  it("menolak token dengan tanda tangan rusak, payload termodifikasi, atau struktur tidak sah", async () => {
    const token = await createSessionToken("admin", TEST_SECRET, 300);
    assert.ok(token !== null);

    const [payloadPart, sigPart] = token.split(".");
    const tamperedSig = `${sigPart.slice(0, -1)}${sigPart.endsWith("A") ? "B" : "A"}`;
    const tamperedPayload = Buffer.from(
      JSON.stringify({ u: "admin", jti: "forged-jti", iat: 1, exp: 9999999999 }),
    ).toString("base64url");

    const malformedTokens = [
      null,
      undefined,
      "",
      "not-a-token",
      `${payloadPart}.`,
      `.${sigPart}`,
      `${payloadPart}.${sigPart}.extra`,
      `${payloadPart}.${tamperedSig}`,
      `${tamperedPayload}.${sigPart}`,
      "###.###",
    ];

    for (const candidate of malformedTokens) {
      assert.equal(await verifySessionToken(candidate, TEST_SECRET, "admin"), null);
    }
  });

  it("menerapkan fail-closed ketika secret atau parameter wajib pembuatan token kosong", async () => {
    const validToken = await createSessionToken("admin", TEST_SECRET, 300);
    assert.ok(validToken !== null);

    assert.equal(await createSessionToken("", TEST_SECRET, 300), null);
    assert.equal(await createSessionToken("admin", "", 300), null);
    assert.equal(await createSessionToken("admin", TEST_SECRET, 0), null);
    assert.equal(await createSessionToken("admin", TEST_SECRET, -10), null);
    assert.equal(await createSessionToken("admin", TEST_SECRET, Number.NaN), null);
    assert.equal(await verifySessionToken(validToken, "", "admin"), null);
    assert.equal(await revokeSessionToken(validToken, ""), false);
  });
});
