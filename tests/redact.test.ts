import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { redactSensitiveText } from "@/lib/runtime/runtimeTranscriptHelpers";

const MAX_REDACT_INPUT_CHARS = 32_768;
const REDOS_MAX_DURATION_MS = 50;

/**
 * Mengukur durasi eksekusi redactSensitiveText dalam milidetik untuk menguji ketahanan terhadap ReDoS.
 */
function measureRedactDurationMs(input: string): { output: string; durationMs: number } {
  const start = performance.now();
  const output = redactSensitiveText(input);
  return { output, durationMs: performance.now() - start };
}

/**
 * Menguji fungsi penyensoran teks sensitif pada log, batas panjang input, serta ketahanan terhadap ReDoS.
 */
describe("redactSensitiveText", () => {
  it("mengembalikan string kosong dan mempertahankan log normal tanpa pola rahasia", () => {
    assert.equal(redactSensitiveText(""), "");
    const normalLog = "Step #4 TOOL_CALL (DONE) | Reading src/app/page.tsx succeeded in 12ms";
    assert.equal(redactSensitiveText(normalLog), normalLog);
  });

  it("menyelesaikan input anti-ReDoS dengan 30 dan 50 backslash tanpa kutip penutup di bawah 50 ms", () => {
    const payloads = [
      `authorization="${"\\".repeat(30)}`,
      `authorization="${"\\".repeat(50)}`,
      `token="${"\\".repeat(30)}`,
      `token="${"\\".repeat(50)}`,
      `password='${"\\".repeat(50)}`,
    ];

    for (const payload of payloads) {
      const { output, durationMs } = measureRedactDurationMs(payload);
      assert.equal(typeof output, "string");
      assert.ok(
        durationMs < REDOS_MAX_DURATION_MS,
        `Durasi eksekusi ${durationMs.toFixed(2)} ms melebihi batas ${REDOS_MAX_DURATION_MS} ms`,
      );
    }
  });

  it("membatasi panjang input aman maksimal 32768 karakter sebelum menerapkan penyensoran", () => {
    const prefixSecret = "token=super_secret_prefix ";
    const safePadding = "a".repeat(MAX_REDACT_INPUT_CHARS);
    const trailingSecret = " password=should_be_truncated";
    const oversizedInput = `${prefixSecret}${safePadding}${trailingSecret}`;

    const redacted = redactSensitiveText(oversizedInput);
    assert.ok(redacted.length <= MAX_REDACT_INPUT_CHARS);
    assert.ok(redacted.startsWith("token=[REDACTED] "));
    assert.equal(redacted.includes("super_secret_prefix"), false);
    assert.equal(redacted.includes("should_be_truncated"), false);
  });

  it("menyensor private key PEM, Bearer token, JWT, AWS key, dan token API pada log normal", () => {
    const samplePem = [
      "-----BEGIN RSA PRIVATE KEY-----",
      "MIIEowIBAAKCAQEAtokenLine123456",
      "-----END RSA PRIVATE KEY-----",
    ].join("\n");
    const fakeJwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
    const logText = [
      samplePem,
      "Bearer abcdef123456.token+value==",
      "Authorization: Bearer anotherSecretToken999",
      `jwt=${fakeJwt}`,
      "aws=AKIAIOSFODNN7EXAMPLE",
      "openai=sk-proj1234567890abcdef",
      "google=AIzaSyDummyApiKeyValue123456",
      "github=ghp_1234567890abcdef1234",
    ].join("\n");

    const sanitized = redactSensitiveText(logText);
    assert.ok(sanitized.includes("[REDACTED_PRIVATE_KEY]"));
    assert.ok(sanitized.includes("Bearer [REDACTED]"));
    assert.ok(sanitized.includes("Authorization: [REDACTED]"));
    assert.ok(sanitized.includes("[REDACTED_JWT]"));
    assert.ok(sanitized.includes("[REDACTED_AWS_KEY]"));
    assert.equal(sanitized.includes("abcdef123456"), false);
    assert.equal(sanitized.includes("anotherSecretToken999"), false);
    assert.equal(sanitized.includes("MIIEowIBAAKCAQEAtokenLine123456"), false);
    assert.equal(sanitized.includes("AKIAIOSFODNN7EXAMPLE"), false);
    assert.equal(sanitized.includes("sk-proj1234567890abcdef"), false);
    assert.equal(sanitized.includes("AIzaSyDummyApiKeyValue123456"), false);
    assert.equal(sanitized.includes("ghp_1234567890abcdef1234"), false);
  });

  it("menyensor kredensial pada connection string serta pasangan kunci sensitif berkutip maupun tanpa kutip", () => {
    const logText = [
      "postgres://appuser:s3cr3tPass@db.internal:5432/office",
      "https://deploy:topsecret@registry.example.com/v2/",
      'x-api-key="my-quoted-api-key"',
      "cookie: session=abc123; theme=dark",
      'connection_string="mongodb+srv://u:p@cluster.local/app"',
      "client_secret=plainSecretValue123",
    ].join("\n");

    const sanitized = redactSensitiveText(logText);
    assert.ok(sanitized.includes("postgres://[REDACTED]@db.internal:5432/office"));
    assert.ok(sanitized.includes("https://[REDACTED]@registry.example.com/v2/"));
    assert.ok(sanitized.includes('x-api-key="[REDACTED]"'));
    assert.ok(sanitized.includes("cookie: [REDACTED]"));
    assert.ok(sanitized.includes('connection_string="[REDACTED]"'));
    assert.ok(sanitized.includes("client_secret=[REDACTED]"));
    assert.equal(sanitized.includes("s3cr3tPass"), false);
    assert.equal(sanitized.includes("topsecret"), false);
    assert.equal(sanitized.includes("my-quoted-api-key"), false);
    assert.equal(sanitized.includes("plainSecretValue123"), false);
  });
});
