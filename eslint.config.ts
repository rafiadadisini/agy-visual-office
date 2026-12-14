import type { Linter } from "eslint";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * Menyusun konfigurasi ESLint Next.js dengan dukungan Core Web Vitals dan aturan TypeScript ketat.
 */
const eslintConfig: Linter.Config[] = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [".next/**", "out/**", "build/**", "next-env.d.ts"],
  },
];

export default eslintConfig;
