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
  /** Called by "Tentar de novo" in the `incomplete` state. */
  onRetry?: () => void;
  /** `id` of the source whose panel is open. */
  selectedSourceId?: string;
  onSelectSource?: (id: string) => void;
  /** `id` of the SourcePanel, forwarded to the source items as `aria-controls`. */
  sourcePanelId?: string;
};

const bubbleClasses =
  "rounded-bubble rounded-tl-none border border-glass-stroke bg-bubble-assistant px-4.5 py-3 shadow-bubble";

/**
 * Lina answer bubble (max 704px, top-left corner square). `status` picks the variant:
 * `answered`, `sources-kept`, `escalated` (all render `text` + optional `sources`), `draft`
 * (streaming: live region plus typing dots after the text), `incomplete` ("A resposta foi
 * interrompida." + retry) and `pending` (small bubble, no text yet). Only the fixed UI strings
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
  onRetry,
  selectedSourceId,
  onSelectSource,
  sourcePanelId,
  ...props
}: AnswerBlockProps) {
  if (status === "pending") {
    return (
      <article
        data-slot="answer-block"
        data-status="pending"
        aria-busy
        className={cn("flex w-full max-w-(--width-reading) flex-col items-start gap-1", className)}
        {...props}
      >
        <div className={cn(bubbleClasses, "flex items-center gap-1 py-1 pl-1")}>
          <TypingIndicator />
          <span className="pr-1 text-small text-muted-foreground">
            A Lina está preparando a resposta…
          </span>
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
          <p className="text-body whitespace-pre-wrap [overflow-wrap:anywhere]">
            {text}
            {draft ? <TypingIndicator className="ml-1 px-0 py-0 align-middle" /> : null}
          </p>
        ) : null}
        {status === "incomplete" ? (
          <p className="flex flex-wrap items-center gap-1 text-small text-muted-foreground">
            A resposta foi interrompida.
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
