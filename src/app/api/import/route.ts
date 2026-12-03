import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { createDocument } from "@/server/documents";
import { badRequest } from "@/server/errors";
import { handle } from "@/server/http";
import { convertUpload } from "@/server/import";
import { requireUser } from "@/server/session";

/** Upload a .txt / .md / .docx file and turn it into a new editable document. */
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw badRequest("Expected a multipart form upload");
  }
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Choose a file to upload");

  const { title, html } = await convertUpload(file.name, new Uint8Array(await file.arrayBuffer()));
  const doc = await createDocument(await getDb(), user.id, { title, content: html, label: `Imported from ${file.name}` });
  return NextResponse.json({ document: doc }, { status: 201 });
});
