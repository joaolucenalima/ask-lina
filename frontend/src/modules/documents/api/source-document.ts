import { request } from "@/shared/api/api";
import type { SourcePanelItem } from "@/shared/ui/lina/source-types";
import { documentVersionSchema } from "./schemas";

type SourceDocument = {
  /** `regulamento-v2.md`. */
  fileName: string;
  version: string;
  effectiveFrom: string;
  /** Every item of the cited document version, with its text. */
  items: SourcePanelItem[];
};

type SourceRef = { docId: string; version: string; item: string; fileName: string };

/** The cited version in full, in one request; the date only tells whether it is in force. */
async function loadSourceDocument(
  ref: SourceRef,
  referenceDate: string,
  signal?: AbortSignal,
): Promise<SourceDocument> {
  const dto = await request(
    `/api/documents/${encodeURIComponent(ref.docId)}/versions/${encodeURIComponent(ref.version)}` +
      `?reference_date=${encodeURIComponent(referenceDate)}`,
    { schema: documentVersionSchema, signal },
  );
  return {
    fileName: ref.fileName,
    version: dto.version,
    effectiveFrom: dto.effective_from,
    items: dto.items.map(({ item, title, text }) => ({ number: item, title, text })),
  };
}

export { loadSourceDocument };
export type { SourceDocument, SourceRef };
