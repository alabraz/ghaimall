import type { Transition, Variants } from 'motion/react';

export const GHAIMA_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const FAST_TRANSITION: Transition = {
  duration: 0.18,
  ease: GHAIMA_EASE,
};

export const SMOOTH_TRANSITION: Transition = {
  duration: 0.42,
  ease: GHAIMA_EASE,
};

export const PAGE_VARIANTS: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.32, ease: GHAIMA_EASE } },
  exit: { opacity: 0, y: -6, transition: { duration: 0.18, ease: GHAIMA_EASE } },
};

export const REVEAL_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 18 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.48, ease: GHAIMA_EASE },
  },
};

export const STAGGER_CONTAINER: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.06,
      delayChildren: 0.04,
    },
  },
};

export const STAGGER_ITEM: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.38, ease: GHAIMA_EASE },
  },
};
