import type { ReactNode } from "react";
import { SubPageShell } from "@/components/SubPageShell";
import { TokenUsageView } from "@/components/monitoring/TokenUsageView";

/**
 * Merender halaman Monitoring Token Usage dengan visualisasi Apache ECharts berbasis data runtime aktual.
 */
export default function TokenUsagePage(): ReactNode {
  return (
    <SubPageShell
      title="Token Usage"
      subtitle="Pemantauan statistik penggunaan token workspace newagy-studio secara real-time."
    >
      <TokenUsageView />
    </SubPageShell>
  );
}
