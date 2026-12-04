/**
 * A document source cited by an answer. Phase 3 maps the backend `Citation`
 * (`chunk_id`, `doc_id`, `version`, `item`, `excerpt`) to this shape.
 */
export type Source = {
  /** Stable key, usually the backend `chunk_id` (e.g. `regulamento@2.0#5.2`). */
  id: string;
  /** File name shown in the SourceItem (e.g. `regulamento-v2.md`). */
  fileName: string;
  /** Backend `doc_id` (e.g. `regulamento`). */
  docId: string;
  /** Document version (e.g. `2.0`). Shown in the SourcePanel, not in the SourceItem. */
  version: string;
  /** Item number inside the document (e.g. `5.2`). Highlighted in the SourcePanel. */
  item: string;
  /** Optional item title. */
  title?: string;
  /** Optional literal excerpt of the item. */
  excerpt?: string;
};

/** One numbered item of a document, as listed in the SourcePanel body. */
export type SourcePanelItem = {
  number: string;
  title: string;
  text: string;
};

/** Formats an ISO `yyyy-mm-dd` date as `dd/mm/aaaa` without going through `Date` (no timezone shift). */
export function formatIsoDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : iso;
}
