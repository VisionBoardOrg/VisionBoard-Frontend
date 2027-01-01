"use client";

import { useEffect } from "react";
import { MotionConfig } from "motion/react";
import { ensureGenieTriggerTracking } from "@/hooks/useGenieEffect";

/**
 * Root motion configuration.
 * Automatically disables transform/layout animations when the user enables
 * "Reduce motion" in their OS/browser accessibility settings, and activates
 * lightweight capture-phase trigger tracking for the WebGL macOS Genie Effect.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    ensureGenieTriggerTracking();
  }, []);

  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
