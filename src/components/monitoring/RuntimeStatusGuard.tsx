import type { ReactNode } from "react";
import { RuntimeStatusState } from "@/components/RuntimeStatusState";
import type { RuntimeSnapshot } from "@/lib/runtime/types";

/**
 * Mendefinisikan properti komponen guard tiga status untuk panel pemantauan runtime.
 */
export interface RuntimeStatusGuardProps {
  snapshot: RuntimeSnapshot | null;
  isLoading: boolean;
  streamError: string | null;
  isEmpty: boolean;
  waitingTitle: string;
  waitingDescription: string;
  errorTitle: string;
  errorFallbackDescription: string;
  emptyTitle: string;
  emptyDescription: string;
  emptyHeader?: ReactNode;
  children?: ReactNode;
}

/**
 * Mengembalikan pesan error koneksi yang paling faktual dari snapshot terputus atau pesan error stream.
 */
function resolveErrorDescription(
  snapshot: RuntimeSnapshot | null,
  streamError: string | null,
  fallback: string,
): string {
  const snapshotMessage = snapshot?.connection.message.trim();
  if (snapshot?.connection.status === "disconnected" && snapshotMessage) {
    return snapshotMessage;
  }
  return streamError ?? (snapshotMessage || fallback);
}

/**
 * Merender status loading, koneksi terputus, atau data kosong secara terpusat sebelum menampilkan konten pemantauan.
 */
export function RuntimeStatusGuard({
  snapshot,
  isLoading,
  streamError,
  isEmpty,
  waitingTitle,
  waitingDescription,
  errorTitle,
  errorFallbackDescription,
  emptyTitle,
  emptyDescription,
  emptyHeader,
  children,
}: Readonly<RuntimeStatusGuardProps>): ReactNode {
  if (isLoading && !snapshot) {
    return (
      <RuntimeStatusState
        variant="waiting"
        title={waitingTitle}
        description={waitingDescription}
      />
    );
  }

  if ((streamError && !snapshot) || snapshot?.connection.status === "disconnected") {
    return (
      <RuntimeStatusState
        variant="error"
        title={errorTitle}
        description={resolveErrorDescription(snapshot, streamError, errorFallbackDescription)}
      />
    );
  }

  if (!snapshot || isEmpty) {
    return (
      <>
        {emptyHeader}
        <RuntimeStatusState
          variant="empty"
          title={emptyTitle}
          description={emptyDescription}
        />
      </>
    );
  }

  return children ?? null;
}
