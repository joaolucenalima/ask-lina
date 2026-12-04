import {
  CalendarDots,
  CheckCircle,
  ClockCounterClockwise,
  Headset,
  Quotes,
  WarningCircle,
} from "@phosphor-icons/react";
import * as React from "react";
import { cn } from "@/shared/lib/utils";
import { Icon } from "@/shared/ui/icon";
import { StatusPill } from "@/shared/ui/status-pill";
import type { TraceEventDto } from "../../api/schemas";
import { formatDuration, type TimelineStep } from "../../model/traces";

const str = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
const num = (value: unknown): number | undefined => (typeof value === "number" ? value : undefined);
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];

const statusLabels = {
  effective: { label: "Vigente", tone: "success", icon: CheckCircle },
  superseded: { label: "Substituído", tone: "neutral", icon: ClockCounterClockwise },
  future: { label: "Futuro", tone: "info", icon: CalendarDots },
} as const;

/** `regulamento@2.0#5.2` -> "regulamento 2.0 · item 5.2". */
function describeChunk(chunkId: string): string {
  const match = /^([^@]+)@([^#]+)#(.+)$/.exec(chunkId);
  return match ? `${match[1]} ${match[2]} · item ${match[3]}` : chunkId;
}

function Facts({ rows }: { rows: [label: string, value: React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-divider text-small">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="grid grid-cols-[7.5rem_1fr] gap-3 py-2.5 md:grid-cols-[10rem_1fr]"
        >
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const scoreFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

function PassagesTable({ data, cited }: { data: Record<string, unknown>; cited: Set<string> }) {
  const passages = (Array.isArray(data.passages) ? data.passages : []) as Record<string, unknown>[];
  if (!passages.length)
    return <p className="text-small text-muted-foreground">Nenhum trecho devolvido.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-96 border-collapse text-small">
        <thead>
          <tr className="text-caption text-muted-foreground">
            <th scope="col" className="py-2 pe-2 text-start font-semibold">
              #
            </th>
            <th scope="col" className="py-2 pe-2 text-start font-semibold">
              Trecho
            </th>
            <th scope="col" className="py-2 pe-2 text-start font-semibold">
              Situação
            </th>
            <th scope="col" className="py-2 text-end font-semibold">
              Score
            </th>
          </tr>
        </thead>
        <tbody>
          {passages.map((passage) => {
            const chunkId = str(passage.chunk_id) ?? "?";
            const status = statusLabels[str(passage.status) as keyof typeof statusLabels];
            const score = num(passage.score);
            return (
              <tr key={`${passage.rank}-${chunkId}`} className="border-t border-divider">
                <td className="py-2 pe-2 tabular-nums">{String(passage.rank ?? "")}</td>
                <td className="py-2 pe-2 font-semibold">{describeChunk(chunkId)}</td>
                <td className="py-2 pe-2">
                  <span className="flex flex-wrap gap-1">
                    {status ? (
                      <StatusPill tone={status.tone} icon={status.icon}>
                        {status.label}
                      </StatusPill>
                    ) : null}
                    {cited.has(chunkId) ? (
                      <StatusPill tone="info" icon={Quotes}>
                        Citado
                      </StatusPill>
                    ) : null}
                  </span>
                </td>
                <td className="py-2 text-end tabular-nums">
                  {score === undefined ? "—" : scoreFormat.format(score)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const problemGroups: [key: string, label: string][] = [
  ["blocking_problems", "Problema que bloqueia"],
  ["promise_problems", "Promessa sem apoio"],
  ["number_problems", "Número sem origem"],
  ["dropped_citations", "Citação descartada"],
];

function GuardProblems({ data }: { data: Record<string, unknown> }) {
  const items = problemGroups.flatMap(([key, label]) =>
    strings(data[key]).map((text) => ({ label, text })),
  );
  if (!items.length)
    return <p className="text-small text-muted-foreground">Nenhum problema apontado.</p>;
  return (
    <ul className="divide-y divide-divider">
      {items.map((item, index) => (
        <li key={index} className="flex gap-2 py-2.5">
          <Icon icon={WarningCircle} size="s" className="mt-1 text-error" />
          <div className="min-w-0">
            <p className="text-small font-semibold text-error">{item.label}</p>
            <p className="text-small break-words">{item.text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

type TraceStepPanelProps = {
  step: TimelineStep;
  /** `answer.final`, for the citations and the ticket. */
  final: TraceEventDto | undefined;
};

function TraceStepPanel({ step, final }: TraceStepPanelProps) {
  const { data } = step.event;
  const cited = new Set(strings(final?.data.citations));
  const ticket = str(final?.data.ticket_id);
  const converted = step.event.event === "output.guard" && data.verdict === "converted";
  const headingId = `step-${step.id}-title`;
  let sub: React.ReactNode = null;
  let body: React.ReactNode;

  switch (step.event.event) {
    case "tool.call": {
      const input = (data.input ?? {}) as Record<string, unknown>;
      const query = str(input.query);
      sub = [
        query ? `Consulta “${query}”` : undefined,
        step.technicalName === "search_passages"
          ? input.include_history === true
            ? "com histórico"
            : "sem histórico"
          : undefined,
        formatDuration(step.durationMs),
      ]
        .filter(Boolean)
        .join(" · ");
      body = data.is_error ? (
        <p className="text-small text-error">{str(data.error) ?? "A ferramenta falhou."}</p>
      ) : Array.isArray(data.passages) && data.passages.length ? (
        <PassagesTable data={data} cited={cited} />
      ) : data.result !== undefined && data.result !== null ? (
        <Facts rows={[["Resultado", String(data.result)]]} />
      ) : (
        <p className="text-small text-muted-foreground">Nenhum trecho devolvido.</p>
      );
      break;
    }
    case "output.guard": {
      sub = converted
        ? `A resposta do modelo foi reprovada e virou encaminhamento · ${formatDuration(step.durationMs)}`
        : `${step.subtitle} · ${formatDuration(step.durationMs)}`;
      body = (
        <>
          <GuardProblems data={data} />
          {ticket ? (
            <p className="mt-3 flex items-center gap-2 rounded-medium border border-warning-border bg-warning-bg p-3 text-small font-semibold text-warning">
              <Icon icon={Headset} size="m" />
              Ticket {ticket} aberto
              {str(final?.data.escalation_category)
                ? ` · categoria ${str(final?.data.escalation_category)}`
                : ""}
            </p>
          ) : null}
        </>
      );
      break;
    }
    case "model.error": {
      sub = data.retry
        ? "O erro chegou no meio da resposta. A Lina tentou de novo uma vez, com o mesmo histórico."
        : "A chamada ao modelo falhou.";
      const status = num(data.status_code);
      body = (
        <Facts
          rows={[
            [
              "Tipo",
              `${str(data.error_type) ?? str(data.kind) ?? "—"} · ${data.transient ? "temporário" : "permanente"}`,
            ],
            [
              "Status",
              status === undefined
                ? "—"
                : data.mid_stream
                  ? `${status} · erro dentro do stream`
                  : String(status),
            ],
            ["Request ID", str(data.request_id) ?? "—"],
            ["Nova tentativa", data.retry ? "sim" : "não"],
          ]}
        />
      );
      break;
    }
    case "model.call": {
      const usage = (data.usage ?? {}) as Record<string, unknown>;
      sub = formatDuration(step.durationMs);
      body = (
        <Facts
          rows={[
            ["Parada", str(data.stop_reason) ?? "—"],
            ["Modelo", [str(data.model), str(data.effort)].filter(Boolean).join(" · ") || "—"],
            [
              "Tokens",
              `${num(usage.input_tokens) ?? 0} entrada · ${num(usage.output_tokens) ?? 0} saída · ${num(usage.cache_read_input_tokens) ?? 0} do cache`,
            ],
            ["Request ID", str(data.request_id) ?? "—"],
          ]}
        />
      );
      break;
    }
    default: {
      sub = formatDuration(step.durationMs);
      const rows = Object.entries(data)
        .filter(([, value]) => ["string", "number", "boolean"].includes(typeof value))
        .map(([key, value]): [string, string] => [key, String(value)]);
      const lists = Object.entries(data)
        .filter(
          ([, value]) =>
            Array.isArray(value) && value.length && value.every((v) => typeof v === "string"),
        )
        .map(([key, value]): [string, string] => [key, (value as string[]).join(", ")]);
      body = [...rows, ...lists].length ? (
        <Facts rows={[...rows, ...lists]} />
      ) : (
        <p className="text-small text-muted-foreground">Sem detalhes para esta etapa.</p>
      );
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "rounded-medium border border-glass-stroke bg-fill-1 p-4",
        step.kind === "error" && "border-error-border bg-error-bg",
      )}
    >
      <h3 id={headingId} className="text-small font-semibold">
        {step.title} · <span className="font-mono">{step.technicalName}</span>
      </h3>
      {sub ? <p className="mt-0.5 mb-3 text-caption text-muted-foreground">{sub}</p> : null}
      {body}
    </section>
  );
}

export { TraceStepPanel };
