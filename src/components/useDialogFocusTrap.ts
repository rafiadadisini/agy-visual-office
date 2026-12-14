"use client";

import type { RefObject } from "react";
import { useEffect, useRef } from "react";

const FOCUSABLE_SELECTOR = [
  'a[href]:not([aria-disabled="true"]):not([tabindex="-1"])',
  'button:not(:disabled):not([aria-disabled="true"]):not([tabindex="-1"])',
  'textarea:not(:disabled):not([aria-disabled="true"]):not([tabindex="-1"])',
  'input:not(:disabled):not([aria-disabled="true"]):not([tabindex="-1"])',
  'select:not(:disabled):not([aria-disabled="true"]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"]):not(:disabled):not([aria-disabled="true"])',
].join(", ");

/**
 * Mengambil daftar elemen interaktif yang terlihat, aktif, dan dapat menerima fokus di dalam kontainer dialog.
 */
function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return candidates.filter((element) => {
    if (element.matches(":disabled") || element.getAttribute("aria-disabled") === "true") {
      return false;
    }
    const isRendered = element.offsetParent !== null || element.getClientRects().length > 0;
    return isRendered && window.getComputedStyle(element).visibility !== "hidden";
  });
}

/**
 * Mengelola fokus otomatis, focus trap Tab/Shift+Tab, pemulihan fokus trigger, dan penutupan Escape untuk dialog modal.
 */
export function useDialogFocusTrap(
  isOpen: boolean,
  dialogRef: RefObject<HTMLElement | null>,
  onClose?: () => void,
  isActiveLayer = true,
): void {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const isActiveLayerRef = useRef(isActiveLayer);

  // Menyimpan referensi terbaru callback onClose dan status layer aktif agar listener tetap stabil lintas render.
  useEffect(() => {
    onCloseRef.current = onClose;
    isActiveLayerRef.current = isActiveLayer;
  }, [onClose, isActiveLayer]);

  // Menyimpan elemen terfokus sebelum dialog terbuka dan mengembalikan fokus saat dialog ditutup.
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const activeElement = document.activeElement;
    previousFocusRef.current = activeElement instanceof HTMLElement ? activeElement : null;

    return () => {
      const previousElement = previousFocusRef.current;
      previousFocusRef.current = null;
      if (isActiveLayerRef.current && previousElement && previousElement.isConnected) {
        previousElement.focus();
      }
    };
  }, [isOpen]);

  // Memindahkan fokus awal ke dalam kontainer dialog hanya ketika dialog terbuka pada layer aktif.
  useEffect(() => {
    if (!isOpen || !isActiveLayer) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      const container = dialogRef.current;
      if (!container || container.contains(document.activeElement)) {
        return;
      }
      const focusables = getFocusableElements(container);
      const initialTarget = focusables[0] ?? container;
      initialTarget.focus();
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [isOpen, isActiveLayer, dialogRef]);

  // Mendaftarkan listener keydown capture-phase untuk menangani Escape modal dan perputaran fokus Tab pada layer aktif.
  useEffect(() => {
    if (!isOpen || !isActiveLayer) {
      return;
    }

    /** Menangani tombol Escape dan navigasi Tab/Shift+Tab agar fokus tetap berada di dalam dialog aktif. */
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        onCloseRef.current?.();
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const container = dialogRef.current;
      if (!container) {
        return;
      }

      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement;

      if (event.shiftKey) {
        if (current === first || !container.contains(current)) {
          event.preventDefault();
          last.focus();
        }
        return;
      }

      if (current === last || !container.contains(current)) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, isActiveLayer, dialogRef]);
}
