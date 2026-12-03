import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { handle } from "@/server/http";
import { requireUser } from "@/server/session";
import { uuidSchema } from "@/server/validation";
import { listVersions } from "@/server/versions";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const id = uuidSchema.parse((await ctx.params).id);
  return NextResponse.json({ versions: await listVersions(await getDb(), user.id, id) });
});
