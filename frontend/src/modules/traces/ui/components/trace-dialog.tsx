import { Check, Copy, X } from "@phosphor-icons/react";
import * as React from "react";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Icon } from "@/shared/ui/icon";
import { cn } from "@/shared/lib/utils";
import type { TraceDetailDto } from "../../api/schemas";
import { forgetTrace, loadTrace } from "../../model/trace-detail";
import {
  buildTimeline,
  cachePercent,
  formatDateTime,
  formatDuration,
  formatIsoDate,
  formatTokens,
  outcomeOf,
  summarize,
  type Timeline,
} from "../../model/traces";
import { OutcomeIcon } from "./outcome-icon";
import { TraceStepPanel } from "./trace-step-panel";
import { TraceDetailError, TraceDetailNotFound, TraceDetailSkeleton } from "./trace-states";
import { TraceTimeline } from "./trace-timeline";

/** The step worth looking at first: a failure, a guard conversion, or else the first tool. */
function defaultStepId(timeline: Timeline): string | undefined {
  const { steps } = timeline;
  return (
    steps.find((step) => step.kind === "error")?.id ??
    steps.find(
      (step) => step.event.event === "output.guard" && step.event.data.verdict === "converted",
    )?.id ??
    steps.find((step) => step.kind === "tool")?.id ??
    steps[0]?.id
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <>
      <Button
        variant="icon"
        size="s"
        aria-label="Copiar trace ID"
        onClick={() => {
          void navigator.clipboard?.writeText(text).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          });
        }}
        className="size-7 min-w-0"
      >
        <Icon icon={copied ? Check : Copy} size="s" />
      </Button>
      <span role="status" className="sr-only">
        {copied ? "Trace ID copiado" : ""}
      </span>
    </>
  );
}

function Indicator({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-1 rounded-medium bg-fill-1 p-3", className)}>
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd className="text-small font-semibold">{children}</dd>
    </div>
  );
}

function TraceDetail({ trace }: { trace: TraceDetailDto }) {
  const summary = React.useMemo(() => summarize(trace.events), [trace.events]);
  const timeline = React.useMemo(() => buildTimeline(trace.events), [trace.events]);
  const final = trace.events.find((event) => event.event === "answer.final");
  const [chosen, setChosen] = React.useState<string>();
  const selectedId = chosen ?? defaultStepId(timeline);
  const step = timeline.steps.find((candidate) => candidate.id === selectedId);
  const outcome = summary.action ? outcomeOf(summary.action, summary.category) : undefined;
  const cache = cachePercent(summary.tokensTotal ?? null, summary.tokensCached ?? null);

  return (
    <div className="flex flex-col gap-5">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Indicator
          label="Desfecho"
          className={cn(
            outcome?.tone === "success" && "border border-success-border bg-success-bg",
            outcome?.tone === "warning" && "border border-warning-border bg-warning-bg",
            outcome?.tone === "error" && "border border-error-border bg-error-bg",
            outcome?.tone === "info" && "border border-info-border bg-info-bg",
          )}
        >
          {outcome ? (
            <span className="flex items-center gap-1.5">
              <Icon icon={OutcomeIcon[outcome.id]} size="s" />
              {outcome.label}
            </span>
          ) : (
            "—"
          )}
        </Indicator>
        <Indicator label="Duração">{formatDuration(summary.latencyMs ?? null)}</Indicator>
        <Indicator label="Tokens">
          {formatTokens(summary.tokensTotal ?? null)}
          {cache === null ? "" : ` · ${cache}% cache`}
        </Indicator>
        <Indicator label="Modelo">
          {summary.modelCalls} {summary.modelCalls === 1 ? "chamada" : "chamadas"}
        </Indicator>
      </dl>
      {timeline.steps.length ? (
        <TraceTimeline timeline={timeline} selectedId={selectedId} onSelect={setChosen} />
      ) : (
        <p className="text-small text-muted-foreground">Este trace não tem etapas registradas.</p>
      )}
      {step ? <TraceStepPanel key={step.id} step={step} final={final} /> : null}
    </div>
  );
}

function TraceDetailLoader({ traceId, onRetry }: { traceId: string; onRetry: () => void }) {
  const result = React.use(loadTrace(traceId));
  if (result.status === "not_found") return <TraceDetailNotFound />;
  if (result.status === "error") return <TraceDetailError onRetry={onRetry} />;
  return <TraceDetail trace={result.trace} />;
}

type TraceDialogProps = {
  /** Open while set. */
  traceId: string | undefined;
  onClose: () => void;
};

/** Modal with the full detail of one trace: header, indicators, timeline and step panel. */
function TraceDialog({ traceId, onClose }: TraceDialogProps) {
  // Keep the last id while the closing animation runs.
  const [lastId, setLastId] = React.useState(traceId);
  if (traceId && traceId !== lastId) setLastId(traceId);
  const shownId = traceId ?? lastId;

  return (
    <Dialog open={Boolean(traceId)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <TraceDialogBody key={shownId} traceId={shownId} />
      </DialogContent>
    </Dialog>
  );
}

function TraceDialogBody({ traceId }: { traceId: string | undefined }) {
  // Bumping `attempt` remounts the data readers, which then ask the API again.
  const [attempt, retry] = React.useReducer((count: number) => count + 1, 0);
  return (
    <>
      <div className="mb-5 flex items-start justify-between gap-3">
        <TraceHeading key={attempt} traceId={traceId} />
        <DialogClose
          render={
            <Button variant="icon" aria-label="Fechar" className="shrink-0 bg-fill-1">
              <Icon icon={X} size="m" />
            </Button>
          }
        />
      </div>
      {traceId ? (
        <React.Suspense key={attempt} fallback={<TraceDetailSkeleton />}>
          <TraceDetailLoader
            traceId={traceId}
            onRetry={() => {
              forgetTrace(traceId);
              retry();
            }}
          />
        </React.Suspense>
      ) : null}
    </>
  );
}

/** Question, trace ID (copyable), time and reference date; falls back to the ID while loading. */
function TraceHeading({ traceId }: { traceId: string | undefined }) {
  return (
    <React.Suspense fallback={<DialogTitle>Trace {traceId}</DialogTitle>}>
      {traceId ? <HeadingContent traceId={traceId} /> : null}
    </React.Suspense>
  );
}

function HeadingContent({ traceId }: { traceId: string }) {
  const result = React.use(loadTrace(traceId));
  if (result.status !== "ok") return <DialogTitle>Trace {traceId}</DialogTitle>;
  const summary = summarize(result.trace.events);
  return (
    <div className="min-w-0">
      <DialogDescription className="sr-only">Passo a passo da resposta da Lina.</DialogDescription>
      <DialogTitle className="break-words">{summary.question || `Trace ${traceId}`}</DialogTitle>
      <p className="mt-1 flex flex-wrap items-center gap-x-1 text-caption text-muted-foreground">
        <span>Trace {traceId}</span>
        {summary.startedAt ? <span>· {formatDateTime(summary.startedAt)}</span> : null}
        {summary.referenceDate ? (
          <span>· data de referência {formatIsoDate(summary.referenceDate)}</span>
        ) : null}
        <CopyButton text={traceId} />
      </p>
    </div>
  );
}

export { TraceDialog };
export type { TraceDialogProps };
