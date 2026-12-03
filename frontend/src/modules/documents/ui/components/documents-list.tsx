import type { ReactElement } from "react";
import type { CorpusDocument } from "../../model/corpus";
import { getDocumentStatus } from "../../model/corpus";
import { formatIsoDate } from "@/shared/ui/lina/source-types";
import { Card, CardExcerpt, CardHeader, CardTitle } from "@/shared/ui/card";
import { formatDocumentMetadata } from "./document-metadata";

type DocumentsListProps = {
  effective: CorpusDocument[];
  other: CorpusDocument[];
  referenceDate: string;
  renderDocumentLink: (document: CorpusDocument) => ReactElement;
};

function DocumentGroup({
  title,
  documents,
  referenceDate,
  renderDocumentLink,
}: {
  title: string;
  documents: CorpusDocument[];
  referenceDate: string;
  renderDocumentLink: DocumentsListProps["renderDocumentLink"];
}) {
  return (
    <section aria-label={`${title}, ${documents.length} documentos`}>
      <h2 className="mb-3 text-caption font-semibold tracking-[0.6px] text-muted-foreground uppercase">
        {title} · {documents.length}
      </h2>
      {documents.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {documents.map((document) => (
            <li key={document.ref}>
              <Card
                interactive
                render={renderDocumentLink(document)}
                className="min-h-21 justify-center gap-1"
              >
                <CardHeader className="min-w-0">
                  <CardTitle className="min-w-0 flex-1 truncate">{document.title}</CardTitle>
                </CardHeader>
                <CardExcerpt className="truncate">
                  {formatDocumentMetadata(document, getDocumentStatus(document, referenceDate))}
                </CardExcerpt>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-small text-muted-foreground">Nenhum documento nesta seção.</p>
      )}
    </section>
  );
}

function DocumentsList({
  effective,
  other,
  referenceDate,
  renderDocumentLink,
}: DocumentsListProps) {
  return (
    <div className="w-full max-w-(--width-reading) text-foreground">
      <header className="mb-6">
        <h1 className="text-heading font-semibold">Documentos</h1>
        <p className="mt-1 text-small text-muted-foreground">
          Status em {formatIsoDate(referenceDate)} · base oficial fictícia
        </p>
      </header>
      <div className="flex flex-col gap-8">
        <DocumentGroup
          title="Em vigor"
          documents={effective}
          referenceDate={referenceDate}
          renderDocumentLink={renderDocumentLink}
        />
        <DocumentGroup
          title="Outras versões"
          documents={other}
          referenceDate={referenceDate}
          renderDocumentLink={renderDocumentLink}
        />
      </div>
    </div>
  );
}

export { DocumentsList };
export type { DocumentsListProps };
