import { useEffect, useState } from "react";

/** Same curve and durations as `--ease-standard`, `--duration-quick` and `--duration-open`. */
const ease = [0.2, 0.7, 0.2, 1] as const;
const standardTransition = { duration: 0.25, ease } as const;
const quickTransition = { duration: 0.15, ease } as const;

/** Enters with a small upward movement, or starts settled when motion is disabled. */
function riseWhen(enabled: boolean) {
  return {
    initial: enabled ? { opacity: 0, y: 8 } : false,
    animate: { opacity: 1, y: 0 },
    transition: enabled ? standardTransition : { duration: 0 },
  } as const;
}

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

/** Do not fade content on mount when the system requests reduced motion. */
function useMotionAllowed() {
  const [allowed, setAllowed] = useState(() =>
    typeof window === "undefined"
      ? true
      : !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setAllowed(!query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return allowed;
}

export {
  quickTransition,
  riseWhen,
  standardTransition,
  suppressNextEntrance,
  useEntrance,
  useMotionAllowed,
};
