import { CalendarBlank, SidebarSimple } from "@phosphor-icons/react";
import { cn } from "@/shared/lib/utils";
import * as React from "react";
import { Avatar } from "@/shared/ui/avatar";
import { Button } from "@/shared/ui/button";
import { formatIsoDate } from "@/shared/ui/date-field";
import { Icon } from "@/shared/ui/icon";

type ChatHeaderProps = Omit<React.ComponentProps<"header">, "children"> & {
  /** Reference date as ISO `yyyy-mm-dd`; shown as dd/mm/aaaa. */
  referenceDate: string;
  /** The conversation is scrolled under the header: it gets a surface fill and shadow. */
  scrolled?: boolean;
  /** Mobile only: opens the navigation drawer. */
  onOpenMenu?: () => void;
  /** When given, the date pill becomes a button (e.g. focuses the DateField). */
  onDateClick?: () => void;
};

const pillClasses =
  "inline-flex h-control-s shrink-0 items-center gap-2 rounded-full border border-glass-stroke bg-surface px-4 text-small text-foreground";

/**
 * Conversation header, 64px high. One responsive layout switched at the `md` breakpoint
 * (768px): below it the "Abrir menu" button shows and the subtitle and the "Respostas válidas
 * em" label hide (the label stays for screen readers); from `md` up the full header shows.
 */
function ChatHeader({
  className,
  referenceDate,
  scrolled = false,
  onOpenMenu,
  onDateClick,
  ...props
}: ChatHeaderProps) {
  const date = formatIsoDate(referenceDate) || referenceDate;
  const pillContent = (
    <>
      <Icon icon={CalendarBlank} size="s" className="text-muted-foreground" />
      <span className="sr-only md:not-sr-only md:text-muted-foreground">Respostas válidas em</span>
      <time dateTime={referenceDate} className="font-bold">
        {date}
      </time>
    </>
  );

  return (
    <header
      data-slot="chat-header"
      data-scrolled={scrolled ? "" : undefined}
      className={cn(
        "flex h-(--header-height) items-center justify-between gap-3 px-3 py-2 transition-[background-color,box-shadow] duration-(--duration-quick) ease-standard md:px-4",
        scrolled ? "bg-surface shadow-bubble" : "bg-transparent",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 items-center gap-3">
        <Button
          variant="icon"
          aria-label="Abrir menu"
          onClick={onOpenMenu}
          className="border-glass-stroke bg-surface shadow-bubble hover:bg-surface md:hidden"
        >
          <Icon icon={SidebarSimple} size="m" />
        </Button>
        <Avatar size="m" />
        <div className="flex min-w-0 flex-col">
          <span className="text-body leading-6 font-bold text-foreground">Lina</span>
          <span className="hidden truncate text-caption text-muted-foreground md:block">
            Assistente de documentos · ambiente fictício
          </span>
        </div>
      </div>
      {onDateClick ? (
        <button
          type="button"
          onClick={onDateClick}
          className={cn(
            pillClasses,
            "focus-ring cursor-pointer transition-colors duration-(--duration-quick) ease-standard hover:border-divider",
          )}
        >
          {pillContent}
        </button>
      ) : (
        <div className={pillClasses}>{pillContent}</div>
      )}
    </header>
  );
}

export { ChatHeader };
export type { ChatHeaderProps };
