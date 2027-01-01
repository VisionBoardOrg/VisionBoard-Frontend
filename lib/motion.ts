import type { Transition, Variants } from "motion/react";

/**
 * Shared VisionBoard motion tokens.
 *
 * Design feel: crisp, calm, and responsive — built for a productivity workspace.
 * Avoid sluggish or overly bouncy animations; prefer quick deceleration curves
 * and transform/opacity properties for 60fps compositing.
 */
export const MOTION_DURATION = {
  fast: 0.14,
  base: 0.22,
  slow: 0.36,
  hero: 0.5,
} as const;

export const MOTION_EASE = {
  /** Primary entrance curve — quick start, smooth settle */
  out: [0.16, 1, 0.3, 1] as const,
  /** Balanced curve for state toggles & layout shifts */
  inOut: [0.4, 0, 0.2, 1] as const,
  /** Snappy exit curve */
  exit: [0.4, 0, 1, 1] as const,
} as const;

export const MOTION_SPRING = {
  /** Crisp UI indicator / pill / toggle spring */
  snappy: { type: "spring", stiffness: 460, damping: 36, mass: 0.8 } as const,
  /** Smooth panel / drawer / card reposition spring */
  gentle: { type: "spring", stiffness: 320, damping: 32, mass: 0.9 } as const,
} satisfies Record<string, Transition>;

export const MOTION_VIEWPORT = {
  once: true,
  amount: "some",
} as const;

export const fadeInUpVariants: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: MOTION_DURATION.slow,
      ease: MOTION_EASE.out,
    },
  },
};

export const fadeInVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      duration: MOTION_DURATION.base,
      ease: MOTION_EASE.out,
    },
  },
};

export const staggerContainerVariants: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.06,
      delayChildren: 0.04,
    },
  },
};

export const staggerItemVariants: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: MOTION_DURATION.slow,
      ease: MOTION_EASE.out,
    },
  },
};
