type DocumentStatus = "effective" | "superseded" | "future";

type DocumentItem = {
  number: string;
  title: string;
  text: string;
};

/** A document version as listed: item titles only. `status` is the one on the reference date. */
type DocumentSummary = {
  /** `regulamento@2.0`, the id used in the URL. */
  ref: string;
  docId: string;
  title: string;
  version: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  status: DocumentStatus;
  /** Version this one replaces, when any (`1.0`). */
  supersedes: string | null;
  /** Version that replaces this one, when any. */
  supersededBy: string | null;
  items: Pick<DocumentItem, "number" | "title">[];
};

/** A document version in full, to read. */
type CorpusDocument = Omit<DocumentSummary, "items"> & {
  items: DocumentItem[];
  /** Version of the same document in force on the reference date, when any. */
  effectiveVersion: string | null;
};

type DocumentGroups = {
  effective: DocumentSummary[];
  other: DocumentSummary[];
};

const documentPriority = ["regulamento", "taxas", "kyc", "faq"];

function compareDocumentOrder(first: DocumentSummary, second: DocumentSummary): number {
  const firstIndex = documentPriority.indexOf(first.docId);
  const secondIndex = documentPriority.indexOf(second.docId);
  const firstPriority = firstIndex === -1 ? Number.MAX_SAFE_INTEGER : firstIndex;
  const secondPriority = secondIndex === -1 ? Number.MAX_SAFE_INTEGER : secondIndex;

  return (
    firstPriority - secondPriority ||
    first.title.localeCompare(second.title, "pt-BR") ||
    first.effectiveFrom.localeCompare(second.effectiveFrom) ||
    first.ref.localeCompare(second.ref)
  );
}

/** "Em vigor" first; in "Outras versões", future versions come before superseded ones. */
function groupDocuments(documents: DocumentSummary[]): DocumentGroups {
  return {
    effective: documents
      .filter((document) => document.status === "effective")
      .sort(compareDocumentOrder),
    other: documents
      .filter((document) => document.status !== "effective")
      .sort(
        (first, second) =>
          Number(second.status === "future") - Number(first.status === "future") ||
          compareDocumentOrder(first, second),
      ),
  };
}

export { groupDocuments };
export type { CorpusDocument, DocumentGroups, DocumentItem, DocumentStatus, DocumentSummary };
