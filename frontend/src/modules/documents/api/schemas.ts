import { z } from "zod";

/** Wire format of `GET /api/documents/{doc_id}/items/{item}`. */
const documentItemSchema = z.object({
  reference_date: z.iso.date(),
  chunk_id: z.string(),
  doc_id: z.string(),
  doc_title: z.string(),
  version: z.string(),
  item: z.string(),
  title: z.string(),
  text: z.string(),
  status: z.enum(["effective", "superseded", "future"]),
  is_effective: z.boolean(),
  effective_from: z.iso.date(),
  effective_until: z.iso.date().nullable(),
  superseded_by: z.string().nullable(),
  document_items: z.array(z.object({ item: z.string(), title: z.string() })),
});

type DocumentItemDto = z.infer<typeof documentItemSchema>;

export { documentItemSchema };
export type { DocumentItemDto };
