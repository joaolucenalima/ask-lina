import { ApiError, request } from "@/shared/api/api";
import {
  groupDocuments,
  type CorpusDocument,
  type DocumentGroups,
  type DocumentSummary,
} from "../model/documents";
import {
  documentsSchema,
  documentVersionSchema,
  type DocumentsDto,
  type DocumentVersionDto,
} from "./schemas";

const refPattern = /^([a-z0-9_-]{1,40})@(\d+\.\d+)$/;

function toSummary(dto: DocumentsDto["documents"][number]): DocumentSummary {
  return {
    ref: `${dto.doc_id}@${dto.version}`,
    docId: dto.doc_id,
    title: dto.title,
    version: dto.version,
    effectiveFrom: dto.effective_from,
    effectiveUntil: dto.effective_until,
    status: dto.status,
    supersedes: dto.supersedes,
    supersededBy: dto.superseded_by,
    items: dto.item_titles.map(({ item, title }) => ({ number: item, title })),
  };
}

function toDocument(dto: DocumentVersionDto): CorpusDocument {
  return {
    ref: `${dto.doc_id}@${dto.version}`,
    docId: dto.doc_id,
    title: dto.title,
    version: dto.version,
    effectiveFrom: dto.effective_from,
    effectiveUntil: dto.effective_until,
    status: dto.status,
    supersedes: dto.supersedes,
    supersededBy: dto.superseded_by,
    effectiveVersion: dto.effective_version,
    items: dto.items.map(({ item, title, text }) => ({ number: item, title, text })),
  };
}

/** Every version of every document, grouped by its status on `referenceDate`. */
async function getDocumentsForDate(
  referenceDate: string,
  signal?: AbortSignal,
): Promise<DocumentGroups> {
  const dto = await request(
    `/api/documents?reference_date=${encodeURIComponent(referenceDate)}&include_history=true`,
    { schema: documentsSchema, signal },
  );
  return groupDocuments(dto.documents.map(toSummary));
}

/** One version in full; `undefined` when the reference is malformed or the backend says 404. */
async function getDocument(
  ref: string,
  referenceDate: string,
  signal?: AbortSignal,
): Promise<CorpusDocument | undefined> {
  const match = refPattern.exec(ref);
  if (!match) return undefined;
  const [, docId, version] = match;
  try {
    const dto = await request(
      `/api/documents/${docId}/versions/${version}?reference_date=${encodeURIComponent(referenceDate)}`,
      { schema: documentVersionSchema, signal },
    );
    return toDocument(dto);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return undefined;
    throw error;
  }
}

export { getDocument, getDocumentsForDate };
