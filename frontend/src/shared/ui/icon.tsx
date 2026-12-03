import type { Icon as PhosphorIcon, IconProps as PhosphorIconProps } from "@phosphor-icons/react";
import { cn } from "@/shared/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";

const iconVariants = cva("shrink-0", {
  variants: {
    size: {
      s: "size-icon-s",
      m: "size-icon-m",
      l: "size-icon-l",
    },
  },
  defaultVariants: { size: "m" },
});

type IconProps = Omit<PhosphorIconProps, "size" | "weight" | "ref"> &
  VariantProps<typeof iconVariants> & {
    /** Phosphor glyph component, e.g. `FileText`. */
    icon: PhosphorIcon;
    /** Accessible name. When omitted the icon is decorative (`aria-hidden`). */
    label?: string;
  };

/**
 * Phosphor glyph at a Lina size: `s` 16px, `m` 20px, `l` 24px. Always weight regular and
 * `currentColor`. Decorative unless `label` is given.
 */
function Icon({ icon: Glyph, size = "m", label, className, ...props }: IconProps) {
  return (
    <Glyph
      data-slot="icon"
      weight="regular"
      className={cn(iconVariants({ size }), className)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      {...props}
    />
  );
}

export { Icon, iconVariants };
export type { IconProps };
