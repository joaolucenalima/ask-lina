import { cn } from "@/shared/lib/utils";
import { axisTicks, formatDuration, type StepKind, type Timeline } from "../../model/traces";

const barColor: Record<StepKind, string> = {
  model: "bg-(--palette-teal-500)",
  tool: "bg-(--palette-lilac-500)",
  guard: "bg-(--palette-neutral-500)",
  error: "bg-(--palette-error-600)",
};

const legend: { kind: StepKind; label: string }[] = [
  { kind: "model", label: "Modelo" },
  { kind: "tool", label: "Ferramenta" },
  { kind: "guard", label: "Verificação" },
  { kind: "error", label: "Erro" },
];

/** Bars never get thinner than this, so a 3 ms guard is still visible. */
const MIN_BAR_PERCENT = 0.8;

type TraceTimelineProps = {
  timeline: Timeline;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
};

/** One selectable row per step, with a bar on a shared time axis. */
function TraceTimeline({ timeline, selectedId, onSelect }: TraceTimelineProps) {
  const { steps } = timeline;
  const span = Math.max(
    1,
    timeline.totalMs,
    ...steps.map((step) => step.startMs + step.durationMs),
  );
  const ticks = axisTicks(span).filter((tick) => tick * 1000 <= span * 1.001);
  const hasError = steps.some((step) => step.kind === "error");
  const percent = (ms: number) => `${(ms / span) * 100}%`;

  return (
    <section aria-labelledby="trace-timeline-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3
          id="trace-timeline-title"
          className="text-caption font-bold tracking-[0.6px] text-muted-foreground uppercase"
        >
          Linha do tempo · {formatDuration(timeline.totalMs)}
        </h3>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted-foreground">
          {legend
            .filter((item) => item.kind !== "error" || hasError)
            .map((item) => (
              <li key={item.kind} className="flex items-center gap-1.5">
                <span aria-hidden className={cn("size-2.5 rounded-small", barColor[item.kind])} />
                {item.label}
              </li>
            ))}
        </ul>
      </div>

      <div className="hidden grid-cols-[13rem_1fr_4.5rem] gap-3 px-2 md:grid" aria-hidden>
        <span />
        <div className="relative h-4 text-caption text-muted-foreground">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute -translate-x-1/2 first:translate-x-0"
              style={{ left: percent(tick * 1000) }}
            >
              {tick} s
            </span>
          ))}
        </div>
        <span />
      </div>

      <ul className="flex flex-col gap-0.5">
        {steps.map((step) => {
          const selected = step.id === selectedId;
          return (
            <li key={step.id}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(step.id)}
                className={cn(
                  "focus-ring grid w-full cursor-pointer grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-medium px-2 py-2 text-start transition-colors duration-(--duration-quick) ease-standard hover:bg-tint-hover md:grid-cols-[13rem_1fr_4.5rem]",
                  selected && "bg-nav-selected-bg hover:bg-nav-selected-bg",
                )}
              >
                <span className="min-w-0 md:row-span-1">
                  <span className={cn("block text-small", selected && "font-semibold")}>
                    {step.title}
                  </span>
                  <span className="hidden truncate text-caption text-muted-foreground md:block">
                    {step.subtitle}
                  </span>
                </span>
                <span
                  className={cn(
                    "col-start-2 row-start-1 text-end text-caption tabular-nums md:order-3 md:col-start-3 md:text-small",
                    selected && "font-semibold",
                  )}
                >
                  {formatDuration(step.durationMs)}
                </span>
                <span
                  aria-hidden
                  className="relative col-span-2 h-4 md:order-2 md:col-span-1 md:col-start-2 md:row-start-1"
                >
                  <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-fill-2" />
                  <span
                    className={cn(
                      "absolute top-1/2 h-2 -translate-y-1/2 rounded-small",
                      barColor[step.kind],
                    )}
                    style={{
                      left: percent(step.startMs),
                      width: `max(${MIN_BAR_PERCENT}%, ${percent(step.durationMs)})`,
                    }}
                  />
                </span>
                <span className="col-span-2 truncate text-caption text-muted-foreground md:hidden">
                  {step.subtitle}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export { TraceTimeline };
