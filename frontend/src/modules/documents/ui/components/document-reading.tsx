import {
  ArrowLeft,
  CalendarDots,
  ClockCounterClockwise,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useEffect, type ReactElement } from "react";
import type { CorpusDocument } from "../../model/corpus";
import { getDocumentStatus } from "../../model/corpus";
import { rise, suppressNextEntrance } from "@/shared/lib/motion";
import { formatIsoDate } from "@/shared/ui/lina/source-types";
import { Alert } from "@/shared/ui/alert";
import { Icon } from "@/shared/ui/icon";
import { formatDocumentMetadata, nextIsoDate } from "./document-metadata";
import { NavigationLink } from "./navigation-link";

type DocumentReadingProps = {
  document: CorpusDocument;
  referenceDate: string;
  backLink: ReactElement;
  effectiveVersionLink?: ReactElement;
  /** Version that replaces this one, when any. */
  successor?: CorpusDocument;
  /** Version in force at `referenceDate` for the same document, when any. */
  effectiveVersion?: CorpusDocument;
};

/** Gap (s) between the blocks of the reading entrance; the whole sequence ends under ~0.7s. */
const STEP = 0.06;

function DocumentReading({
  document,
  referenceDate,
  backLink,
  effectiveVersionLink,
  successor,
  effectiveVersion,
}: DocumentReadingProps) {
  const status = getDocumentStatus(document, referenceDate);
  const hasNotice = status !== "effective";
  const action = effectiveVersionLink ? (
    <NavigationLink link={effectiveVersionLink}>
      Ver versão em vigor
    </NavigationLink>
  ) : undefined;

  // Going back to the list restores its scroll, so it should not replay its entrance.
  useEffect(() => suppressNextEntrance("documents-list"), []);

  return (
    <article className="w-full max-w-(--width-reading) text-foreground">
      <motion.div {...rise(0, 8)} className="flex">
        <NavigationLink link={backLink} className="-ms-3 mb-5">
          <Icon icon={ArrowLeft} size="s" />
          Voltar
        </NavigationLink>
      </motion.div>

      <header className="mb-6 max-w-none flex-wrap">
        <motion.h1
          {...rise(STEP)}
          className="text-heading font-semibold text-pretty"
        >
          {document.title}
        </motion.h1>
        <motion.p
          {...rise(STEP * 2)}
          className="mt-2 text-small text-muted-foreground"
        >
          {formatDocumentMetadata(document, status, successor)}
        </motion.p>
      </header>

      {status === "superseded" && document.effectiveUntil ? (
        <motion.div {...rise(STEP * 3)} className="mb-6">
          <Alert
            tone="neutral"
            icon={ClockCounterClockwise}
            className="max-w-none flex-wrap"
            title={`Esta versão foi substituída${successor ? ` pela ${successor.version}` : ""} em ${formatIsoDate(nextIsoDate(document.effectiveUntil))}.`}
            action={action}
          />
        </motion.div>
      ) : null}
      {status === "future" ? (
        <motion.div {...rise(STEP * 3)} className="mb-6">
          <Alert
            tone="info"
            icon={CalendarDots}
            className="max-w-none flex-wrap"
            title={`Esta versão entra em vigor em ${formatIsoDate(document.effectiveFrom)}.`}
            description={
              effectiveVersion
                ? `Até lá vale a ${effectiveVersion.version}.`
                : "Ainda não há versão em vigor deste documento."
            }
            action={action}
          />
        </motion.div>
      ) : null}

      <motion.div
        {...rise(hasNotice ? STEP * 4 : STEP * 3)}
        className="rounded-medium border border-glass-stroke bg-surface px-5 py-6 shadow-bubble sm:p-8"
      >
        <div className="flex flex-col gap-7">
          {document.items.map((item) => (
            <section key={item.number} aria-labelledby={`item-${item.number}`}>
              <h2
                id={`item-${item.number}`}
                className="text-body font-semibold"
              >
                {item.number} {item.title}
              </h2>
              <p className="mt-2 text-body whitespace-pre-line">{item.text}</p>
            </section>
          ))}
        </div>
      </motion.div>
    </article>
  );
}

export { DocumentReading };
export type { DocumentReadingProps };
