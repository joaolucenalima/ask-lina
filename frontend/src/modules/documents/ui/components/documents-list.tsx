import { CalendarDots, ClockCounterClockwise } from "@phosphor-icons/react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useEffect, useState, type ReactElement } from "react";
import type { CorpusDocument } from "../../model/corpus";
import { findSuccessor, getDocumentStatus } from "../../model/corpus";
import {
  ENTRANCE_STEP,
  fadeTransition,
  riseWhen,
  stagger,
  standardTransition,
  useEntrance,
} from "@/shared/lib/motion";
import { formatIsoDate } from "@/shared/ui/lina/source-types";
import { Card, CardExcerpt, CardHeader, CardTitle } from "@/shared/ui/card";
import { StatusPill } from "@/shared/ui/status-pill";
import { formatDocumentMetadata } from "./document-metadata";

type DocumentsListProps = {
  effective: CorpusDocument[];
  other: CorpusDocument[];
  referenceDate: string;
  renderDocumentLink: (document: CorpusDocument) => ReactElement;
};

/** Moves between groups on a date change glide instead of jumping. */
const fade = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: fadeTransition,
} as const;
const layoutTransition = { layout: standardTransition } as const;

function DocumentGroup({
  title,
  start,
  entering,
  documents,
  allDocuments,
  referenceDate,
  renderDocumentLink,
}: {
  title: string;
  /** Delay (s) of the heading in the entrance sequence; cards follow it. */
  start: number;
  entering: boolean;
  documents: CorpusDocument[];
  allDocuments: CorpusDocument[];
  referenceDate: string;
  renderDocumentLink: DocumentsListProps["renderDocumentLink"];
}) {
  return (
    <motion.section
      layout="position"
      transition={layoutTransition}
      aria-label={`${title}, ${documents.length} documentos`}
    >
      <motion.h2
        {...riseWhen(entering, start, 8)}
        className="mb-3 text-caption font-semibold tracking-[0.6px] text-muted-foreground uppercase"
      >
        {title} · {documents.length}
      </motion.h2>
      {documents.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {documents.map((document, index) => {
            const status = getDocumentStatus(document, referenceDate);
            const cardRise = riseWhen(
              entering,
              stagger(index, { start: start + 0.04 }),
              8,
            );
            return (
              <motion.li
                key={document.ref}
                layoutId={document.ref}
                layout="position"
                {...cardRise}
                transition={{ ...cardRise.transition, ...layoutTransition }}
              >
                <Card
                  interactive
                  render={renderDocumentLink(document)}
                  className="min-h-21 justify-center gap-1"
                >
                  <CardHeader className="min-w-0">
                    <CardTitle className="min-w-0 flex-1 truncate">
                      {document.title}
                    </CardTitle>
                  </CardHeader>
                  <CardExcerpt className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <AnimatePresence initial={false} mode="popLayout">
                      {status === "future" ? (
                        <motion.span key="future" {...fade}>
                          <StatusPill tone="info" icon={CalendarDots}>
                            Futura
                          </StatusPill>
                        </motion.span>
                      ) : status === "superseded" ? (
                        <motion.span key="superseded" {...fade}>
                          <StatusPill
                            tone="neutral"
                            icon={ClockCounterClockwise}
                          >
                            Substituída
                          </StatusPill>
                        </motion.span>
                      ) : null}
                    </AnimatePresence>
                    <span>
                      {formatDocumentMetadata(
                        document,
                        status,
                        findSuccessor(allDocuments, document),
                      )}
                    </span>
                  </CardExcerpt>
                </Card>
              </motion.li>
            );
          })}
        </ul>
      ) : (
        <p className="text-small text-muted-foreground">
          Nenhum documento nesta seção.
        </p>
      )}
    </motion.section>
  );
}

function DocumentsList({
  effective,
  other,
  referenceDate,
  renderDocumentLink,
}: DocumentsListProps) {
  const allDocuments = [...effective, ...other];
  // Entrance plays on mount only: cards that change group later must not rise again.
  const shouldEnter = useEntrance("documents-list");
  const [entering, setEntering] = useState(shouldEnter);
  useEffect(() => setEntering(false), []);

  return (
    <div className="w-full max-w-(--width-reading) text-foreground">
      <header className="mb-6">
        <motion.h1
          {...riseWhen(entering, 0, 10)}
          className="text-heading font-semibold"
        >
          Documentos
        </motion.h1>
        <motion.p
          {...riseWhen(entering, ENTRANCE_STEP / 2, 10)}
          className="mt-1 text-small text-muted-foreground"
        >
          Status em {formatIsoDate(referenceDate)} · base oficial fictícia
        </motion.p>
      </header>
      <LayoutGroup>
        <div className="flex flex-col gap-8">
          <DocumentGroup
            title="Em vigor"
            start={ENTRANCE_STEP * 1.25}
            entering={entering}
            documents={effective}
            allDocuments={allDocuments}
            referenceDate={referenceDate}
            renderDocumentLink={renderDocumentLink}
          />
          <DocumentGroup
            title="Outras versões"
            start={ENTRANCE_STEP * 1.25 + 0.06}
            entering={entering}
            documents={other}
            allDocuments={allDocuments}
            referenceDate={referenceDate}
            renderDocumentLink={renderDocumentLink}
          />
        </div>
      </LayoutGroup>
    </div>
  );
}

export { DocumentsList };
export type { DocumentsListProps };
