import { request } from "@/shared/api/api";
import type { SourcePanelItem } from "@/shared/ui/lina/source-types";
import { documentItemSchema } from "./schemas";

type SourceDocument = {
  /** `regulamento-v2.md`. */
  fileName: string;
  version: string;
  effectiveFrom: string;
  /** Every item of the document; only the cited one (and the ones that loaded) carry text. */
  items: SourcePanelItem[];
};

type SourceRef = { docId: string; version: string; item: string; fileName: string };

function fetchItem(ref: SourceRef, item: string, referenceDate: string, signal?: AbortSignal) {
  const path =
    `/api/documents/${encodeURIComponent(ref.docId)}/items/${encodeURIComponent(item)}` +
    `?reference_date=${encodeURIComponent(referenceDate)}&version=${encodeURIComponent(ref.version)}`;
  return request(path, { schema: documentItemSchema, signal });
}

/**
 * Loads the cited item (it must succeed) and the other items of the same document version (best
 * effort: an item that fails keeps its title and an empty text). The panel waits for all of them:
 * texts that arrived later would grow the items above the highlighted one and push it out of view.
 */
async function loadSourceDocument(
  ref: SourceRef,
  referenceDate: string,
  signal?: AbortSignal,
): Promise<SourceDocument> {
  const cited = await fetchItem(ref, ref.item, referenceDate, signal);
  const texts = new Map<string, string>([[cited.item, cited.text]]);
  const others = cited.document_items.filter(({ item }) => item !== cited.item);
  await Promise.allSettled(
    others.map(async ({ item }) => {
      const loaded = await fetchItem(ref, item, referenceDate, signal);
      texts.set(loaded.item, loaded.text);
    }),
  );
  return {
    fileName: ref.fileName,
    version: cited.version,
    effectiveFrom: cited.effective_from,
    items: cited.document_items.map(({ item, title }) => ({
      number: item,
      title,
      text: texts.get(item) ?? "",
    })),
  };
}

export { loadSourceDocument };
export type { SourceDocument, SourceRef };
