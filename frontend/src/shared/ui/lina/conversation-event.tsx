import { UserSwitch } from "@phosphor-icons/react";
import { cn } from "@/shared/lib/utils";
import { Icon } from "@/shared/ui/icon";

type ConversationEventProps = Omit<React.ComponentProps<"div">, "children"> & {
  type?: "escalated";
  /** Ticket identifier, e.g. `ESC-2026-0142` (rendered as `Ticket #ESC-2026-0142`). */
  ticketId: string;
};

/** Centered timeline marker shown when a question was handed to a person. `role="status"`. */
function ConversationEvent({
  className,
  type = "escalated",
  ticketId,
  ...props
}: ConversationEventProps) {
  return (
    <div
      data-slot="conversation-event"
      data-type={type}
      role="status"
      className={cn(
        "mx-auto flex w-full max-w-(--width-reading) flex-col items-center gap-2",
        className,
      )}
      {...props}
    >
      <div className="flex items-center gap-3 rounded-full border border-glass-stroke bg-bubble-assistant py-2 pr-4 pl-2 shadow-bubble">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-event-icon-bg text-event-icon">
          <Icon icon={UserSwitch} size="s" />
        </span>
        <span className="text-small font-bold">Encaminhado para a equipe</span>
        <span className="text-small text-muted-foreground">Ticket #{ticketId}</span>
      </div>
      <p className="text-caption text-muted-foreground">
        Uma pessoa vai responder pelo canal digital.
      </p>
    </div>
  );
}

export { ConversationEvent };
export type { ConversationEventProps };
