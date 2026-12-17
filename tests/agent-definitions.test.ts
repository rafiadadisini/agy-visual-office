import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildMainAgentOnlyDefinition,
  invalidateAgentDefinitionsCache,
  readAgentDefinitionsWithMeta,
  type AgentDefinition,
} from "@/lib/runtime/agentDefinitions";

/**
 * Menguji pembentukan definisi agent utama tunggal dan pembacaan metadata direktori .agents/agents.
 */
describe("agent definitions", () => {
  it("mengembalikan fallback agent utama default saat daftar definisi kosong atau tanpa coordinator-agent", () => {
    const fromEmpty = buildMainAgentOnlyDefinition();
    assert.deepEqual(fromEmpty, [
      {
        id: "coordinator-agent",
        name: "Main Agent",
        nickname: null,
        role: "Primary Antigravity workspace agent",
        tier: "utama",
      },
    ]);

    const otherOnly: AgentDefinition[] = [
      {
        id: "backend-agent",
        name: "Backend Agent",
        nickname: "Ben",
        role: "Backend specialist",
        tier: "spesialis",
      },
    ];
    assert.deepEqual(buildMainAgentOnlyDefinition(otherOnly), fromEmpty);
  });

  it("menggunakan definisi coordinator-agent yang sudah tersedia saat daftar definisi memuatnya", () => {
    const existing: AgentDefinition[] = [
      {
        id: "coordinator-agent",
        name: "Leo",
        nickname: "Leo",
        role: "Agent utama workspace",
        tier: "utama",
      },
      {
        id: "backend-agent",
        name: "Backend Agent",
        nickname: "Ben",
        role: "Backend specialist",
        tier: "spesialis",
      },
    ];

    const result = buildMainAgentOnlyDefinition(existing);
    assert.equal(result.length, 1);
    assert.deepEqual(result[0], existing[0]);
  });

  it("melaporkan hasDirectoryDefinitions false saat workspace tidak memiliki direktori .agents/agents", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "agy-agent-defs-empty-"));
    try {
      await writeFile(
        path.join(tempDir, "IDENTITY.md"),
        "**Name:** Leo\n**Nickname:** Leo\n**Misi Utama:** Membantu pengguna.\n",
        "utf8",
      );

      const meta = await readAgentDefinitionsWithMeta(tempDir);
      assert.equal(meta.hasDirectoryDefinitions, false);
      assert.equal(meta.definitions.length, 1);
      assert.equal(meta.definitions[0]?.id, "coordinator-agent");
      assert.equal(meta.definitions[0]?.name, "Leo");

      const fallbackOnly = buildMainAgentOnlyDefinition(meta.definitions);
      assert.equal(fallbackOnly.length, 1);
      assert.equal(fallbackOnly[0]?.name, "Leo");
      assert.equal(fallbackOnly[0]?.tier, "utama");
    } finally {
      invalidateAgentDefinitionsCache(tempDir);
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("melaporkan hasDirectoryDefinitions true saat direktori .agents/agents memuat file agent.md", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "agy-agent-defs-full-"));
    try {
      const specialistDir = path.join(tempDir, ".agents", "agents", "backend-agent");
      await mkdir(specialistDir, { recursive: true });
      await writeFile(
        path.join(specialistDir, "agent.md"),
        [
          "---",
          "name: Backend Agent",
          "description: Mengelola layanan backend workspace",
          "tier: spesialis",
          "---",
          "- nickname: Ben",
        ].join("\n"),
        "utf8",
      );

      const meta = await readAgentDefinitionsWithMeta(tempDir);
      assert.equal(meta.hasDirectoryDefinitions, true);
      assert.equal(meta.definitions.length, 1);
      assert.deepEqual(meta.definitions[0], {
        id: "backend-agent",
        name: "Backend Agent",
        nickname: "Ben",
        role: "Mengelola layanan backend workspace",
        tier: "spesialis",
      });
    } finally {
      invalidateAgentDefinitionsCache(tempDir);
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});
