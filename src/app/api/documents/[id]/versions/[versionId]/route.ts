import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { handle } from "@/server/http";
import { requireUser } from "@/server/session";
import { uuidSchema } from "@/server/validation";
import { getVersion } from "@/server/versions";

type Ctx = { params: Promise<{ id: string; versionId: string }> };

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const { id, versionId } = await ctx.params;
  const version = await getVersion(await getDb(), user.id, uuidSchema.parse(id), uuidSchema.parse(versionId));
  return NextResponse.json({ version });
});
