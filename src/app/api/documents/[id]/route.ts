import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { deleteDocument, getDocument, updateDocument } from "@/server/documents";
import { handle, parseJson } from "@/server/http";
import { requireUser } from "@/server/session";
import { updateDocSchema, uuidSchema } from "@/server/validation";

type Ctx = { params: Promise<{ id: string }> };

async function docId(ctx: Ctx) {
  return uuidSchema.parse((await ctx.params).id);
}

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const doc = await getDocument(await getDb(), user.id, await docId(ctx));
  return NextResponse.json({ document: doc });
});

export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const id = await docId(ctx);
  const input = await parseJson(req, updateDocSchema);
  return NextResponse.json(await updateDocument(await getDb(), user.id, id, input));
});

export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  await deleteDocument(await getDb(), user.id, await docId(ctx));
  return NextResponse.json({ ok: true });
});
