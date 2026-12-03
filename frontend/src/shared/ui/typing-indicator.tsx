import { cn } from "@/shared/lib/utils";

/**
 * Three pulsing dots shown while the Lina is preparing or streaming an answer. Static, equal dots
 * under `prefers-reduced-motion`. Announces "A Lina está digitando".
 */
function TypingIndicator({ className, ...props }: Omit<React.ComponentProps<"span">, "children">) {
  const dot = "size-(--dot-size) rounded-full bg-muted-foreground motion-reduce:animate-none";
  return (
    <span
      data-slot="typing-indicator"
      role="status"
      className={cn("inline-flex items-center gap-1 px-3 py-2", className)}
      {...props}
    >
      <span aria-hidden className={cn(dot, "animate-pulse")} />
      <span aria-hidden className={cn(dot, "animate-pulse [animation-delay:200ms]")} />
      <span aria-hidden className={cn(dot, "animate-pulse [animation-delay:400ms]")} />
      <span className="sr-only">A Lina está digitando</span>
    </span>
  );
}

export { TypingIndicator };
