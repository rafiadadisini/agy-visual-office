import type { ReactNode } from "react";
import { SubPageShell } from "@/components/SubPageShell";
import { HistoryView } from "@/components/monitoring/HistoryView";

/**
 * Merender halaman History dengan daftar riwayat aktivitas aktual workspace Antigravity.
 */
export default function HistoryPage(): ReactNode {
  return (
    <SubPageShell pageKey="history">
      <HistoryView />
    </SubPageShell>
  );
}
