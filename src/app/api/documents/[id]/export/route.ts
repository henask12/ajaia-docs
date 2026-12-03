import { getDb } from "@/db";
import { getDocument } from "@/server/documents";
import { exportFilename, toHtmlFile, toMarkdown } from "@/server/export";
import { handle } from "@/server/http";
import { requireUser } from "@/server/session";
import { exportFormatSchema, uuidSchema } from "@/server/validation";

type Ctx = { params: Promise<{ id: string }> };

/** Download the document as Markdown (?format=md) or a standalone HTML file (?format=html). */
export const GET = handle(async (req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const id = uuidSchema.parse((await ctx.params).id);
  const format = exportFormatSchema.parse(new URL(req.url).searchParams.get("format") ?? "md");
  const doc = await getDocument(await getDb(), user.id, id);

  const body = format === "md" ? toMarkdown(doc.title, doc.content) : toHtmlFile(doc.title, doc.content);
  return new Response(body, {
    headers: {
      "content-type": format === "md" ? "text/markdown; charset=utf-8" : "text/html; charset=utf-8",
      "content-disposition": `attachment; filename="${exportFilename(doc.title, format)}"`,
      "cache-control": "no-store",
    },
  });
});
