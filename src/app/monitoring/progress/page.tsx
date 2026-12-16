import type { ReactNode } from "react";
import { SubPageShell } from "@/components/SubPageShell";
import { ProgressView } from "@/components/monitoring/ProgressView";

/**
 * Merender halaman Monitoring Progress dengan data kemajuan pengerjaan sesi aktual dari runtime.
 */
export default function ProgressPage(): ReactNode {
  return (
    <SubPageShell pageKey="progress">
      <ProgressView />
    </SubPageShell>
  );
}
