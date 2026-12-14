"use client";

import { useRuntimeContext, type UseRuntimeStreamResult } from "@/components/RuntimeProvider";

export type { UseRuntimeStreamResult };

/**
 * Mengambil state snapshot runtime real-time dari konteks RuntimeProvider pada tingkat akar aplikasi.
 */
export function useRuntimeStream(): UseRuntimeStreamResult {
  return useRuntimeContext();
}
