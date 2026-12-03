import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { handle } from "@/server/http";
import { requireUser } from "@/server/session";
import { uuidSchema } from "@/server/validation";
import { restoreVersion } from "@/server/versions";

type Ctx = { params: Promise<{ id: string; versionId: string }> };

/** Make an earlier version the current one (editors and owner only). */
export const POST = handle(async (_req: Request, ctx: Ctx) => {
  const user = await requireUser();
  const { id, versionId } = await ctx.params;
  const result = await restoreVersion(await getDb(), user.id, uuidSchema.parse(id), uuidSchema.parse(versionId));
  return NextResponse.json(result);
});
