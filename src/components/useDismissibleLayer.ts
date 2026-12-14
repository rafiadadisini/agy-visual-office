"use client";

import type { RefObject } from "react";
import { useEffect, useRef } from "react";

/**
 * Mendefinisikan opsi tambahan untuk menyesuaikan perilaku penutupan dan pemulihan fokus lapisan pop-over.
 */
export interface UseDismissibleLayerOptions {
  ignoreTarget?: (target: Node) => boolean;
  triggerRef?: RefObject<HTMLElement | null>;
}

/**
 * Menutup panel pop-over secara otomatis saat pengguna menekan Escape, mengklik di luar, atau memindahkan fokus keluar area kontainer.
 */
export function useDismissibleLayer(
  isOpen: boolean,
  containerRef: RefObject<HTMLElement | null>,
  onDismiss: () => void,
  options?: UseDismissibleLayerOptions,
): void {
  const onDismissRef = useRef(onDismiss);
  const ignoreTargetRef = useRef(options?.ignoreTarget);
  const triggerRefOptionRef = useRef(options?.triggerRef);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Menyimpan referensi terbaru callback dan opsi agar listener DOM tetap stabil saat fungsi pemanggil berubah.
  useEffect(() => {
    onDismissRef.current = onDismiss;
    ignoreTargetRef.current = options?.ignoreTarget;
    triggerRefOptionRef.current = options?.triggerRef;
  }, [onDismiss, options?.ignoreTarget, options?.triggerRef]);

  // Mendaftarkan listener Escape, pointerdown luar kontainer, dan focusin keluar kontainer selama lapisan terbuka.
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const activeElement = document.activeElement;
    previousFocusRef.current = activeElement instanceof HTMLElement ? activeElement : null;

    /** Menutup lapisan saat tombol Escape ditekan dan mengembalikan fokus ke elemen trigger terkait. */
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") {
        return;
      }
      event.preventDefault();
      const triggerElement = triggerRefOptionRef.current?.current ?? previousFocusRef.current;
      onDismissRef.current();
      if (triggerElement && triggerElement.isConnected) {
        triggerElement.focus();
      }
    };

    /** Menutup lapisan saat pengguna mengklik atau menyentuh area di luar kontainer referensi. */
    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node) || ignoreTargetRef.current?.(target)) {
        return;
      }
      if (containerRef.current && !containerRef.current.contains(target)) {
        onDismissRef.current();
      }
    };

    /** Menutup lapisan saat fokus keyboard berpindah ke elemen di luar kontainer referensi. */
    const handleFocusIn = (event: FocusEvent): void => {
      const target = event.target;
      if (!(target instanceof Node) || ignoreTargetRef.current?.(target)) {
        return;
      }
      if (containerRef.current && !containerRef.current.contains(target)) {
        onDismissRef.current();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("focusin", handleFocusIn);

    return () => {
      previousFocusRef.current = null;
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("focusin", handleFocusIn);
    };
  }, [isOpen, containerRef]);
}
