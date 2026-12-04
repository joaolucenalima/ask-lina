import { useEffect, useState } from "react";

/** Same curve and durations as `--ease-standard`, `--duration-quick` and `--duration-open`. */
const standardTransition = {
  duration: 0.25,
  ease: [0.2, 0.7, 0.2, 1],
} as const;
const quickTransition = { duration: 0.15, ease: [0.2, 0.7, 0.2, 1] } as const;
/** Moves that cross the screen (e.g. the composer docking) take longer than a fade. */
const travelTransition = { duration: 0.4, ease: [0.2, 0.7, 0.2, 1] } as const;

/**
 * Pop for a message that appears: scales up from the bubble's tail corner (top-left) with a small,
 * quick overshoot. Spread into `transition` (`{ ...popTransition, delay }`); pair with `popVariants`.
 */
const popTransition = {
  type: "spring",
  stiffness: 420,
  damping: 18,
  mass: 0.8,
} as const;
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

/** `rise` that starts already settled when `enabled` is false (no entrance, same element props). */
function riseWhen(enabled: boolean, delay = 0, distance = 10) {
  const props = rise(delay, distance);
  return enabled ? props : { ...props, initial: false as const };
}

/**
 * Delay for the `index`-th item of a staggered list: `start + index * step`, capped at `limit`
 * seconds past `start` so a long list still finishes together with the short ones.
 */
function stagger(index: number, { start = 0, step = 0.04, limit = 0.16 } = {}) {
  return start + Math.min(index * step, limit);
}

/** Opacity-only fade, for content that should not move (e.g. elements that change group). */
const fadeTransition = { duration: 0.2, ease: [0.2, 0.7, 0.2, 1] } as const;

/** Entrances a screen asked to skip once, e.g. the list right after leaving a document. */
const suppressed = new Set<string>();

/** Makes the next `useEntrance(key)` mount start settled instead of playing its entrance. */
function suppressNextEntrance(key: string) {
  suppressed.add(key);
}

/**
 * Whether the entrance for `key` should play on this mount. Read it once at mount; it is `false`
 * when `suppressNextEntrance(key)` was called before (the flag is consumed after mounting).
 */
function useEntrance(key: string) {
  const [enter] = useState(() => !suppressed.has(key));
  useEffect(() => {
    suppressed.delete(key);
  }, [key]);
  return enter;
}

/** Press-down for small glass controls (no hover movement); spread on a `motion` wrapper. */
const pressProps = {
  whileTap: { scale: 0.97 },
  transition: quickTransition,
} as const;

export {
  ENTRANCE_STEP,
  fadeTransition,
  pressProps,
  popOrigin,
  rise,
  riseTransition,
  riseWhen,
  stagger,
  suppressNextEntrance,
  useEntrance,
  popTransition,
  popVariants,
  quickTransition,
  standardTransition,
  travelTransition,
};
