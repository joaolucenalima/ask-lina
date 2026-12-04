import { cn } from "@/shared/lib/utils";

/**
 * Three dots that hop and darken in sequence while the Lina is preparing or streaming an answer.
 * Static dots (opacity 1/0.6/0.3) under `prefers-reduced-motion`. Announces "A Lina está digitando" unless `announce` is false (visible text already says it).
 */
function TypingIndicator({
  className,
  announce = true,
  ...props
}: Omit<React.ComponentProps<"span">, "children"> & { announce?: boolean }) {
  const dot =
    "size-(--dot-size) rounded-full bg-muted-foreground animate-[typing-dot-hop_1.2s_ease-in-out_infinite] motion-reduce:animate-none";
  return (
    <span
      data-slot="typing-indicator"
      role={announce ? "status" : undefined}
      className={cn("inline-flex items-center gap-1 px-3 py-2", className)}
      {...props}
    >
      <span aria-hidden className={cn(dot)} />
      <span aria-hidden className={cn(dot, "[animation-delay:150ms] motion-reduce:opacity-60")} />
      <span aria-hidden className={cn(dot, "[animation-delay:300ms] motion-reduce:opacity-30")} />
      {announce ? <span className="sr-only">A Lina está digitando</span> : null}
    </span>
  );
}

export { TypingIndicator };
