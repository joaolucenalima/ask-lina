import { MagnifyingGlass } from "@phosphor-icons/react";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { RetryButton } from "@/shared/ui/retry-button";
import { Icon } from "@/shared/ui/icon";
import { Skeleton } from "@/shared/ui/skeleton";

const TITLE = "Traces";

function TracesHeader({ subtitle }: { subtitle?: React.ReactNode }) {
  return (
    <header className="mb-6">
      <h1 className="text-heading font-semibold text-foreground">{TITLE}</h1>
      <p className="mt-1 text-small text-muted-foreground">{subtitle}</p>
    </header>
  );
}

/** Same title as the loaded page, so only the content below it changes. No numbers are invented. */
function TracesSkeleton() {
  return (
    <div role="status" aria-busy="true" className="w-full">
      <header className="mb-6">
        <h1 className="text-heading font-semibold text-foreground">{TITLE}</h1>
        <span className="sr-only">Carregando traces</span>
        <Skeleton className="mt-1 h-5.5 w-80 max-w-full bg-divider" />
      </header>
      <div className="mb-5 flex flex-wrap gap-2">
        <Skeleton className="h-control-m w-full rounded-full bg-divider md:w-80" />
        <Skeleton className="h-control-m w-36 rounded-full bg-divider" />
        <Skeleton className="h-control-m w-36 rounded-full bg-divider" />
        <Skeleton className="h-control-m w-36 rounded-full bg-divider" />
      </div>
      <div className="flex flex-col gap-4 rounded-large border border-glass-stroke bg-surface p-5">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-5 w-full" />
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-5 w-44 max-w-full" />
        <div className="flex gap-2">
          <Skeleton className="h-control-s w-20 rounded-full" />
          <Skeleton className="h-control-s w-20 rounded-full" />
        </div>
      </div>
    </div>
  );
}

function TracesError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="w-full">
      <TracesHeader />
      <Alert
        tone="error"
        title="Não foi possível carregar os traces."
        description="Confira a conexão e tente de novo."
        className="max-w-none flex-wrap"
        action={<RetryButton onClick={onRetry} />}
      />
    </div>
  );
}

function TracesEmpty({ filtered, onClear }: { filtered: boolean; onClear: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <Icon icon={MagnifyingGlass} size="l" className="text-muted-foreground" />
      <p className="text-body font-semibold">
        {filtered ? "Nenhum trace com esses filtros" : "Ainda não há traces"}
      </p>
      <p className="max-w-md text-small text-muted-foreground">
        {filtered
          ? "Tente outro desfecho, conversa ou período."
          : "Cada pergunta feita à Lina aparece aqui, com o passo a passo da resposta."}
      </p>
      {filtered ? (
        <Button variant="secondary" size="s" onClick={onClear} className="mt-2">
          Limpar filtros
        </Button>
      ) : null}
    </div>
  );
}

function TraceDetailSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-5">
      <span className="sr-only">Carregando trace</span>
      <Skeleton className="h-7 w-3/4" />
      <Skeleton className="h-4 w-1/2" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-16 rounded-medium" />
        ))}
      </div>
      {Array.from({ length: 5 }, (_, index) => (
        <Skeleton key={index} className="h-9 w-full" />
      ))}
    </div>
  );
}

function TraceDetailNotFound() {
  return (
    <div className="flex flex-col gap-2 py-6">
      <p className="text-body font-semibold">Trace não encontrado</p>
      <p className="text-small text-muted-foreground">
        Ele pode ter passado do prazo de 30 dias ou o endereço está incorreto.
      </p>
    </div>
  );
}

function TraceDetailError({ onRetry }: { onRetry: () => void }) {
  return (
    <Alert
      tone="error"
      title="Não foi possível abrir o trace."
      className="max-w-none flex-wrap"
      action={<RetryButton onClick={onRetry} />}
    />
  );
}

export {
  TraceDetailError,
  TraceDetailNotFound,
  TraceDetailSkeleton,
  TracesEmpty,
  TracesError,
  TracesHeader,
  TracesSkeleton,
};
