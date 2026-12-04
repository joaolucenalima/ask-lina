import { ArrowLeft } from "@phosphor-icons/react";
import type { ReactElement } from "react";
import { Alert } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Icon } from "@/shared/ui/icon";
import { Skeleton } from "@/shared/ui/skeleton";
import { NavigationLink } from "./navigation-link";

type DocumentsErrorProps = {
  onRetry: () => void;
};

function DocumentsListSkeleton() {
  return (
    <div role="status" aria-busy="true" className="w-full max-w-(--width-reading)">
      {/* Same title as the loaded list, so only the content below it changes. */}
      <header className="mb-6">
        <h1 className="text-heading font-semibold text-foreground">Documentos</h1>
        <span className="sr-only">Carregando documentos</span>
        <Skeleton className="mt-1 h-5.5 w-62" />
      </header>
      <Skeleton className="mb-3 h-4 w-26" />
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }, (_, index) => (
          <Card key={index} className="h-21 justify-center gap-2">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </Card>
        ))}
      </div>
      <Skeleton className="mb-3 mt-8 h-4 w-38" />
      <div className="flex flex-col gap-3">
        {Array.from({ length: 2 }, (_, index) => (
          <Card key={index} className="h-21 justify-center gap-2">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </Card>
        ))}
      </div>
    </div>
  );
}

function DocumentReadingSkeleton() {
  return (
    <div role="status" aria-busy="true" className="w-full max-w-(--width-reading)">
      <span className="sr-only">Carregando documento</span>
      <Skeleton className="mb-6 h-9 w-24" />
      <Skeleton className="mb-2 h-8 w-3/4" />
      <Skeleton className="mb-6 h-5 w-1/2" />
      <Card className="gap-8 p-8">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="flex flex-col gap-3">
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-5/6" />
          </div>
        ))}
      </Card>
    </div>
  );
}

function DocumentsError({ onRetry }: DocumentsErrorProps) {
  return (
    <div className="w-full max-w-(--width-reading)">
      <h1 className="mb-6 text-heading font-semibold">Documentos</h1>
      <Alert
        tone="error"
        title="Não foi possível carregar os documentos."
        className="max-w-none flex-wrap"
        action={
          <Button variant="secondary" size="s" onClick={onRetry}>
            Tentar de novo
          </Button>
        }
      />
    </div>
  );
}

function DocumentReadingError({
  backLink,
  onRetry,
}: DocumentsErrorProps & { backLink: ReactElement }) {
  return (
    <div className="w-full max-w-(--width-reading) text-foreground">
      <NavigationLink link={backLink} className="-ms-3 mb-5">
        <Icon icon={ArrowLeft} size="s" />
        Voltar
      </NavigationLink>
      <Alert
        tone="error"
        title="Não foi possível abrir o documento."
        className="max-w-none flex-wrap"
        action={
          <Button variant="secondary" size="s" onClick={onRetry}>
            Tentar de novo
          </Button>
        }
      />
    </div>
  );
}

function DocumentNotFound({ backLink }: { backLink: ReactElement }) {
  return (
    <div className="w-full max-w-(--width-reading) text-foreground">
      <NavigationLink link={backLink} className="-ms-3 mb-5">
        <Icon icon={ArrowLeft} size="s" />
        Voltar
      </NavigationLink>
      <h1 className="mb-6 text-heading font-semibold">Documento não encontrado</h1>
      <p className="text-small text-muted-foreground">Confira o endereço e tente novamente.</p>
    </div>
  );
}

export {
  DocumentsListSkeleton,
  DocumentReadingSkeleton,
  DocumentsError,
  DocumentReadingError,
  DocumentNotFound,
};
export type { DocumentsErrorProps };
