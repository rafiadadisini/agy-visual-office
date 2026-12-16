import type { ReactNode } from "react";
import { SubPageShell } from "@/components/SubPageShell";
import { DocsView } from "@/components/docs/DocsView";

/**
 * Merender halaman Docs dengan dokumentasi operasional dan referensi teknis AGY Visual Office.
 */
export default function DocsPage(): ReactNode {
  return (
    <SubPageShell pageKey="docs">
      <DocsView />
    </SubPageShell>
  );
}
