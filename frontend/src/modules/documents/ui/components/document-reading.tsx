import { ArrowLeft, CalendarDots, ClockCounterClockwise } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useEffect, type ReactElement } from "react";
import type { CorpusDocument } from "../../model/documents";
import { riseWhen, suppressNextEntrance, useMotionAllowed } from "@/shared/lib/motion";
import { formatIsoDate } from "@/shared/ui/lina/source-types";
import { Alert } from "@/shared/ui/alert";
import { Icon } from "@/shared/ui/icon";
import { formatDocumentMetadata, nextIsoDate } from "./document-metadata";
import { NavigationLink } from "./navigation-link";

type DocumentReadingProps = {
  document: CorpusDocument;
  backLink: ReactElement;
  effectiveVersionLink?: ReactElement;
};

function DocumentReading({ document, backLink, effectiveVersionLink }: DocumentReadingProps) {
  const { status, supersededBy: successor, effectiveVersion } = document;
  const readingEntrance = riseWhen(useMotionAllowed());
  const action = effectiveVersionLink ? (
    <NavigationLink link={effectiveVersionLink}>Ver versão em vigor</NavigationLink>
  ) : undefined;

  // Going back to the list restores its scroll, so it should not replay its entrance.
  useEffect(() => suppressNextEntrance("documents-list"), []);

  return (
    <motion.article {...readingEntrance} className="w-full max-w-(--width-reading) text-foreground">
      <div className="flex">
        <NavigationLink link={backLink} className="-ms-3 mb-5">
          <Icon icon={ArrowLeft} size="s" />
          Voltar
        </NavigationLink>
      </div>

      <header className="mb-6 max-w-none flex-wrap">
        <h1 className="text-heading font-semibold text-pretty">{document.title}</h1>
        <p className="mt-2 text-small text-muted-foreground">
          {formatDocumentMetadata(document, status, successor)}
        </p>
      </header>

      {status === "superseded" && document.effectiveUntil ? (
        <div className="mb-6">
          <Alert
            tone="neutral"
            icon={ClockCounterClockwise}
            className="max-w-none flex-wrap"
            title={`Esta versão foi substituída${successor ? ` pela ${successor}` : ""} em ${formatIsoDate(nextIsoDate(document.effectiveUntil))}.`}
            action={action}
          />
        </div>
      ) : null}
      {status === "future" ? (
        <div className="mb-6">
          <Alert
            tone="info"
            icon={CalendarDots}
            className="max-w-none flex-wrap"
            title={`Esta versão entra em vigor em ${formatIsoDate(document.effectiveFrom)}.`}
            description={
              effectiveVersion
                ? `Até lá vale a ${effectiveVersion}.`
                : "Ainda não há versão em vigor deste documento."
            }
            action={action}
          />
        </div>
      ) : null}

      <div className="rounded-medium border border-glass-stroke bg-surface px-5 py-6 sm:p-8">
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
    </motion.article>
  );
}

export { DocumentReading };
export type { DocumentReadingProps };
