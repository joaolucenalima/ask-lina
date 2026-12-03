import { cn } from "@/shared/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";

const spinnerVariants = cva("relative inline-flex shrink-0 items-center justify-center", {
  variants: {
    size: {
      s: "size-icon-s",
      m: "size-icon-m",
    },
  },
  defaultVariants: { size: "m" },
});

const arcVariants = cva(
  "absolute inset-0 animate-spin rounded-full border-2 motion-reduce:hidden",
  {
    variants: {
      tone: {
        default: "border-divider border-t-primary",
        "on-primary": "border-on-primary/30 border-t-on-primary",
      },
    },
    defaultVariants: { tone: "default" },
  },
);

const dotVariants = cva("size-(--dot-size-s) rounded-full", {
  variants: {
    tone: {
      default: "bg-primary",
      "on-primary": "bg-on-primary",
    },
  },
  defaultVariants: { tone: "default" },
});

type SpinnerProps = Omit<React.ComponentProps<"span">, "children"> &
  VariantProps<typeof spinnerVariants> &
  VariantProps<typeof arcVariants> & {
    /** Hides the spinner from assistive tech (use when the parent already announces the busy state). */
    decorative?: boolean;
  };

/**
 * Loading indicator: a 2px animated arc over a track. Under `prefers-reduced-motion` it becomes
 * three static dots. Announces "Carregando" unless `decorative`.
 */
function Spinner({ className, size, tone, decorative = false, ...props }: SpinnerProps) {
  return (
    <span
      data-slot="spinner"
      {...(decorative ? { "aria-hidden": true } : { role: "status" })}
      className={cn(spinnerVariants({ size }), className)}
      {...props}
    >
      <span className={arcVariants({ tone })} />
      <span className="hidden items-center gap-px motion-reduce:flex">
        <span className={dotVariants({ tone })} />
        <span className={dotVariants({ tone })} />
        <span className={dotVariants({ tone })} />
      </span>
      {decorative ? null : <span className="sr-only">Carregando</span>}
    </span>
  );
}

export { Spinner, spinnerVariants };
export type { SpinnerProps };
