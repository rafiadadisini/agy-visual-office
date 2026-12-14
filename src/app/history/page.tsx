import type { ReactNode } from "react";
import { SubPageShell } from "@/components/SubPageShell";
import { HistoryView } from "@/components/monitoring/HistoryView";

/**
 * Merender halaman History dengan daftar riwayat aktivitas aktual workspace newagy-studio.
 */
export default function HistoryPage(): ReactNode {
  return (
    <SubPageShell
      title="History"
      subtitle="Catatan riwayat aktivitas workspace newagy-studio beserta status penyelesaiannya."
    >
      <HistoryView />
    </SubPageShell>
  );
}
