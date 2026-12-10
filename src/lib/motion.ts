import type { Transition, Variants } from 'motion/react';

export const GHAIMA_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const FAST_TRANSITION: Transition = {
  duration: 0.18,
  ease: GHAIMA_EASE,
};

export const SMOOTH_TRANSITION: Transition = {
  duration: 0.36,
  ease: GHAIMA_EASE,
};

export const PAGE_VARIANTS: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.28, ease: GHAIMA_EASE } },
  exit: { opacity: 0, y: -6, transition: { duration: 0.16, ease: GHAIMA_EASE } },
};

export const REVEAL_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.42, ease: GHAIMA_EASE },
  },
};

export const STAGGER_CONTAINER: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.03,
    },
  },
};

export const STAGGER_ITEM: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.32, ease: GHAIMA_EASE },
  },
};

export const STEP_PANEL_VARIANTS: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.22, ease: GHAIMA_EASE } },
  exit: { opacity: 0, y: -8, transition: { duration: 0.14, ease: GHAIMA_EASE } },
};

export const DRAWER_VARIANTS: Variants = {
  initial: { opacity: 0, scale: 0.96, y: -6 },
  animate: { opacity: 1, scale: 1, y: 0, transition: { duration: 0.2, ease: GHAIMA_EASE } },
  exit: { opacity: 0, scale: 0.96, y: -6, transition: { duration: 0.14, ease: GHAIMA_EASE } },
};

export const MODAL_VARIANTS: Variants = {
  initial: { opacity: 0, scale: 0.95, y: 10 },
  animate: { opacity: 1, scale: 1, y: 0, transition: { duration: 0.22, ease: GHAIMA_EASE } },
  exit: { opacity: 0, scale: 0.96, y: 8, transition: { duration: 0.15, ease: GHAIMA_EASE } },
};
