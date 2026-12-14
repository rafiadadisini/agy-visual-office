import type { Config } from "tailwindcss";
import { PRD_THEME_COLORS } from "./src/lib/themeColors";

/**
 * Mendefinisikan konfigurasi Tailwind CSS beserta mode gelap berbasis class dan lima palet warna resmi PRD.
 */
const tailwindConfig: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: PRD_THEME_COLORS,
    },
  },
  plugins: [],
};

export default tailwindConfig;
