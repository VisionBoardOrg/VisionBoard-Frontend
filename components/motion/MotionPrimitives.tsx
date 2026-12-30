"use client";

import React from "react";
import { motion, type HTMLMotionProps } from "motion/react";
import {
  MOTION_DURATION,
  MOTION_EASE,
  MOTION_VIEWPORT,
  staggerContainerVariants,
  staggerItemVariants,
} from "@/lib/motion";

interface RevealProps extends HTMLMotionProps<"div"> {
  children: React.ReactNode;
  /** Vertical offset in pixels before settling to 0 */
  y?: number;
  /** Delay in seconds */
  delay?: number;
  /** Animation duration in seconds */
  duration?: number;
  /** Animate on mount instead of waiting for viewport scroll */
  immediate?: boolean;
}

/**
 * Crisp entrance reveal using transform + opacity.
 * Uses `viewport={{ once: true, amount: "some" }}` so tall sections never stall at opacity 0.
 */
export function Reveal({
  children,
  y = 16,
  delay = 0,
  duration = MOTION_DURATION.slow,
  immediate = false,
  className,
  ...props
}: RevealProps) {
  if (immediate) {
    return (
      <motion.div
        initial={{ opacity: 0, y }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration, delay, ease: MOTION_EASE.out }}
        className={className}
        {...props}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={MOTION_VIEWPORT}
      transition={{ duration, delay, ease: MOTION_EASE.out }}
      className={className}
      {...props}
    >
      {children}
    </motion.div>
  );
}

interface StaggerGroupProps extends HTMLMotionProps<"div"> {
  children: React.ReactNode;
  immediate?: boolean;
}

/**
 * Coordinates staggered entrance animations across child `StaggerItem` elements.
 */
export function StaggerGroup({
  children,
  immediate = false,
  className,
  ...props
}: StaggerGroupProps) {
  if (immediate) {
    return (
      <motion.div
        variants={staggerContainerVariants}
        initial="hidden"
        animate="visible"
        className={className}
        {...props}
      >
        {children}
      </motion.div>
    );
  }

  return (
    <motion.div
      variants={staggerContainerVariants}
      initial="hidden"
      whileInView="visible"
      viewport={MOTION_VIEWPORT}
      className={className}
      {...props}
    >
      {children}
    </motion.div>
  );
}

interface StaggerItemProps extends HTMLMotionProps<"div"> {
  children: React.ReactNode;
  /** Subtle tactile hover lift for interactive/feature cards */
  hoverLift?: boolean;
}

export function StaggerItem({
  children,
  hoverLift = false,
  className,
  ...props
}: StaggerItemProps) {
  return (
    <motion.div
      variants={staggerItemVariants}
      whileHover={hoverLift ? { y: -3, transition: { duration: MOTION_DURATION.fast, ease: MOTION_EASE.out } } : undefined}
      className={className}
      {...props}
    >
      {children}
    </motion.div>
  );
}
