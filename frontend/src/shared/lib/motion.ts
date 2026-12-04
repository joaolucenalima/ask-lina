/** Same curve and durations as `--ease-standard`, `--duration-quick` and `--duration-open`. */
const standardTransition = { duration: 0.25, ease: [0.2, 0.7, 0.2, 1] } as const;
const quickTransition = { duration: 0.15, ease: [0.2, 0.7, 0.2, 1] } as const;
/** Moves that cross the screen (e.g. the composer docking) take longer than a fade. */
const travelTransition = { duration: 0.4, ease: [0.2, 0.7, 0.2, 1] } as const;

/**
 * Pop for a message that appears: scales up from the bubble's tail corner (top-left) with a small,
 * quick overshoot. Spread into `transition` (`{ ...popTransition, delay }`); pair with `popVariants`.
 */
const popTransition = { type: "spring", stiffness: 420, damping: 18, mass: 0.8 } as const;
const popVariants = {
  hidden: { opacity: 0, scale: 0.7 },
  visible: { opacity: 1, scale: 1 },
} as const;
/** Use as the `style` of the popping element so it grows out of the tail corner. */
const popOrigin = { transformOrigin: "top left" } as const;

/**
 * Entrance "rise": fades in while moving up a few px. Spread the result on a `motion` element
 * (`<motion.h1 {...rise(0.1)} />`); `delay` (s) places it in a sequence, see `ENTRANCE_STEP`.
 * Transform/opacity only, so it never shifts layout.
 */
const ENTRANCE_STEP = 0.08;
const riseTransition = { duration: 0.4, ease: [0.2, 0.7, 0.2, 1] } as const;
function rise(delay = 0, distance = 10) {
  return {
    initial: { opacity: 0, y: distance },
    animate: { opacity: 1, y: 0 },
    transition: { ...riseTransition, delay },
  } as const;
}

/** Hover lift and press-down for small glass controls; spread on a `motion` wrapper. */
const liftProps = {
  whileHover: { y: -2 },
  whileTap: { scale: 0.97, y: 0 },
  transition: quickTransition,
} as const;

export {
  ENTRANCE_STEP,
  liftProps,
  popOrigin,
  rise,
  riseTransition,
  popTransition,
  popVariants,
  quickTransition,
  standardTransition,
  travelTransition,
};
