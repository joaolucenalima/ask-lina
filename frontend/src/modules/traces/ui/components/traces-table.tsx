import { CaretDown, MagnifyingGlass } from "@phosphor-icons/react";
import * as React from "react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Icon } from "@/shared/ui/icon";
import { StatusPill } from "@/shared/ui/status-pill";
import { OutcomeIcon } from "./outcome-icon";
import {
  formatDuration,
  formatTokens,
  formatWhen,
  originLabels,
  outcomeOf,
  type TraceAction,
  type TraceOrigin,
  type TracePage,
  type TraceRow,
} from "../../model/traces";
import { TracesEmpty } from "./trace-states";

type TracePeriod = "7" | "30" | "all";

type TraceFilters = {
  q: string;
  action: TraceAction | undefined;
  origin: TraceOrigin | undefined;
  sessionId: string | undefined;
  period: TracePeriod;
};

type SessionOption = { id: string; title: string };

const actionOptions: { value: TraceAction | ""; label: string }[] = [
  { value: "", label: "Desfecho: todos" },
  { value: "answer", label: "Respondido" },
  { value: "abstain_and_escalate", label: "Encaminhado ou erro" },
  { value: "keep_sources", label: "Fontes mantidas" },
];

const periodOptions: { value: TracePeriod; label: string }[] = [
  { value: "7", label: "Últimos 7 dias" },
  { value: "30", label: "Últimos 30 dias" },
  { value: "all", label: "Todo o período" },
];

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="relative inline-flex">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="focus-ring h-control-m max-w-full cursor-pointer appearance-none rounded-medium border border-border bg-surface ps-4 pe-10 text-small text-foreground transition-colors duration-(--duration-quick) ease-standard hover:border-border-hover"
      >
        {children}
      </select>
      <Icon
        icon={CaretDown}
        size="s"
        className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-foreground"
      />
    </label>
  );
}

type TraceFilterBarProps = {
  filters: TraceFilters;
  /** The server also lists traces with no owner: offer the origin filter. */
  showOrigin: boolean;
  sessions: SessionOption[];
  onChange: (next: Partial<TraceFilters>) => void;
};

function TraceFilterBar({ filters, showOrigin, sessions, onChange }: TraceFilterBarProps) {
  // The text field keeps its own draft; the URL only follows after a pause in typing.
  const [draft, setDraft] = React.useState(filters.q);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div role="search" className="mb-5 flex flex-wrap gap-2">
      <label className="relative flex w-full md:w-80">
        <span className="sr-only">Filtrar por pergunta ou trace ID</span>
        <Icon
          icon={MagnifyingGlass}
          size="s"
          className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <input
          type="search"
          value={draft}
          placeholder="Filtrar por pergunta ou trace ID"
          onChange={(event) => {
            const value = event.target.value;
            setDraft(value);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => onChange({ q: value.trim() }), 350);
          }}
          className="focus-ring h-control-m w-full rounded-medium border border-border bg-surface ps-10 pe-4 text-small text-foreground transition-colors duration-(--duration-quick) ease-standard placeholder:text-placeholder hover:border-border-hover"
        />
      </label>
      <FilterSelect
        label="Desfecho"
        value={filters.action ?? ""}
        onChange={(value) => onChange({ action: (value || undefined) as TraceAction | undefined })}
      >
        {actionOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </FilterSelect>
      {showOrigin ? (
        <FilterSelect
          label="Origem"
          value={filters.origin ?? ""}
          onChange={(value) =>
            onChange({ origin: (value || undefined) as TraceOrigin | undefined })
          }
        >
          <option value="">Origem: todas</option>
          {(["chat", "cli", "eval"] as const).map((origin) => (
            <option key={origin} value={origin}>
              {originLabels[origin]}
            </option>
          ))}
        </FilterSelect>
      ) : null}
      <FilterSelect
        label="Conversa"
        value={filters.sessionId ?? ""}
        onChange={(value) => onChange({ sessionId: value || undefined })}
      >
        <option value="">Conversa: todas</option>
        {sessions.map((session) => (
          <option key={session.id} value={session.id}>
            {session.title}
          </option>
        ))}
      </FilterSelect>
      <FilterSelect
        label="Período"
        value={filters.period}
        onChange={(value) => onChange({ period: value as TracePeriod })}
      >
        {periodOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </FilterSelect>
    </div>
  );
}

const headCell = "px-3 py-3 text-caption font-semibold text-muted-foreground";
const bodyCell = "px-3 py-3 align-middle";

function TraceRowView({
  row,
  now,
  traceLink,
}: {
  row: TraceRow;
  now: Date;
  traceLink: React.ReactElement;
}) {
  const outcome = outcomeOf(row.action, row.escalationCategory);
  const link = traceLink as React.ReactElement<{ className?: string; children?: React.ReactNode }>;
  return (
    <tr className="border-t border-divider hover:bg-tint-hover">
      <td className={bodyCell}>
        {React.cloneElement(
          link,
          {
            className: cn(
              "focus-ring rounded-small font-mono text-small font-semibold underline underline-offset-2",
              link.props.className,
            ),
          },
          row.traceId,
        )}
      </td>
      <td className={cn(bodyCell, "max-w-80 text-small")}>
        <span className="line-clamp-2">{row.question}</span>
        {row.origin === "chat" ? null : (
          <span className="mt-0.5 block text-caption text-muted-foreground">
            {originLabels[row.origin]} · {row.sessionTitle || "—"}
          </span>
        )}
      </td>
      <td className={bodyCell}>
        <StatusPill tone={outcome.tone} icon={OutcomeIcon[outcome.id]}>
          {outcome.label}
        </StatusPill>
      </td>
      <td className={cn(bodyCell, "text-end text-small whitespace-nowrap tabular-nums")}>
        {formatDuration(row.latencyMs)}
      </td>
      <td className={cn(bodyCell, "text-end text-small whitespace-nowrap tabular-nums")}>
        {formatTokens(row.tokensTotal)}
      </td>
      <td className={cn(bodyCell, "text-small whitespace-nowrap text-muted-foreground")}>
        <time dateTime={row.createdAt.toISOString()}>{formatWhen(row.createdAt, now)}</time>
      </td>
    </tr>
  );
}

type TracesTableProps = {
  page: TracePage;
  filters: TraceFilters;
  sessions: SessionOption[];
  /** The element each ID renders as (a router link that opens the modal). */
  renderTraceLink: (row: TraceRow) => React.ReactElement;
  onFiltersChange: (next: Partial<TraceFilters>) => void;
  onClearFilters: () => void;
  onOffsetChange: (offset: number) => void;
};

/** Filters, table and pagination of the caller's traces. */
function TracesTable({
  page,
  filters,
  sessions,
  renderTraceLink,
  onFiltersChange,
  onClearFilters,
  onOffsetChange,
}: TracesTableProps) {
  const now = React.useMemo(() => new Date(), []);
  // Remounts the search box (which keeps its own draft) when the filters are cleared.
  const [clearCount, setClearCount] = React.useState(0);
  const filtered = Boolean(
    filters.q || filters.action || filters.sessionId || filters.period !== "7",
  );
  const first = page.rows.length ? page.offset + 1 : 0;
  const last = page.offset + page.rows.length;

  return (
    <div className="w-full">
      <TraceFilterBar
        key={clearCount}
        filters={filters}
        showOrigin={page.localTraces || Boolean(filters.origin)}
        sessions={sessions}
        onChange={onFiltersChange}
      />
      <div className="overflow-hidden rounded-medium border border-glass-stroke bg-surface p-4">
        {page.rows.length ? (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabela de traces">
            <table className="w-full min-w-176 border-collapse text-start">
              <thead>
                <tr>
                  <th scope="col" className={cn(headCell, "text-start")}>
                    Trace ID
                  </th>
                  <th scope="col" className={cn(headCell, "text-start")}>
                    Pergunta
                  </th>
                  <th scope="col" className={cn(headCell, "text-start")}>
                    Desfecho
                  </th>
                  <th scope="col" className={cn(headCell, "text-end")}>
                    Duração
                  </th>
                  <th scope="col" className={cn(headCell, "text-end")}>
                    Tokens
                  </th>
                  <th scope="col" className={cn(headCell, "text-start")}>
                    Quando
                  </th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((row) => (
                  <TraceRowView
                    key={row.traceId}
                    row={row}
                    now={now}
                    traceLink={renderTraceLink(row)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <TracesEmpty
            filtered={filtered}
            onClear={() => {
              setClearCount((count) => count + 1);
              onClearFilters();
            }}
          />
        )}
      </div>
      <nav
        aria-label="Paginação"
        className="mt-4 flex flex-wrap items-center justify-between gap-3"
      >
        <p className="text-small text-muted-foreground" aria-live="polite">
          {page.rows.length
            ? `Mostrando ${first}–${last} de ${page.total} ${page.total === 1 ? "trace" : "traces"}`
            : "Nenhum trace para mostrar"}
        </p>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="s"
            disabled={page.offset === 0}
            onClick={() => onOffsetChange(Math.max(0, page.offset - page.limit))}
          >
            Anterior
          </Button>
          <Button
            variant="secondary"
            size="s"
            disabled={last >= page.total}
            onClick={() => onOffsetChange(page.offset + page.limit)}
          >
            Próxima
          </Button>
        </div>
      </nav>
    </div>
  );
}

export { TracesTable };
export type { SessionOption, TraceFilters, TracePeriod, TracesTableProps };
