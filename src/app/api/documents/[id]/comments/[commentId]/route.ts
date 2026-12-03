import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { deleteComment, setResolved } from "@/server/comments";
import { handle, parseJson } from "@/server/http";
import { requireUser } from "@/server/session";
import { resolveSchema, uuidSchema } from "@/server/validation";

type Ctx = { params: Promise<{ id: string; commentId: string }> };

/** Resolve or re-open a thread. */
export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const { id, commentId } = await ctx.params;
  const { resolved } = await parseJson(req, resolveSchema);
  await setResolved(await getDb(), user.id, uuidSchema.parse(id), uuidSchema.parse(commentId), resolved);
  return NextResponse.json({ ok: true });
});

export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const { id, commentId } = await ctx.params;
  await deleteComment(await getDb(), user.id, uuidSchema.parse(id), uuidSchema.parse(commentId));
  return NextResponse.json({ ok: true });
});
