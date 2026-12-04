import { WarningCircle } from "@phosphor-icons/react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Icon } from "@/shared/ui/icon";

type QuestionBubbleProps = Omit<React.ComponentProps<"div">, "children"> & {
  /** The user's question. Line breaks are preserved. */
  children: React.ReactNode;
  /** Time label shown under the bubble, e.g. "Hoje, 14:31". */
  time?: string;
  /** `not-sent` replaces the time with an error line and a retry button. */
  status?: "sent" | "not-sent";
  onRetry?: () => void;
};

/** User message: right-aligned bubble (max 560px, top-right corner square) with a time or "Não enviada" line below. */
function QuestionBubble({
  className,
  children,
  time,
  status = "sent",
  onRetry,
  ...props
}: QuestionBubbleProps) {
  return (
    <div
      data-slot="question-bubble"
      data-status={status}
      className={cn("flex w-full flex-col items-end gap-1", className)}
      {...props}
    >
      <p className="max-w-(--bubble-max-width) rounded-bubble rounded-tr-none bg-bubble-user px-4.5 py-3 text-body whitespace-pre-wrap text-on-bubble-user shadow-bubble [overflow-wrap:anywhere]">
        {children}
      </p>
      {status === "not-sent" ? (
        <div data-slot="question-bubble-status" className="flex items-center gap-1 text-caption">
          <span role="status" className="flex items-center gap-1 text-error">
            <Icon icon={WarningCircle} size="s" />
            Não enviada ·
          </span>
          <Button variant="text" size="s" className="underline" onClick={onRetry}>
            Tentar de novo
          </Button>
        </div>
      ) : time ? (
        <p data-slot="question-bubble-time" className="text-caption text-muted-foreground">
          {time}
        </p>
      ) : null}
    </div>
  );
}

export { QuestionBubble };
export type { QuestionBubbleProps };
