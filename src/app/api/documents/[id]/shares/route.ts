import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { listShares, shareDocument } from "@/server/documents";
import { handle, parseJson } from "@/server/http";
import { requireUser } from "@/server/session";
import { shareSchema, uuidSchema } from "@/server/validation";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const id = uuidSchema.parse((await ctx.params).id);
  return NextResponse.json({ shares: await listShares(await getDb(), user.id, id) });
});

/** Grant (or change) access for a user, identified by email. */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const id = uuidSchema.parse((await ctx.params).id);
  const input = await parseJson(req, shareSchema);
  const share = await shareDocument(await getDb(), user.id, id, input);
  return NextResponse.json({ share }, { status: 201 });
});
