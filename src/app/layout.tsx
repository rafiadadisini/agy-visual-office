import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fortawesome/fontawesome-svg-core/styles.css";
import { RuntimeProvider } from "@/components/RuntimeProvider";
import { THEME_STORAGE_KEY, ThemeProvider } from "@/components/ThemeProvider";
import { initializeFontAwesome } from "@/lib/icons";
import "./globals.css";

initializeFontAwesome();

export const metadata: Metadata = {
  title: "Newagy Dashboard",
  description: "Dashboard pemantauan real-time aktivitas workspace newagy-studio.",
};

export const viewport: Viewport = {
  colorScheme: "light dark",
};

// Menyiapkan skrip tema inline untuk menerapkan class dark sebelum proses hidrasi React berjalan.
const THEME_INIT_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)};var s=localStorage.getItem(k);var d=s==="dark"||(s!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);document.documentElement.style.colorScheme=d?"dark":"light";}catch(e){}})();`;

/**
 * Merender kerangka root HTML aplikasi beserta ThemeProvider untuk dukungan Light Mode dan Dark Mode.
 */
export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>): ReactNode {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        {/* Menjalankan skrip tema inline lebih awal untuk mencegah kilatan tema yang salah saat muat awal. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-mint_cream-500 text-dark_teal-100 antialiased dark:bg-dark_teal-100 dark:text-mint_cream-500">
        <ThemeProvider>
          <RuntimeProvider>{children}</RuntimeProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
