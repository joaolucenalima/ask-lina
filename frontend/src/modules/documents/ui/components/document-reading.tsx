import { ArrowLeft } from "@phosphor-icons/react";
import type { ReactElement } from "react";
import type { CorpusDocument } from "../../model/corpus";
import { getDocumentStatus } from "../../model/corpus";
import { formatIsoDate } from "@/shared/ui/lina/source-types";
import { Icon } from "@/shared/ui/icon";
import { formatDocumentMetadata, nextIsoDate } from "./document-metadata";
import { NavigationLink } from "./navigation-link";

type DocumentReadingProps = {
  document: CorpusDocument;
  referenceDate: string;
  backLink: ReactElement;
  effectiveVersionLink?: ReactElement;
};

function DocumentReading({
  document,
  referenceDate,
  backLink,
  effectiveVersionLink,
}: DocumentReadingProps) {
  const status = getDocumentStatus(document, referenceDate);
  const statusMessage =
    status === "future"
      ? `Esta versão entra em vigor em ${formatIsoDate(document.effectiveFrom)}.`
      : status === "superseded" && document.effectiveUntil
        ? `Esta versão foi substituída em ${formatIsoDate(nextIsoDate(document.effectiveUntil))}.`
        : null;

  return (
    <article className="w-full max-w-(--width-reading) text-foreground">
      <NavigationLink link={backLink} className="-ms-3 mb-5">
        <Icon icon={ArrowLeft} size="s" />
        Voltar
      </NavigationLink>

      <header className="mb-6">
        <h1 className="text-heading font-semibold text-pretty">{document.title}</h1>
        <p className="mt-2 text-small text-muted-foreground">
          {formatDocumentMetadata(document, status)}
        </p>
      </header>

      {status !== "effective" ? (
        <aside className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-medium border border-warning-border bg-warning-bg p-4 text-small text-warning">
          <p>{statusMessage}</p>
          {effectiveVersionLink ? (
            <NavigationLink link={effectiveVersionLink} className="-ms-3">
              Ver versão em vigor
            </NavigationLink>
          ) : null}
        </aside>
      ) : null}

      <div className="rounded-medium border border-glass-stroke bg-surface px-5 py-6 shadow-bubble sm:p-8">
        <div className="flex flex-col gap-7">
          {document.items.map((item) => (
            <section key={item.number} aria-labelledby={`item-${item.number}`}>
              <h2 id={`item-${item.number}`} className="text-body font-semibold">
                {item.number} {item.title}
              </h2>
              <p className="mt-2 text-body whitespace-pre-line">{item.text}</p>
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}

export { DocumentReading };
export type { DocumentReadingProps };
