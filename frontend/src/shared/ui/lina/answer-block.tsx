import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { SourceList } from "./source-list";
import { formatIsoDate, type Source } from "./source-types";
import { TypingIndicator } from "@/shared/ui/typing-indicator";

type AnswerStatus = "answered" | "sources-kept" | "escalated" | "draft" | "incomplete" | "pending";

type AnswerBlockProps = Omit<React.ComponentProps<"article">, "children"> & {
  status?: AnswerStatus;
  /** The answer prose (comes from the backend; not built in). Line breaks are preserved. */
  text?: string;
  sources?: Source[];
  /** Time label under the bubble, e.g. "Hoje, 14:32". */
  time?: string;
  /** ISO date (`yyyy-mm-dd`) the answer was computed for; adds "respondida para dd/mm/aaaa" to the header. */
  answeredFor?: string;
  /** Staff-only trace id; adds a "trace …" meta line to the header. */
  traceId?: string;
  /** Replaces "A resposta foi interrompida." in the `incomplete` state (e.g. a server error message). */
  incompleteMessage?: string;
  /** Current backend progress while no answer text has arrived. */
  pendingMessage?: string;
  /** Called by "Tentar de novo" in the `incomplete` state. */
  onRetry?: () => void;
  /** `id` of the source whose panel is open. */
  selectedSourceId?: string;
  onSelectSource?: (id: string) => void;
  /** `id` of the SourcePanel, forwarded to the source items as `aria-controls`. */
  sourcePanelId?: string;
  sourceIdPrefix?: string;
};

const bubbleClasses =
  "rounded-bubble rounded-tl-none border border-glass-stroke bg-bubble-assistant px-4.5 py-3 shadow-bubble";

/**
 * Lina answer bubble (max 704px, top-left corner square). `status` picks the variant:
 * `answered`, `sources-kept`, `escalated` (all render `text` + optional `sources`), `draft`
 * (streaming: live region plus typing dots after the text), `incomplete` ("A resposta foi
 * interrompida." + retry) and `pending` ("Lina" header and the preparing line, no text yet). Only the fixed UI strings
 * are built in; the prose is always a prop.
 */
function AnswerBlock({
  className,
  status = "answered",
  text,
  sources = [],
  time,
  answeredFor,
  traceId,
  incompleteMessage,
  pendingMessage,
  onRetry,
  selectedSourceId,
  onSelectSource,
  sourcePanelId,
  sourceIdPrefix,
  ...props
}: AnswerBlockProps) {
  if (status === "pending") {
    return (
      <article
        data-slot="answer-block"
        data-status="pending"
        className={cn("flex w-full max-w-(--width-reading) flex-col items-start gap-1", className)}
        {...props}
      >
        <div className={cn(bubbleClasses, "flex flex-col gap-1")}>
          <p className="text-small font-bold">Lina</p>
          <div className="flex items-center gap-2">
            <span role="status" className="text-small text-muted-foreground italic">
              {pendingMessage ?? "Lina está pensando"}
            </span>
            <TypingIndicator announce={false} className="pl-1.5" />
          </div>
        </div>
      </article>
    );
  }

  const draft = status === "draft";
  return (
    <article
      data-slot="answer-block"
      data-status={status}
      aria-label="Resposta da Lina"
      className={cn("flex w-full max-w-(--width-reading) flex-col items-start gap-1", className)}
      {...props}
    >
      <div
        className={cn(bubbleClasses, "flex max-w-full flex-col gap-3")}
        {...(draft ? { "aria-live": "polite", "aria-busy": true } : {})}
      >
        <p className="flex flex-wrap items-baseline gap-x-1 text-small">
          <span className="font-bold">Lina</span>
          {answeredFor ? (
            <span className="text-muted-foreground">
              · respondida para {formatIsoDate(answeredFor)}
            </span>
          ) : null}
          {traceId ? <span className="text-muted-foreground">· trace {traceId}</span> : null}
        </p>
        {text || draft ? (
          <p className="text-body whitespace-pre-wrap wrap-anywhere">{text}</p>
        ) : null}
        {status === "incomplete" ? (
          <p className="flex flex-wrap items-center gap-1 text-small text-muted-foreground">
            {incompleteMessage ?? "A resposta foi interrompida."}
            <Button variant="text" size="s" onClick={onRetry}>
              Tentar de novo
            </Button>
          </p>
        ) : null}
        <SourceList
          sources={sources}
          selectedId={selectedSourceId}
          onSelect={onSelectSource}
          controlsId={sourcePanelId}
          idPrefix={sourceIdPrefix}
        />
      </div>
      {time ? (
        <p data-slot="answer-block-time" className="text-caption text-muted-foreground">
          {time}
        </p>
      ) : null}
    </article>
  );
}

export { AnswerBlock };
export type { AnswerBlockProps, AnswerStatus };
