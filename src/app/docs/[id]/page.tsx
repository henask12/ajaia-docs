import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db";
import { getDocument, type DocDetail } from "@/server/documents";
import { AppError } from "@/server/errors";
import { getCurrentUser } from "@/server/session";
import { uuidSchema } from "@/server/validation";
import { DocEditor } from "./doc-editor";

export default async function DocPage({ params }: PageProps<"/docs/[id]">) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();

  let doc: DocDetail;
  try {
    doc = await getDocument(await getDb(), user.id, id);
  } catch (err) {
    if (err instanceof AppError && err.status === 404) notFound();
    throw err;
  }

  // key forces a fresh editor if you navigate between documents.
  return <DocEditor key={doc.id} doc={doc} user={user} />;
}

export async function generateMetadata({ params }: PageProps<"/docs/[id]">) {
  const user = await getCurrentUser();
  const { id } = await params;
  if (!user || !uuidSchema.safeParse(id).success) return { title: "Document" };
  try {
    return { title: (await getDocument(await getDb(), user.id, id)).title };
  } catch {
    return { title: "Document" };
  }
}
