import { request } from "@/shared/api/api";
import type { SourcePanelItem } from "@/shared/ui/lina/source-types";
import { documentVersionSchema } from "./schemas";

type SourceDocument = {
  /** `regulamento-v2.md`. */
  fileName: string;
  version?: string;
  effectiveFrom?: string;
  /** Every item of the cited document version, with its text. */
  items: SourcePanelItem[];
};

type SourceRef = {
  docId: string;
  version: string;
  item: string;
  fileName: string;
  id: string;
  excerpt: string;
};

/** Loads each cited version and returns only the literal excerpts cited by the answer. */
async function loadSourceDocuments(
  refs: SourceRef[],
  referenceDate: string,
  signal?: AbortSignal,
): Promise<SourceDocument> {
  const versions = [...new Set(refs.map((ref) => ref.version))];
  const documents = await Promise.all(
    versions.map(async (version) => {
      const ref = refs.find((candidate) => candidate.version === version)!;
      const dto = await request(
        `/api/documents/${encodeURIComponent(ref.docId)}/versions/${encodeURIComponent(version)}` +
          `?reference_date=${encodeURIComponent(referenceDate)}`,
        { schema: documentVersionSchema, signal },
      );
      return { dto, version };
    }),
  );

  const items = documents.flatMap(({ dto, version }) =>
    dto.items.map((item) => {
      const citations = refs.filter((ref) => ref.version === version && ref.item === item.item);
      return {
        id: `${version}:${item.item}`,
        number: item.item,
        title: item.title,
        text: item.text,
        excerpts: citations.map((citation) => citation.excerpt),
        version,
      };
    }),
  );

  return {
    fileName: refs[0]?.fileName ?? "",
    version: versions.length === 1 ? documents[0]?.dto.version : undefined,
    effectiveFrom: versions.length === 1 ? documents[0]?.dto.effective_from : undefined,
    items,
  };
}

export { loadSourceDocuments };
export type { SourceDocument, SourceRef };
