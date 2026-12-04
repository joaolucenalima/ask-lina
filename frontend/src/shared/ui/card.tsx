import { useRender } from "@base-ui/react/use-render";
import { ArrowSquareOut, FileText, type Icon as PhosphorIcon } from "@phosphor-icons/react";
import { cn } from "@/shared/lib/utils";
import { Icon } from "./icon";

type CardProps = React.ComponentProps<"div"> & {
  /** Renders a `<button>` (or the `render` element, e.g. a router link) with hover/pressed/focus states. */
  interactive?: boolean;
  /** Marks the card as the current one (primary stroke + selected tint, `aria-current`). Interactive only. */
  selected?: boolean;
  /** Replaces the rendered element, e.g. `render={<Link to="…" />}`. Implies interactive styling when `interactive`. */
  render?: useRender.ComponentProps<"div">["render"];
};

/**
 * Surface for a cited source or a document row. Static by default; with `interactive` it becomes
 * a button/link. Compose with `CardHeader`, `CardTitle` and `CardExcerpt` (all spans, so the
 * card stays valid inside a button or link).
 */
function Card({ className, interactive = false, selected = false, render, ...props }: CardProps) {
  return useRender({
    defaultTagName: interactive ? "button" : "div",
    render,
    props: {
      "data-slot": "card",
      "data-interactive": interactive ? "" : undefined,
      "data-selected": selected ? "" : undefined,
      "aria-current": interactive && selected ? "true" : undefined,
      type: interactive && !render ? "button" : undefined,
      ...props,
      className: cn(
        "group/card flex w-full flex-col gap-2 rounded-medium border border-glass-stroke bg-surface p-4 text-left text-small text-foreground shadow-bubble",
        interactive &&
          "focus-ring cursor-pointer transition-colors duration-(--duration-quick) ease-standard hover:border-divider active:border-divider active:shadow-[inset_0_0_0_1px_var(--color-divider),var(--shadow-bubble)]",
        selected &&
          "border-primary bg-[image:linear-gradient(var(--color-tint-selected),var(--color-tint-selected))] hover:border-primary active:border-primary",
        className,
      ),
    },
  });
}

/** Icon + title row. Shows a trailing "open" arrow when the parent card is interactive. */
function CardHeader({
  className,
  children,
  icon = FileText,
  ...props
}: React.ComponentProps<"span"> & { icon?: PhosphorIcon }) {
  return (
    <span data-slot="card-header" className={cn("flex items-center gap-2", className)} {...props}>
      <Icon icon={icon} size="m" />
      {children}
      <Icon
        icon={ArrowSquareOut}
        size="s"
        className="ms-auto hidden group-data-interactive/card:block"
      />
    </span>
  );
}

function CardTitle({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span data-slot="card-title" className={cn("text-small font-semibold", className)} {...props} />
  );
}

function CardExcerpt({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="card-excerpt"
      className={cn("block text-small text-muted-foreground", className)}
      {...props}
    />
  );
}

export { Card, CardHeader, CardTitle, CardExcerpt };
export type { CardProps };
