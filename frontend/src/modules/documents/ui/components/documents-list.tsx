import { CalendarDots, ClockCounterClockwise } from "@phosphor-icons/react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import type { ReactElement } from "react";
import type { DocumentSummary } from "../../model/documents";
import {
  quickTransition,
  riseWhen,
  standardTransition,
  useEntrance,
  useMotionAllowed,
} from "@/shared/lib/motion";
import { formatIsoDate } from "@/shared/ui/lina/source-types";
import { Card, CardExcerpt, CardHeader, CardTitle } from "@/shared/ui/card";
import { StatusPill } from "@/shared/ui/status-pill";
import { formatDocumentMetadata } from "./document-metadata";

type DocumentsListProps = {
  effective: DocumentSummary[];
  other: DocumentSummary[];
  referenceDate: string;
  renderDocumentLink: (document: DocumentSummary) => ReactElement;
};

/** Moves between groups on a date change glide instead of jumping. */
const fade = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: quickTransition,
} as const;
const layoutTransition = { layout: standardTransition } as const;

function DocumentGroup({
  title,
  documents,
  motionAllowed,
  renderDocumentLink,
}: {
  title: string;
  documents: DocumentSummary[];
  motionAllowed: boolean;
  renderDocumentLink: DocumentsListProps["renderDocumentLink"];
}) {
  const layout = motionAllowed ? "position" : false;
  const statusAnimation = motionAllowed ? fade : { initial: false as const };

  return (
    <motion.section
      layout={layout}
      transition={layoutTransition}
      aria-label={`${title}, ${documents.length} documentos`}
    >
      <h2 className="mb-3 text-caption font-semibold tracking-[0.6px] text-muted-foreground uppercase">
        {title} · {documents.length}
      </h2>
      {documents.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {documents.map((document) => {
            const { status } = document;
            return (
              <motion.li
                key={document.ref}
                layoutId={motionAllowed ? document.ref : undefined}
                layout={layout}
                transition={layoutTransition}
              >
                <Card
                  interactive
                  render={renderDocumentLink(document)}
                  className="min-h-21 justify-center gap-1"
                >
                  <CardHeader className="min-w-0">
                    <CardTitle className="min-w-0 flex-1 truncate">{document.title}</CardTitle>
                  </CardHeader>
                  <CardExcerpt className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <AnimatePresence initial={false} mode="popLayout">
                      {status === "future" ? (
                        <motion.span key="future" {...statusAnimation}>
                          <StatusPill tone="info" icon={CalendarDots}>
                            Futura
                          </StatusPill>
                        </motion.span>
                      ) : status === "superseded" ? (
                        <motion.span key="superseded" {...statusAnimation}>
                          <StatusPill tone="neutral" icon={ClockCounterClockwise}>
                            Substituída
                          </StatusPill>
                        </motion.span>
                      ) : null}
                    </AnimatePresence>
                    <span>{formatDocumentMetadata(document, status, document.supersededBy)}</span>
                  </CardExcerpt>
                </Card>
              </motion.li>
            );
          })}
        </ul>
      ) : (
        <p className="text-small text-muted-foreground">Nenhum documento nesta seção.</p>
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
  const shouldEnter = useEntrance("documents-list");
  const motionAllowed = useMotionAllowed();

  return (
    <div className="w-full max-w-(--width-reading) text-foreground">
      <header className="mb-6">
        {/* Static: the loading state shows the same title, so it must not re-enter. */}
        <h1 className="text-heading font-semibold">Documentos</h1>
        <p className="mt-1 text-small text-muted-foreground">
          Status em {formatIsoDate(referenceDate)} · base oficial fictícia
        </p>
      </header>
      <LayoutGroup>
        <motion.div {...riseWhen(shouldEnter && motionAllowed)} className="flex flex-col gap-8">
          <DocumentGroup
            title="Em vigor"
            documents={effective}
            motionAllowed={motionAllowed}
            renderDocumentLink={renderDocumentLink}
          />
          <DocumentGroup
            title="Outras versões"
            documents={other}
            motionAllowed={motionAllowed}
            renderDocumentLink={renderDocumentLink}
          />
        </motion.div>
      </LayoutGroup>
    </div>
  );
}

export { DocumentsList };
export type { DocumentsListProps };
