#!/usr/bin/env node

import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, "..");
const TESTS_DIR = path.join(PROJECT_ROOT, "tests");
const TEST_FILE_SUFFIX = ".test.ts";

/**
 * Mengumpulkan daftar file pengujian TypeScript di direktori tests secara terurut dan terfilter opsional.
 */
async function collectTestFiles(filters) {
  const entries = await readdir(TESTS_DIR, { withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(TEST_FILE_SUFFIX))
    .map((entry) => path.join(TESTS_DIR, entry.name))
    .sort();

  if (filters.length === 0) return files;
  return files.filter((filePath) =>
    filters.some((pattern) => path.basename(filePath).includes(pattern)),
  );
}

/**
 * Memuat seluruh file pengujian melalui jiti dengan resolusi alias tsconfig untuk dijalankan oleh node:test.
 */
async function main() {
  const filters = process.argv.slice(2).filter((arg) => arg.trim().length > 0);
  const testFiles = await collectTestFiles(filters);

  if (testFiles.length === 0) {
    process.stderr.write("Tidak ada file pengujian yang cocok pada direktori tests/.\n");
    process.exitCode = 1;
    return;
  }

  const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
  for (const testFile of testFiles) {
    await jiti.import(testFile);
  }
}

await main();
