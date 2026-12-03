import { z } from "zod";

export const TITLE_MAX = 200;
export const CONTENT_MAX = 2_000_000; // ~2 MB of HTML

const title = z
  .string()
  .trim()
  .min(1, "Title can't be empty")
  .max(TITLE_MAX, `Title must be ${TITLE_MAX} characters or fewer`);

export const createDocSchema = z.object({
  title: title.optional(),
  content: z.string().max(CONTENT_MAX, "Document is too large").optional(),
});

export const updateDocSchema = z
  .object({
    title: title.optional(),
    content: z.string().max(CONTENT_MAX, "Document is too large").optional(),
    /** The version the client's edits are based on. If it's stale, the save is rejected (409). */
    baseVersion: z.number().int().positive().optional(),
  })
  .refine((v) => v.title !== undefined || v.content !== undefined, "Nothing to update");

export const shareSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  role: z.enum(["viewer", "editor"]).default("editor"),
});

export const updateShareSchema = z.object({
  role: z.enum(["viewer", "editor"]),
});

export const uuidSchema = z.string().uuid("Invalid document id");

export const commentSchema = z.object({
  body: z.string().trim().min(1, "Comment can't be empty").max(2000, "Comments are limited to 2,000 characters"),
  quote: z.string().max(500, "Select a shorter passage (500 characters max)").optional(),
  occurrence: z.number().int().min(0).optional(),
  prefix: z.string().max(64).optional(),
  suffix: z.string().max(64).optional(),
  parentId: z.string().uuid().optional(),
});

export const resolveSchema = z.object({ resolved: z.boolean() });

export const presenceSchema = z.object({ editing: z.boolean().default(false) });

export const exportFormatSchema = z.enum(["md", "html"], { message: "Format must be md or html" });
