import type { ReactNode } from "react";
import { SubPageShell } from "@/components/SubPageShell";
import { LogsView } from "@/components/monitoring/LogsView";

/**
 * Merender halaman Monitoring Logs dengan aliran catatan aktivitas runtime aktual secara real-time.
 */
export default function LogsPage(): ReactNode {
  return (
    <SubPageShell
      title="Logs"
      subtitle="Aliran catatan aktivitas runtime agent dan workspace newagy-studio."
    >
      <LogsView />
    </SubPageShell>
  );
}
