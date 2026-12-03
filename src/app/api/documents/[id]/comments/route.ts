import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { addComment, listComments } from "@/server/comments";
import { handle, parseJson } from "@/server/http";
import { requireUser } from "@/server/session";
import { commentSchema, uuidSchema } from "@/server/validation";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const id = uuidSchema.parse((await ctx.params).id);
  return NextResponse.json({ threads: await listComments(await getDb(), user.id, id) });
});

/** New thread (with `quote`) or a reply (with `parentId`). Viewers may comment too. */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const id = uuidSchema.parse((await ctx.params).id);
  const input = await parseJson(req, commentSchema);
  const comment = await addComment(await getDb(), user.id, id, input);
  return NextResponse.json({ comment }, { status: 201 });
});
