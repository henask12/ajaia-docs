import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { handle, parseJson } from "@/server/http";
import { heartbeat, leave } from "@/server/presence";
import { requireUser } from "@/server/session";
import { presenceSchema, uuidSchema } from "@/server/validation";

type Ctx = { params: Promise<{ id: string }> };

/** Heartbeat: "I'm here (and maybe typing)". Returns who else is here and what changed. */
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const id = uuidSchema.parse((await ctx.params).id);
  const { editing } = await parseJson(req, presenceSchema);
  return NextResponse.json(await heartbeat(await getDb(), user.id, id, editing));
});

/** Tab closed or navigated away. */
export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const id = uuidSchema.parse((await ctx.params).id);
  await leave(await getDb(), user.id, id);
  return NextResponse.json({ ok: true });
});
