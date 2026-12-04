import type { CorpusDocument, DocumentStatus } from "../../model/corpus";
import { formatIsoDate } from "@/shared/ui/lina/source-types";

function nextIsoDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function formatDocumentMetadata(
  document: CorpusDocument,
  status: DocumentStatus,
  successor?: CorpusDocument,
): string {
  let dateLabel: string;

  if (status === "future") {
    dateLabel = `entra em vigor em ${formatIsoDate(document.effectiveFrom)}`;
  } else if (status === "superseded" && document.effectiveUntil) {
    const supersededOn = formatIsoDate(nextIsoDate(document.effectiveUntil));
    dateLabel = successor
      ? `substituída pela ${successor.version} em ${supersededOn}`
      : `substituída em ${supersededOn}`;
  } else if (document.effectiveUntil) {
    dateLabel = `em vigor até ${formatIsoDate(document.effectiveUntil)}`;
  } else {
    dateLabel = `em vigor desde ${formatIsoDate(document.effectiveFrom)}`;
  }

  const itemLabel = `${document.items.length} ${document.items.length === 1 ? "item" : "itens"}`;

  return `Versão ${document.version} · ${dateLabel} · ${itemLabel}`;
}

export { formatDocumentMetadata, nextIsoDate };
