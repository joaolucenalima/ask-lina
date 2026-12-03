import linaFace from "../../../assets/lina-rosto.webp";
import { cn } from "@/shared/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";

const avatarVariants = cva("shrink-0 overflow-hidden rounded-full bg-fill-1 object-cover", {
  variants: {
    size: {
      s: "size-(--avatar-s)",
      m: "size-(--avatar-m)",
      l: "size-(--avatar-l)",
    },
  },
  defaultVariants: { size: "m" },
});

type AvatarProps = Omit<React.ComponentProps<"img">, "src" | "width" | "height"> &
  VariantProps<typeof avatarVariants>;

/** The Lina mascot face as a circle: `s` 24px, `m` 32px, `l` 40px. */
function Avatar({ className, size, alt = "Lina", ...props }: AvatarProps) {
  return (
    <img
      data-slot="avatar"
      src={linaFace}
      alt={alt}
      className={cn(avatarVariants({ size }), className)}
      {...props}
    />
  );
}

export { Avatar, avatarVariants };
export type { AvatarProps };
