import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { createDocument, listDocuments } from "@/server/documents";
import { handle, parseJson } from "@/server/http";
import { requireUser } from "@/server/session";
import { createDocSchema } from "@/server/validation";

export const GET = handle(async () => {
  const user = await requireUser();
  return NextResponse.json(await listDocuments(await getDb(), user.id));
});

export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const input = await parseJson(req, createDocSchema);
  const doc = await createDocument(await getDb(), user.id, input);
  return NextResponse.json({ document: doc }, { status: 201 });
});
