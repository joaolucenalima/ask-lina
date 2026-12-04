import { cn } from "@/shared/lib/utils";

/** Loading placeholder block. Size it with `className`; use `rounded-full` for menu rows. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn("animate-pulse rounded-small bg-fill-2 motion-reduce:animate-none", className)}
      {...props}
    />
  );
}

export { Skeleton };
