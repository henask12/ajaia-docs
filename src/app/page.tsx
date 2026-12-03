import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { TopBar } from "@/components/top-bar";
import { listDocuments } from "@/server/documents";
import { getCurrentUser } from "@/server/session";
import { Dashboard } from "./dashboard";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const docs = await listDocuments(await getDb(), user.id);

  return (
    <>
      <TopBar user={user} />
      <Dashboard user={user} owned={docs.owned} shared={docs.shared} />
    </>
  );
}
