"use client";

import { useEffect, useId, useLayoutEffect, useRef, type RefObject } from "react";
import {
  ensureGenieTriggerTracking,
  playModalGenieClose,
  playModalGenieOpen,
} from "@/hooks/useGenieEffect";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface UseModalA11yOptions {
  /** Optional ref to receive initial focus when the dialog opens. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Lock document body scrolling while active (default: true). */
  lockScroll?: boolean;
  /** Trap Tab focus inside non-<dialog> overlays (default: true; set false for non-modal side panels per dialog Rule 2). */
  trapFocus?: boolean;
  /** Enable GPU-accelerated macOS Genie open/close deformation for `<dialog>` modals (default: true; automatically skipped on `.mobile-nav-drawer`). */
  genie?: boolean;
  /** Optional explicit trigger element to anchor the Genie effect to. */
  triggerRef?: RefObject<HTMLElement | null>;
}

/**
 * Keyboard & focus accessibility for modal `<dialog>` elements and fallback containers:
 * - Opens native `<dialog>` elements via `showModal()` (providing top-layer promotion,
 *   background `inert`, native focus containment, `::backdrop`, and focus return)
 * - Polyfills `<dialog closedby="any">` light-dismiss using pointerdown + pointerup
 *   bounding-box checks when `HTMLDialogElement.prototype.closedBy` is unavailable
 * - Does NOT mutate `document.body.style.overflow` (scroll containment is handled via
 *   CSS `overscroll-behavior: contain` on `dialog:modal` and `dialog::backdrop`)
 */
export function useModalA11y(
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
  active = true,
  options?: UseModalA11yOptions
) {
  const onCloseRef = useRef(onClose);
  const initialFocusRef = options?.initialFocusRef;
  const trapFocus = options?.trapFocus ?? true;
  const genieEnabled = options?.genie ?? true;
  const triggerRef = options?.triggerRef;
  const modalWindowId = useId();

  useEffect(() => {
    ensureGenieTriggerTracking();
  }, []);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Use useLayoutEffect so native `<dialog>` opens before paint (letting us capture
  // its exact layout for the WebGL Genie restore animation) AND cleanup runs
  // synchronously before React detaches the DOM node (so we capture the live modal
  // content for the WebGL Genie minimize animation on close/cancel).
  useIsomorphicLayoutEffect(() => {
    if (!active) return;

    const node = ref.current;
    if (!node) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;

    if (typeof HTMLDialogElement !== "undefined" && node instanceof HTMLDialogElement) {
      const shouldUseGenie =
        genieEnabled && !node.classList.contains("mobile-nav-drawer");

      if (!node.open) {
        try {
          node.showModal();
        } catch {
          // Ignore if already open in another mode
        }
      }

      const cleanupGenieOpen = shouldUseGenie
        ? playModalGenieOpen(modalWindowId, node, previouslyFocused, {
            triggerElement: triggerRef?.current,
          })
        : null;

      const focusFrame = requestAnimationFrame(() => {
        if (initialFocusRef?.current && node.contains(initialFocusRef.current)) {
          initialFocusRef.current.focus();
        }
      });

      const handleCancel = (e: Event) => {
        e.preventDefault();
        onCloseRef.current();
      };

      node.addEventListener("cancel", handleCancel);

      let cleanupLightDismiss: (() => void) | undefined;
      const closedByAttr = node.getAttribute("closedby");
      if (closedByAttr === "any" && !("closedBy" in HTMLDialogElement.prototype)) {
        let pressedOutside = false;
        const isOutside = (e: PointerEvent) => {
          const r = node.getBoundingClientRect();
          return (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          );
        };
        const onPointerDown = (e: PointerEvent) => {
          pressedOutside = isOutside(e);
        };
        const onPointerUp = (e: PointerEvent) => {
          if (pressedOutside && isOutside(e)) {
            onCloseRef.current();
          }
        };
        node.addEventListener("pointerdown", onPointerDown);
        node.addEventListener("pointerup", onPointerUp);
        cleanupLightDismiss = () => {
          node.removeEventListener("pointerdown", onPointerDown);
          node.removeEventListener("pointerup", onPointerUp);
        };
      }

      return () => {
        cancelAnimationFrame(focusFrame);
        node.removeEventListener("cancel", handleCancel);
        cleanupLightDismiss?.();
        cleanupGenieOpen?.();

        if (shouldUseGenie && node.open) {
          playModalGenieClose(modalWindowId, node, {
            triggerElement: triggerRef?.current,
          });
        }

        if (node.open) {
          try {
            node.close();
          } catch {
            // Ignore if already detached
          }
        }
      };
    }

    const focusFrame = requestAnimationFrame(() => {
      if (initialFocusRef?.current && node.contains(initialFocusRef.current)) {
        initialFocusRef.current.focus();
        return;
      }
      if (node.contains(document.activeElement)) return;
      const firstFocusable = Array.from(
        node.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).find((el) => el.getClientRects().length > 0);

      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        if (!node.hasAttribute("tabindex")) {
          node.setAttribute("tabindex", "-1");
        }
        node.focus();
      }
    });

    function onKeyDown(e: KeyboardEvent) {
      const current = ref.current;
      if (!current) return;

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (!trapFocus || e.key !== "Tab") return;

      const focusables = Array.from(
        current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((el) => el.getClientRects().length > 0 || el === document.activeElement);

      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const activeEl = document.activeElement;

      if (e.shiftKey && (activeEl === first || !current.contains(activeEl))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (activeEl === last || !current.contains(activeEl))) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", onKeyDown, true);
      if (previouslyFocused && typeof previouslyFocused.focus === "function" && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [ref, active, initialFocusRef, trapFocus, genieEnabled, triggerRef, modalWindowId]);
}
