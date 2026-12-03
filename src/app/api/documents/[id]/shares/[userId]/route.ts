import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { removeShare } from "@/server/documents";
import { handle } from "@/server/http";
import { requireUser } from "@/server/session";
import { uuidSchema } from "@/server/validation";

type Ctx = { params: Promise<{ id: string; userId: string }> };

export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const { id, userId } = await ctx.params;
  await removeShare(await getDb(), user.id, uuidSchema.parse(id), userId);
  return NextResponse.json({ ok: true });
});
