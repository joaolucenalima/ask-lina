import { z } from "zod";

const envSchema = z.object({
  /** Backend origin. Empty (default) means same-origin, which the Vite dev proxy serves. */
  VITE_API_URL: z.string().default(""),
});

const env = envSchema.parse(import.meta.env);

export { env };
