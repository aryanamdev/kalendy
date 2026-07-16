import { z } from "zod";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * An optional "YYYY-MM-DD" field tolerant of "" — an untouched HTML `<input type="date">` is
 * submitted by react-hook-form as an empty string, not `undefined`, so `z.iso.date().optional()`
 * alone would reject "not provided" as a format error. Uses `.refine`/`.transform` (not
 * `z.preprocess`) — preprocess widens the schema's *input* type to `unknown`, which breaks
 * react-hook-form's resolver typing for `register()`-bound fields.
 */
export const optionalIsoDate = z
  .string()
  .refine((v) => v === "" || ISO_DATE_RE.test(v), "Enter a valid date.")
  .transform((v) => (v === "" ? undefined : v))
  .optional();
