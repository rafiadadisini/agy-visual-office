import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { resolveSafeRedirectPath } from "@/app/login/redirect";
import { AUTH_COOKIE_NAME } from "@/lib/auth/config";
import { isHttpsRequest, requireApiSession } from "@/lib/auth/requestGuard";
import { createSessionToken } from "@/lib/auth/session";
import { isRealPathInsideRoot } from "@/lib/runtime/format";

const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";
const TEST_PASSWORD_HASH = `scrypt$${"a".repeat(32)}$${"b".repeat(128)}`;

/**
 * Menyimpan dan memulihkan variabel lingkungan yang dimodifikasi selama satu pengujian berlangsung.
 */
async function withEnv(
  overrides: Record<string, string | undefined>,
  fn: () => Promise<void> | void,
): Promise<void> {
  const previous = new Map<string, string | undefined>();
  for (const key of Object.keys(overrides)) {
    previous.set(key, process.env[key]);
    const nextValue = overrides[key];
    if (nextValue === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = nextValue;
    }
  }

  try {
    await fn();
  } finally {
    for (const [key, value] of previous.entries()) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

/**
 * Menguji validasi path traversal, keamanan redirect login, serta guard request HTTPS dan sesi API.
 */
describe("security guards", () => {
  it("memvalidasi isRealPathInsideRoot untuk path normal, traversal, bentrok prefiks, dan symlink escape", async () => {
    const tempBase = await mkdtemp(path.join(os.tmpdir(), "agy-path-guard-"));
    try {
      const rootDir = path.join(tempBase, "workspace");
      const siblingDir = path.join(tempBase, "workspace-outside");
      const nestedDir = path.join(rootDir, "nested");
      const validFile = path.join(nestedDir, "report.json");
      const outsideFile = path.join(siblingDir, "secret.txt");
      const escapeLink = path.join(rootDir, "escape-link");
      const internalLink = path.join(rootDir, "internal-link");

      await mkdir(nestedDir, { recursive: true });
      await mkdir(siblingDir, { recursive: true });
      await writeFile(validFile, "{}", "utf8");
      await writeFile(outsideFile, "secret", "utf8");
      await symlink(outsideFile, escapeLink);
      await symlink(validFile, internalLink);

      assert.equal(await isRealPathInsideRoot(rootDir, rootDir), true);
      assert.equal(await isRealPathInsideRoot(rootDir, nestedDir), true);
      assert.equal(await isRealPathInsideRoot(rootDir, validFile), true);
      assert.equal(await isRealPathInsideRoot(rootDir, internalLink), true);

      assert.equal(
        await isRealPathInsideRoot(rootDir, path.join(nestedDir, "..", "..", "workspace-outside", "secret.txt")),
        false,
      );
      assert.equal(await isRealPathInsideRoot(rootDir, siblingDir), false);
      assert.equal(await isRealPathInsideRoot(rootDir, outsideFile), false);
      assert.equal(await isRealPathInsideRoot(rootDir, escapeLink), false);
      assert.equal(await isRealPathInsideRoot(rootDir, path.join(rootDir, "missing-file.txt")), false);
      assert.equal(await isRealPathInsideRoot(path.join(tempBase, "missing-root"), validFile), false);
    } finally {
      await rm(tempBase, { recursive: true, force: true });
    }
  });

  it("memvalidasi resolveSafeRedirectPath agar menolak open redirect, backslash, kontrol char, dan loop login", () => {
    assert.equal(resolveSafeRedirectPath("/"), "/");
    assert.equal(resolveSafeRedirectPath("/docs"), "/docs");
    assert.equal(resolveSafeRedirectPath("/monitoring/agents?tab=logs#top"), "/monitoring/agents?tab=logs#top");
    assert.equal(resolveSafeRedirectPath("  /history?page=2  "), "/history?page=2");

    const unsafeInputs: Array<string | null> = [
      null,
      "",
      "   ",
      "dashboard",
      "https://evil.example/phish",
      "//evil.example/phish",
      "///evil.example/phish",
      "/\\evil.example",
      "/docs\\..\\secret",
      "/docs\nSet-Cookie: a=b",
      "/docs\r\nLocation: https://evil.example",
      "/docs\u0000",
      "/docs\u007f",
      "/login",
      "/login/",
      "/login?next=/docs",
      "/login/callback",
    ];

    for (const unsafe of unsafeInputs) {
      assert.equal(resolveSafeRedirectPath(unsafe), "/");
    }
  });

  it("memeriksa protokol HTTPS dengan mencegah spoofing x-forwarded-proto saat TRUST_PROXY tidak aktif", async () => {
    await withEnv({ TRUST_PROXY: "false" }, () => {
      const spoofedHttpReq = new NextRequest("http://localhost:8888/api/health", {
        headers: { "x-forwarded-proto": "https" },
      });
      assert.equal(isHttpsRequest(spoofedHttpReq), false);

      const directHttpsReq = new NextRequest("https://localhost:8888/api/health");
      assert.equal(isHttpsRequest(directHttpsReq), true);
    });

    await withEnv({ TRUST_PROXY: "true" }, () => {
      const proxiedHttpsReq = new NextRequest("http://localhost:8888/api/health", {
        headers: { "x-forwarded-proto": "https, http" },
      });
      assert.equal(isHttpsRequest(proxiedHttpsReq), true);
    });
  });

  it("menegakkan requireApiSession secara fail-closed untuk konfigurasi kosong, token tidak valid, dan sesi sah", async () => {
    await withEnv({ AUTH_ENABLED: "false" }, async () => {
      const req = new NextRequest("http://localhost:8888/api/runtime");
      assert.equal(await requireApiSession(req), null);
    });

    await withEnv(
      { AUTH_ENABLED: "true", AUTH_SECRET: "", AUTH_PASSWORD_HASH: "" },
      async () => {
        const req = new NextRequest("http://localhost:8888/api/runtime");
        const response = await requireApiSession(req);
        assert.ok(response !== null);
        assert.equal(response.status, 503);
      },
    );

    await withEnv(
      {
        AUTH_ENABLED: "true",
        AUTH_USERNAME: "admin",
        AUTH_SECRET: TEST_SECRET,
        AUTH_PASSWORD_HASH: TEST_PASSWORD_HASH,
      },
      async () => {
        const unauthReq = new NextRequest("http://localhost:8888/api/runtime");
        const unauthRes = await requireApiSession(unauthReq);
        assert.ok(unauthRes !== null);
        assert.equal(unauthRes.status, 401);

        const validToken = await createSessionToken("admin", TEST_SECRET, 300);
        assert.ok(validToken !== null);
        const authReq = new NextRequest("http://localhost:8888/api/runtime", {
          headers: { cookie: `${AUTH_COOKIE_NAME}=${validToken}` },
        });
        assert.equal(await requireApiSession(authReq), null);
      },
    );
  });
});
