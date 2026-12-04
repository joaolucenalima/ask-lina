import { MotionConfig } from "motion/react";
import type * as React from "react";
import { standardTransition } from "@/shared/lib/motion";

/**
 * App-wide defaults for `motion` animations. Reduced motion disables transform and layout
 * animations, while components with opacity entrances start in their settled state.
 */
function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={standardTransition}>
      {children}
    </MotionConfig>
  );
}

export { MotionProvider };
