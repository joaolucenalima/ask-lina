import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cn } from "@/shared/lib/utils";
import { cva } from "class-variance-authority";
import { Spinner } from "./spinner";

const buttonVariants = cva(
  "focus-ring group/button relative inline-flex shrink-0 items-center justify-center border border-transparent font-semibold whitespace-nowrap transition-colors duration-(--duration-quick) ease-standard select-none data-disabled:pointer-events-none aria-busy:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary:
          "rounded-medium bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed data-disabled:bg-fill-2 data-disabled:text-disabled",
        secondary:
          "rounded-full border-border bg-transparent text-foreground hover:border-border-hover active:border-border-hover active:shadow-[inset_0_0_0_1px_var(--color-border-hover)] data-disabled:border-divider data-disabled:text-disabled",
        text: "rounded-medium text-foreground hover:bg-tint-hover active:bg-tint-pressed data-disabled:text-disabled",
        icon: "rounded-full text-foreground hover:bg-tint-hover active:bg-tint-pressed data-disabled:text-disabled",
        glass:
          "rounded-full border-glass-stroke bg-glass-fill-subtle font-normal text-foreground transition-[background-color,border-color,box-shadow] duration-(--duration-open) hover:bg-glass-scrolled active:border-border active:bg-glass-scrolled active:shadow-[inset_0_0_0_1px_var(--color-border)] data-disabled:text-disabled",
      },
      size: {
        s: "h-control-s text-caption [&_svg:not([class*='size-'])]:size-icon-s",
        m: "h-control-m text-small [&_svg:not([class*='size-'])]:size-icon-m",
      },
    },
    compoundVariants: [
      { variant: ["primary", "text"], size: "s", className: "px-3" },
      { variant: ["primary", "text"], size: "m", className: "px-4" },
      { variant: "secondary", size: "s", className: "px-4" },
      { variant: "secondary", size: "m", className: "px-6" },
      { variant: "glass", className: "px-4" },
      { variant: "icon", size: "s", className: "w-control-s" },
      { variant: "icon", size: "m", className: "w-control-m" },
    ],
    defaultVariants: {
      variant: "primary",
      size: "m",
    },
  },
);

type ButtonProps = ButtonPrimitive.Props & {
  /** Shows a spinner over the content, sets `aria-busy` and ignores clicks. */
  loading?: boolean;
} & (
    | { variant?: "primary" | "secondary" | "text" | "icon"; size?: "s" | "m" }
    // Glass exists only in size S (suggestion pills).
    | { variant: "glass"; size?: "s" }
  );

/**
 * Lina button. Variants: `primary` (default), `secondary`, `text`, `icon` (square, give it an
 * `aria-label`) and `glass` (size `s` only). Sizes: `s` 36px, `m` 44px (default).
 * Pass `render={<a href=… />}` (and `nativeButton={false}`) to render a link.
 * `loading` keeps the button's size, hides the content and blocks clicks without using the
 * disabled look; `disabled` uses the disabled tokens.
 */
function Button({
  className,
  variant = "primary",
  size = "m",
  loading = false,
  onClick,
  children,
  ...props
}: ButtonProps) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant}
      data-size={size}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      onClick={(event) => {
        if (loading) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      {...props}
    >
      <span className={cn("inline-flex items-center justify-center gap-2", loading && "opacity-0")}>
        {children}
      </span>
      {loading ? (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner decorative size={size} tone={variant === "primary" ? "on-primary" : "default"} />
        </span>
      ) : null}
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants };
export type { ButtonProps };
