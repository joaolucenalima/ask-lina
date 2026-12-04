import { z } from "zod";

const status = z.enum(["effective", "superseded", "future"]);

const documentFields = {
  doc_id: z.string(),
  title: z.string(),
  version: z.string(),
  effective_from: z.iso.date(),
  effective_until: z.iso.date().nullable(),
  status,
  is_effective: z.boolean(),
  supersedes: z.string().nullable(),
  superseded_by: z.string().nullable(),
};

/** Wire format of `GET /api/documents?reference_date=&include_history=true`. */
const documentsSchema = z.object({
  reference_date: z.iso.date(),
  corpus_version: z.string(),
  documents: z.array(
    z.object({
      ...documentFields,
      item_titles: z.array(z.object({ item: z.string(), title: z.string() })),
    }),
  ),
});

/** Wire format of `GET /api/documents/{doc_id}/versions/{version}`. */
const documentVersionSchema = z.object({
  ...documentFields,
  reference_date: z.iso.date(),
  corpus_version: z.string(),
  effective_version: z.string().nullable(),
  items: z.array(z.object({ item: z.string(), title: z.string(), text: z.string() })),
});

type DocumentsDto = z.infer<typeof documentsSchema>;
type DocumentVersionDto = z.infer<typeof documentVersionSchema>;

export { documentsSchema, documentVersionSchema };
export type { DocumentsDto, DocumentVersionDto };
