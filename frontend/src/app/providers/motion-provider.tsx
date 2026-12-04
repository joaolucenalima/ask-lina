import { MotionConfig } from "motion/react";
import type * as React from "react";
import { standardTransition } from "@/shared/lib/motion";

/**
 * App-wide defaults for `motion` animations. `reducedMotion="user"` drops transform and layout
 * animations (keeping opacity) when the OS asks for reduced motion.
 */
function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={standardTransition}>
      {children}
    </MotionConfig>
  );
}

export { MotionProvider };
