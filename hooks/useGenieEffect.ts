"use client";

import { useCallback, useEffect, useId, useRef, useState, type RefObject } from "react";
import { captureElementSnapshot, resolveModalSurface } from "@/lib/genie/dom-snapshot";
import {
  getGenieEngine,
  prefersReducedMotion,
  toGenieRect,
  type GenieRect,
} from "@/lib/genie/genie-engine";

interface LastTriggerRecord {
  element: HTMLElement | null;
  rect: GenieRect;
  timestamp: number;
}

const INTERACTIVE_TRIGGER_SELECTOR =
  'button, a, [role="button"], [role="menuitem"], [role="option"], [data-genie-trigger]';

let triggerTrackingInitialized = false;
let lastTrigger: LastTriggerRecord | null = null;
const manualTriggers = new Map<string, HTMLElement>();

/**
 * Installs a lightweight passive capture listener so every modal automatically
 * knows the exact screen coordinates of the element that triggered it.
 */
export function ensureGenieTriggerTracking(): void {
  if (triggerTrackingInitialized || typeof window === "undefined") return;
  triggerTrackingInitialized = true;

  const recordTarget = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return;
    // Ignore clicks originating inside an already-open modal dialog so we keep
    // the original trigger that opened the modal.
    if (target.closest("dialog[open]")) return;

    const interactive = target.closest<HTMLElement>(INTERACTIVE_TRIGGER_SELECTOR);
    const el = interactive ?? (target instanceof HTMLElement ? target : null);
    if (!el) return;

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    lastTrigger = {
      element: el,
      rect: toGenieRect(rect),
      timestamp: performance.now(),
    };
  };

  window.addEventListener("pointerdown", (e) => recordTarget(e.target), {
    capture: true,
    passive: true,
  });

  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Enter" || e.key === " ") {
        recordTarget(document.activeElement);
      }
    },
    { capture: true, passive: true }
  );
}

/**
 * Explicitly registers a trigger element for a given windowId (useful for
 * keyboard-shortcut modals like ⌘K).
 */
export function registerGenieTrigger(windowId: string, element: HTMLElement | null): void {
  if (!element) {
    manualTriggers.delete(windowId);
  } else {
    manualTriggers.set(windowId, element);
  }
}

function getFallbackAnchorRect(): GenieRect {
  if (typeof window === "undefined") {
    return { left: 0, top: 0, width: 48, height: 32 };
  }
  return {
    left: window.innerWidth / 2 - 36,
    top: window.innerHeight - 44,
    width: 72,
    height: 32,
  };
}

/**
 * Resolves the exact trigger element + screen rect for a modal that is opening.
 */
export function resolveTriggerForModal(
  windowId: string,
  previouslyFocused: HTMLElement | null,
  explicitTrigger?: HTMLElement | null
): { element: HTMLElement | null; rect: GenieRect } {
  const candidates: Array<HTMLElement | null | undefined> = [
    explicitTrigger,
    manualTriggers.get(windowId),
  ];

  // Recent pointer/keyboard trigger (within 800ms)
  if (lastTrigger && performance.now() - lastTrigger.timestamp < 800) {
    if (lastTrigger.element?.isConnected) {
      const liveRect = lastTrigger.element.getBoundingClientRect();
      if (liveRect.width > 0 && liveRect.height > 0) {
        return { element: lastTrigger.element, rect: toGenieRect(liveRect) };
      }
    }
    return { element: lastTrigger.element, rect: lastTrigger.rect };
  }

  candidates.push(previouslyFocused);

  for (const el of candidates) {
    if (!el || !el.isConnected) continue;
    if (el === document.body || el === document.documentElement) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return { element: el, rect: toGenieRect(rect) };
    }
  }

  return { element: null, rect: getFallbackAnchorRect() };
}

/**
 * Plays the WebGL macOS Genie RESTORE (unfold from trigger -> window) animation
 * for a newly opened modal element, hiding the live DOM node during playback
 * and handing off seamlessly on completion.
 */
export function playModalGenieOpen(
  windowId: string,
  modalEl: HTMLElement,
  previouslyFocused: HTMLElement | null,
  options?: { triggerElement?: HTMLElement | null; durationMs?: number }
): (() => void) | null {
  if (prefersReducedMotion()) return null;

  ensureGenieTriggerTracking();

  const trigger = resolveTriggerForModal(
    windowId,
    previouslyFocused,
    options?.triggerElement
  );

  // Force 1:1 opacity/scale during synchronous capture so @starting-style never interferes
  modalEl.setAttribute("data-genie-capturing", "true");
  const snapshot = captureElementSnapshot(modalEl);
  modalEl.removeAttribute("data-genie-capturing");
  if (!snapshot) return null;

  const windowRect = toGenieRect(snapshot.rect);
  const engine = getGenieEngine();
  engine.setWindowCoordinates(windowId, {
    windowRect,
    triggerRect: trigger.rect,
    triggerElement: trigger.element,
  });

  // Hide real DOM modal during GPU mesh playback so there is zero double-rendering
  modalEl.setAttribute("data-genie-animating", "open");

  const started = engine.play({
    windowId,
    snapshot: snapshot.canvas,
    windowRect,
    triggerRect: trigger.rect,
    direction: "restore",
    durationMs: options?.durationMs ?? 520,
    onComplete: () => {
      modalEl.removeAttribute("data-genie-animating");
    },
  });

  if (!started) {
    modalEl.removeAttribute("data-genie-animating");
    return null;
  }

  return () => {
    modalEl.removeAttribute("data-genie-animating");
  };
}

/**
 * Plays the WebGL macOS Genie MINIMIZE (bend, crease, pull window -> trigger)
 * animation synchronously right before a modal closes or unmounts.
 */
export function playModalGenieClose(
  windowId: string,
  modalEl: HTMLElement,
  options?: { triggerElement?: HTMLElement | null; durationMs?: number }
): boolean {
  if (prefersReducedMotion()) return false;

  const engine = getGenieEngine();
  const stored = engine.getWindowCoordinates(windowId);

  // Temporarily ensure the modal is visible for the synchronous snapshot if it
  // was still mid-open when cancelled.
  const wasAnimating = modalEl.hasAttribute("data-genie-animating");
  if (wasAnimating) {
    modalEl.removeAttribute("data-genie-animating");
  }

  modalEl.setAttribute("data-genie-capturing", "true");
  const surface = resolveModalSurface(modalEl);
  const liveRect = surface.getBoundingClientRect();
  const snapshot = captureElementSnapshot(modalEl);
  modalEl.removeAttribute("data-genie-capturing");
  if (!snapshot) return false;

  const windowRect =
    liveRect.width >= 2 && liveRect.height >= 2
      ? toGenieRect(liveRect)
      : stored?.windowRect ?? toGenieRect(snapshot.rect);

  // Re-measure trigger element live if still in the DOM (handles scroll/resize),
  // falling back to stored trigger coordinates.
  let triggerRect = stored?.triggerRect ?? getFallbackAnchorRect();
  const liveTriggerEl = options?.triggerElement ?? stored?.triggerElement ?? null;
  if (liveTriggerEl?.isConnected) {
    const r = liveTriggerEl.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      triggerRect = toGenieRect(r);
    }
  }

  engine.setWindowCoordinates(windowId, {
    windowRect,
    triggerRect,
    triggerElement: liveTriggerEl,
  });

  return engine.play({
    windowId,
    snapshot: snapshot.canvas,
    windowRect,
    triggerRect,
    direction: "minimize",
    durationMs: options?.durationMs ?? 540,
  });
}

export interface UseGenieEffectOptions {
  /** Optional explicit window identifier; defaults to a unique per-instance ID */
  windowId?: string;
  /** Default trigger element to minimize into / restore from */
  triggerRef?: RefObject<HTMLElement | null>;
  /** Duration in milliseconds (450–650ms recommended; default 520ms) */
  durationMs?: number;
}

/**
 * Reusable React hook for explicit macOS Genie minimize/restore control on any
 * modal, drawer, or floating window container.
 */
export function useGenieEffect(
  windowRef: RefObject<HTMLElement | null>,
  options?: UseGenieEffectOptions
) {
  const autoId = useId();
  const windowId = options?.windowId ?? `genie-window-${autoId}`;
  const durationMs = options?.durationMs ?? 520;
  const triggerRef = options?.triggerRef;
  const triggerRefHolder = useRef(triggerRef);

  const [isMinimized, setIsMinimized] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const lastTriggerElRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    triggerRefHolder.current = triggerRef;
  }, [triggerRef]);

  useEffect(() => {
    ensureGenieTriggerTracking();
    return () => {
      getGenieEngine().cancel(windowId);
    };
  }, [windowId]);

  const minimize = useCallback(
    (explicitTrigger?: HTMLElement | null, onAfterMinimize?: () => void) => {
      const el = windowRef.current;
      if (!el) return;

      const trig =
        explicitTrigger ?? triggerRefHolder.current?.current ?? lastTriggerElRef.current;
      lastTriggerElRef.current = trig;

      if (prefersReducedMotion()) {
        setIsMinimized(true);
        onAfterMinimize?.();
        return;
      }

      const snapshot = captureElementSnapshot(el);
      if (!snapshot) {
        setIsMinimized(true);
        onAfterMinimize?.();
        return;
      }

      const engine = getGenieEngine();
      const triggerResolved = resolveTriggerForModal(windowId, null, trig);
      const windowRect = toGenieRect(snapshot.rect);

      engine.setWindowCoordinates(windowId, {
        windowRect,
        triggerRect: triggerResolved.rect,
        triggerElement: triggerResolved.element,
      });

      setIsAnimating(true);
      el.setAttribute("data-genie-animating", "minimize");

      const started = engine.play({
        windowId,
        snapshot: snapshot.canvas,
        windowRect,
        triggerRect: triggerResolved.rect,
        direction: "minimize",
        durationMs,
        onComplete: () => {
          el.removeAttribute("data-genie-animating");
          setIsAnimating(false);
          setIsMinimized(true);
          onAfterMinimize?.();
        },
      });

      if (!started) {
        el.removeAttribute("data-genie-animating");
        setIsAnimating(false);
        setIsMinimized(true);
        onAfterMinimize?.();
      }
    },
    [windowRef, windowId, durationMs]
  );

  const restore = useCallback(
    (explicitTrigger?: HTMLElement | null, onAfterRestore?: () => void) => {
      const el = windowRef.current;
      if (!el) return;

      setIsMinimized(false);

      if (prefersReducedMotion()) {
        onAfterRestore?.();
        return;
      }

      const trig =
        explicitTrigger ?? triggerRefHolder.current?.current ?? lastTriggerElRef.current;
      const engine = getGenieEngine();
      const stored = engine.getWindowCoordinates(windowId);

      const snapshot = captureElementSnapshot(el);
      if (!snapshot) {
        onAfterRestore?.();
        return;
      }

      const windowRect = stored?.windowRect ?? toGenieRect(snapshot.rect);
      let triggerRect = stored?.triggerRect ?? resolveTriggerForModal(windowId, null, trig).rect;
      if (trig?.isConnected) {
        const r = trig.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          triggerRect = toGenieRect(r);
        }
      }

      setIsAnimating(true);
      el.setAttribute("data-genie-animating", "open");

      const started = engine.play({
        windowId,
        snapshot: snapshot.canvas,
        windowRect,
        triggerRect,
        direction: "restore",
        durationMs,
        onComplete: () => {
          el.removeAttribute("data-genie-animating");
          setIsAnimating(false);
          onAfterRestore?.();
        },
      });

      if (!started) {
        el.removeAttribute("data-genie-animating");
        setIsAnimating(false);
        onAfterRestore?.();
      }
    },
    [windowRef, windowId, durationMs]
  );

  return {
    windowId,
    isMinimized,
    isAnimating,
    minimize,
    restore,
  };
}
