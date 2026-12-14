/**
 * Menyediakan lima palet warna resmi PRD sebagai sumber tunggal untuk konfigurasi Tailwind CSS dan komponen visualisasi.
 */
export const PRD_THEME_COLORS = {
  dark_teal: {
    DEFAULT: "#1a535c",
    100: "#051112",
    200: "#0a2125",
    300: "#0f3237",
    400: "#154249",
    500: "#1a535c",
    600: "#2b8a99",
    700: "#47bacb",
    800: "#84d1dc",
    900: "#c2e8ee",
  },
  strong_cyan: {
    DEFAULT: "#4ecdc4",
    100: "#0c2c2a",
    200: "#195853",
    300: "#25837d",
    400: "#31afa7",
    500: "#4ecdc4",
    600: "#70d7d0",
    700: "#94e1dc",
    800: "#b7ebe7",
    900: "#dbf5f3",
  },
  mint_cream: {
    DEFAULT: "#f7fff7",
    100: "#006400",
    200: "#00c800",
    300: "#2dff2d",
    400: "#91ff91",
    500: "#f7fff7",
    600: "#f7fff7",
    700: "#f9fff9",
    800: "#fbfffb",
    900: "#fdfffd",
  },
  grapefruit_pink: {
    DEFAULT: "#ff6b6b",
    100: "#480000",
    200: "#910000",
    300: "#d90000",
    400: "#ff2323",
    500: "#ff6b6b",
    600: "#ff8989",
    700: "#ffa6a6",
    800: "#ffc4c4",
    900: "#ffe1e1",
  },
  royal_gold: {
    DEFAULT: "#ffe66d",
    100: "#483c00",
    200: "#917900",
    300: "#d9b500",
    400: "#ffda23",
    500: "#ffe66d",
    600: "#ffeb89",
    700: "#fff0a6",
    800: "#fff5c4",
    900: "#fffae1",
  },
} as const;

/**
 * Menyediakan token warna seri grafik penggunaan token pada mode terang dan gelap dengan rasio kontras non-teks WCAG minimal 3:1.
 */
export const CHART_SERIES_COLORS = {
  light: {
    total: PRD_THEME_COLORS.dark_teal[500],
    input: PRD_THEME_COLORS.strong_cyan[200],
    output: PRD_THEME_COLORS.grapefruit_pink[300],
    cache: PRD_THEME_COLORS.royal_gold[200],
  },
  dark: {
    total: PRD_THEME_COLORS.mint_cream[500],
    input: PRD_THEME_COLORS.strong_cyan[500],
    output: PRD_THEME_COLORS.grapefruit_pink[600],
    cache: PRD_THEME_COLORS.royal_gold[500],
  },
} as const;
