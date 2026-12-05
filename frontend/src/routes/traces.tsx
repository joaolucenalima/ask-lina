import { Link, createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { z } from "zod";

import { AppShell } from "@/app/layouts/app-shell";
import { useHistory } from "@/modules/chat/model/history-provider";
import {
  TraceDialog,
  TracesError,
  TracesHeader,
  TracesSkeleton,
  TracesTable,
  getTraces,
  type TraceFilters,
  type TracePeriod,
} from "@/modules/traces";
import { getTodayIsoDate } from "@/shared/lib/date";

const searchSchema = z.object({
  date: z.iso.date().optional().catch(undefined),
  q: z.string().max(200).optional().catch(undefined),
  action: z.enum(["answer", "abstain_and_escalate", "keep_sources"]).optional().catch(undefined),
  session: z.string().max(64).optional().catch(undefined),
  origin: z.enum(["chat", "api", "cli", "eval"]).optional().catch(undefined),
  period: z.enum(["7", "30", "all"]).optional().catch(undefined),
  offset: z.coerce.number().int().min(0).optional().catch(undefined),
  /** Trace whose detail modal is open. */
  trace: z
    .string()
    .regex(/^[0-9a-f]{12}$/)
    .optional()
    .catch(undefined),
});

const DEFAULT_PERIOD: TracePeriod = "7";

/** Start of the period's first day in the user's own time zone, as an ISO instant (today
 * counts as day 1), so the server filters by the user's days, not by UTC days. */
function sinceFor(period: TracePeriod): string | undefined {
  if (period === "all") return undefined;
  const day = new Date();
  day.setDate(day.getDate() - (Number(period) - 1));
  day.setHours(0, 0, 0, 0);
  return day.toISOString();
}

export const Route = createFileRoute("/traces")({
  validateSearch: (search) => searchSchema.parse(search),
  loaderDeps: ({ search }) => ({
    q: search.q,
    action: search.action,
    origin: search.origin,
    session: search.session,
    period: search.period ?? DEFAULT_PERIOD,
    offset: search.offset ?? 0,
  }),
  loader: ({ deps, abortController }) =>
    getTraces(
      {
        offset: deps.offset,
        action: deps.action,
        origin: deps.origin,
        sessionId: deps.session,
        q: deps.q,
        since: sinceFor(deps.period),
      },
      abortController.signal,
    ),
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: TracesPending,
  errorComponent: TracesFailed,
  component: TracesPage,
});

function useReferenceDate() {
  const { date } = Route.useSearch();
  return date ?? getTodayIsoDate();
}

function TracesPage() {
  const referenceDate = useReferenceDate();
  const { trace } = Route.useSearch();
  const deps = Route.useLoaderDeps();
  const page = Route.useLoaderData();
  const navigate = useNavigate({ from: Route.fullPath });
  const history = useHistory();
  const filters: TraceFilters = {
    q: deps.q ?? "",
    action: deps.action,
    origin: deps.origin,
    sessionId: deps.session,
    period: deps.period,
  };

  return (
    <AppShell section="traces" referenceDate={referenceDate}>
      <TracesHeader subtitle="Todas as perguntas das suas conversas · guardadas por 30 dias" />
      <TracesTable
        page={page}
        filters={filters}
        sessions={history.sessions.map(({ session_id, title }) => ({ id: session_id, title }))}
        renderTraceLink={(row) => (
          <Link
            to="/traces"
            search={(prev) => ({ ...prev, trace: row.traceId })}
            aria-label={`Abrir o trace ${row.traceId}`}
          />
        )}
        onFiltersChange={(next) =>
          void navigate({
            search: (prev) => ({
              ...prev,
              q: next.q === undefined ? prev.q : next.q || undefined,
              action: "action" in next ? next.action : prev.action,
              origin: "origin" in next ? next.origin : prev.origin,
              session: "sessionId" in next ? next.sessionId : prev.session,
              period: next.period === undefined ? prev.period : next.period,
              offset: undefined,
            }),
          })
        }
        onClearFilters={() =>
          void navigate({
            search: (prev) => ({
              date: prev.date,
              q: undefined,
              action: undefined,
              origin: undefined,
              session: undefined,
              period: undefined,
              offset: undefined,
            }),
          })
        }
        onOffsetChange={(offset) =>
          void navigate({ search: (prev) => ({ ...prev, offset: offset || undefined }) })
        }
      />
      <TraceDialog
        traceId={trace}
        onClose={() => void navigate({ search: (prev) => ({ ...prev, trace: undefined }) })}
      />
    </AppShell>
  );
}

function TracesPending() {
  return (
    <AppShell section="traces" referenceDate={useReferenceDate()}>
      <TracesSkeleton />
    </AppShell>
  );
}

function TracesFailed({ reset }: { reset: () => void }) {
  const router = useRouter();

  return (
    <AppShell section="traces" referenceDate={useReferenceDate()}>
      <TracesError
        onRetry={() => {
          reset();
          void router.invalidate();
        }}
      />
    </AppShell>
  );
}
